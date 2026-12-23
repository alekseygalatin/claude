import type { DomainId, ExamKey, OptionId, ScenarioId, SkillId } from '../content/types'
import type { ExamState } from './exam'
import type { SrsCard } from './srs'

/** CCAR-P's key (unchanged since the site was CCAR-P only). Each exam's key lives in its ExamConfig. */
export const STORAGE_KEY = 'ccarp-study:v1'
export const STATE_VERSION = 1

export interface Attempt {
  seen: number
  correct: number
  lastCorrect: boolean
  lastAt: number
  lastSure?: boolean
}

export interface ExamRecord {
  id: string
  finishedAt: number
  total: number
  correct: number
  scaled: number
  durationMs: number
  byDomain: { domain: DomainId; correct: number; total: number }[]
  answers: Record<string, OptionId[]>
  items: { qid: string; order: OptionId[] }[]
  /** Scenario-mode exams: the scenarios drawn, in order. */
  scenarios?: ScenarioId[]
}

export interface AppState {
  version: number
  attempts: Record<string, Attempt>
  /** keys: "q:<questionId>" or "f:<flashcardId>" */
  srs: Record<string, SrsCard>
  exams: ExamRecord[]
  currentExam?: ExamState
  labs: Record<string, number[]>
  lessonsRead: Partial<Record<SkillId, number>>
  settings: { examDate?: string; theme?: 'light' | 'dark' | 'system' }
}

export const emptyState = (): AppState => ({
  version: STATE_VERSION,
  attempts: {},
  srs: {},
  exams: [],
  labs: {},
  lessonsRead: {},
  settings: {},
})

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Merge an untrusted parsed object onto an empty state, dropping anything malformed. */
export function normalize(raw: unknown): AppState {
  const base = emptyState()
  if (!isObj(raw) || raw.version !== STATE_VERSION) return base
  return {
    ...base,
    attempts: isObj(raw.attempts) ? (raw.attempts as AppState['attempts']) : {},
    srs: isObj(raw.srs) ? (raw.srs as AppState['srs']) : {},
    exams: Array.isArray(raw.exams) ? (raw.exams as ExamRecord[]) : [],
    currentExam: isObj(raw.currentExam) ? (raw.currentExam as unknown as ExamState) : undefined,
    labs: isObj(raw.labs) ? (raw.labs as AppState['labs']) : {},
    lessonsRead: isObj(raw.lessonsRead) ? (raw.lessonsRead as AppState['lessonsRead']) : {},
    settings: isObj(raw.settings) ? (raw.settings as AppState['settings']) : {},
  }
}

export function loadState(key: string = STORAGE_KEY): AppState {
  try {
    const text = localStorage.getItem(key)
    return text ? normalize(JSON.parse(text)) : emptyState()
  } catch {
    return emptyState()
  }
}

export function saveState(state: AppState, key: string = STORAGE_KEY): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

/** Exports are tagged with their exam so they can't be imported into the other exam by mistake. */
export const exportState = (state: AppState, exam: ExamKey = 'p'): string => JSON.stringify({ exam, ...state }, null, 2)

/**
 * Returns null when the text is not a valid export for `exam`. Exports from before the site had two
 * exams carry no `exam` tag; they are CCAR-P progress.
 */
export function importState(text: string, exam: ExamKey = 'p'): AppState | null {
  try {
    const parsed: unknown = JSON.parse(text)
    if (!isObj(parsed) || parsed.version !== STATE_VERSION) return null
    if ((parsed.exam ?? 'p') !== exam) return null
    return normalize(parsed)
  } catch {
    return null
  }
}
