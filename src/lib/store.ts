import { useMemo, useRef, useSyncExternalStore } from 'react'
import { EXAMS } from '../content/exams'
import type { ExamKey } from '../content/types'
import { useExam } from './examContext'
import { syncGenerated } from './generated'
import { type AppState, emptyState, loadState, saveState, STORAGE_KEY } from './storage'

/**
 * One progress store per exam, each persisted under its own localStorage key, so CCAR-P and CCAR-F
 * progress never mix and CCAR-P's original key stays untouched.
 */
interface Slot {
  state: AppState
  listeners: Set<() => void>
}

const slots: Partial<Record<ExamKey, Slot>> = {}

function slot(exam: ExamKey): Slot {
  let s = slots[exam]
  if (!s) {
    s = slots[exam] = { state: typeof window === 'undefined' ? emptyState() : loadState(EXAMS[exam].storageKey), listeners: new Set() }
    syncGenerated(exam, s.state.generated)
  }
  return s
}

export const getState = (exam: ExamKey): AppState => slot(exam).state

export function setState(exam: ExamKey, update: (s: AppState) => AppState): void {
  const s = slot(exam)
  const prev = s.state
  s.state = update(prev)
  if (s.state.generated !== prev.generated) syncGenerated(exam, s.state.generated)
  saveState(s.state, EXAMS[exam].storageKey)
  s.listeners.forEach((l) => l())
}

export const replaceState = (exam: ExamKey, next: AppState): void => setState(exam, () => next)

/** For tests: reset every exam's in-memory state (nothing is written to storage). */
export function resetStore(next: Partial<Record<ExamKey, AppState>> = {}): void {
  for (const exam of Object.keys(EXAMS) as ExamKey[]) {
    const s = slot(exam)
    s.state = next[exam] ?? emptyState()
    syncGenerated(exam, s.state.generated)
    s.listeners.forEach((l) => l())
  }
  settings = loadSettings()
  settingsListeners.forEach((l) => l())
}

/**
 * Subscribe to a slice of one exam's state. The selected value is memoised per (state, selector), so a
 * selector that builds a new array/object (e.g. `s.labs[id] ?? []`) can't trigger an infinite render loop.
 */
export function useExamState<T>(exam: ExamKey, select: (s: AppState) => T): T {
  const cache = useRef<{ state: AppState; select: (s: AppState) => T; value: T } | null>(null)
  const s = slot(exam)
  const subscribe = useMemo(
    () => (l: () => void) => {
      s.listeners.add(l)
      return () => s.listeners.delete(l)
    },
    [s],
  )
  const get = () => {
    const c = cache.current
    if (c?.state !== s.state || c.select !== select) cache.current = { state: s.state, select, value: select(s.state) }
    return cache.current!.value
  }
  return useSyncExternalStore(subscribe, get, get)
}

/** Subscribe to a slice of the current route's exam state. */
export function useAppState<T>(select: (s: AppState) => T): T {
  return useExamState(useExam().key, select)
}

/** Read/write functions bound to the current route's exam. */
export function useStore() {
  const { key } = useExam()
  return useMemo(
    () => ({
      getState: () => getState(key),
      setState: (update: (s: AppState) => AppState) => setState(key, update),
      replaceState: (next: AppState) => replaceState(key, next),
    }),
    [key],
  )
}

// ── Settings shared by both exams (theme) ──────────────────────────────────────────────────────────

export const SETTINGS_KEY = 'claude-cert-study:settings'
export type Theme = 'light' | 'dark' | 'system'
export interface Settings {
  theme?: Theme
}

function loadSettings(): Settings {
  if (typeof window === 'undefined') return {}
  try {
    const text = localStorage.getItem(SETTINGS_KEY)
    if (text) {
      const parsed: unknown = JSON.parse(text)
      if (parsed && typeof parsed === 'object') return parsed as Settings
    }
    // Before there were two exams the theme lived in CCAR-P's progress; carry it over.
    const theme = loadState(STORAGE_KEY).settings.theme
    return theme ? { theme } : {}
  } catch {
    return {}
  }
}

let settings: Settings = loadSettings()
const settingsListeners = new Set<() => void>()

export function setSettings(update: (s: Settings) => Settings): void {
  settings = update(settings)
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Storage full or unavailable: keep the in-memory value.
  }
  settingsListeners.forEach((l) => l())
}

const subscribeSettings = (l: () => void) => {
  settingsListeners.add(l)
  return () => settingsListeners.delete(l)
}

export const useSettings = (): Settings => useSyncExternalStore(subscribeSettings, () => settings, () => settings)
