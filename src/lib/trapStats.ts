import type { OptionId, Question } from '../content/types'
import { TRAPS, type TrapId } from '../content/traps'

/**
 * Per-trap exposure history. A trap is "offered" when an answered question has at least one
 * distractor tagged with it, and "fell" when the learner picked one of those distractors.
 */
export interface TrapStat {
  offered: number
  fell: number
  /** Outcomes of the first WINDOW exposures (1 = fell), frozen once full: the "before" baseline. */
  first: (0 | 1)[]
  /** Outcomes of the latest WINDOW exposures: the "now" rate. */
  recent: (0 | 1)[]
}

export type TrapStats = Partial<Record<TrapId, TrapStat>>

export const WINDOW = 20
/** Below this many exposures a rate is noise; the UI shows it as "calibrating". */
export const MIN_EXPOSURES = 5
/** A before→after comparison needs two windows that don't overlap much. */
export const MIN_FOR_TREND = 2 * MIN_EXPOSURES + 4

/** The traps a question offers, with the distractors that carry each. */
export function trapsOffered(q: Question): Map<TrapId, OptionId[]> {
  const m = new Map<TrapId, OptionId[]>()
  for (const o of q.options) {
    if (o.correct || !o.trap) continue
    m.set(o.trap, [...(m.get(o.trap) ?? []), o.id])
  }
  return m
}

/** Which traps the selection fell for. */
export function trapsFallenFor(q: Question, selected: readonly OptionId[]): TrapId[] {
  return [...trapsOffered(q)].filter(([, ids]) => ids.some((id) => selected.includes(id))).map(([t]) => t)
}

export function recordTraps(stats: TrapStats, q: Question, selected: readonly OptionId[]): TrapStats {
  const offered = trapsOffered(q)
  if (offered.size === 0 || selected.length === 0) return stats
  const next = { ...stats }
  for (const [trap, ids] of offered) {
    const fell: 0 | 1 = ids.some((id) => selected.includes(id)) ? 1 : 0
    const prev = next[trap] ?? { offered: 0, fell: 0, first: [], recent: [] }
    next[trap] = {
      offered: prev.offered + 1,
      fell: prev.fell + fell,
      first: prev.first.length < WINDOW ? [...prev.first, fell] : prev.first,
      recent: [...prev.recent, fell].slice(-WINDOW),
    }
  }
  return next
}

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0)

export interface TrapRow {
  trap: TrapId
  offered: number
  fell: number
  /** Lifetime fall rate (0..1). */
  rate: number
  calibrated: boolean
  /** Fall rate over the first exposures and over the latest ones; set once there is enough history. */
  before?: number
  now?: number
}

export function trapRows(stats: TrapStats): TrapRow[] {
  return TRAPS.map(({ id }) => {
    const s = stats[id]
    const offered = s?.offered ?? 0
    const fell = s?.fell ?? 0
    const row: TrapRow = { trap: id, offered, fell, rate: offered ? fell / offered : 0, calibrated: offered >= MIN_EXPOSURES }
    if (s && offered >= MIN_FOR_TREND) {
      // Compare the first window with the exposures that came after it (up to the latest WINDOW).
      const later = s.recent.slice(-Math.min(WINDOW, offered - s.first.length))
      if (later.length >= MIN_EXPOSURES) {
        row.before = mean(s.first)
        row.now = mean(later)
      }
    }
    return row
  })
}

/** Calibrated traps, worst first; ties broken by exposure count so the better-measured one leads. */
export function worstTraps(stats: TrapStats, n = 3): TrapRow[] {
  return trapRows(stats)
    .filter((r) => r.calibrated && r.fell > 0)
    .sort((a, b) => b.rate - a.rate || b.offered - a.offered)
    .slice(0, n)
}

export const questionsWithTrap = (pool: readonly Question[], trap: TrapId) =>
  pool.filter((q) => q.options.some((o) => !o.correct && o.trap === trap))
