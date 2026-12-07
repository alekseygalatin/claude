import { useRef, useSyncExternalStore } from 'react'
import { type AppState, emptyState, loadState, saveState } from './storage'

let state: AppState = typeof window === 'undefined' ? emptyState() : loadState()
const listeners = new Set<() => void>()

export const getState = (): AppState => state

export function setState(update: (s: AppState) => AppState): void {
  state = update(state)
  saveState(state)
  listeners.forEach((l) => l())
}

export function replaceState(next: AppState): void {
  setState(() => next)
}

/** For tests. */
export function resetStore(next: AppState = emptyState()): void {
  state = next
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/**
 * Subscribe to a slice of state. The selected value is memoised per (state, selector), so a selector that
 * builds a new array/object (e.g. `s.labs[id] ?? []`) can't trigger an infinite render loop.
 */
export function useAppState<T>(select: (s: AppState) => T): T {
  const cache = useRef<{ state: AppState; select: (s: AppState) => T; value: T } | null>(null)
  const get = () => {
    const c = cache.current
    if (c?.state !== state || c.select !== select) cache.current = { state, select, value: select(state) }
    return cache.current!.value
  }
  return useSyncExternalStore(subscribe, get, get)
}
