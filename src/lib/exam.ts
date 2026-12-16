import { DOMAINS, EXAM } from '../content/blueprint'
import type { DomainId, OptionId, Question } from '../content/types'
import { mulberry32, shuffle } from './random'

/** Largest-remainder allocation of `total` items across weights. */
export function allocate(total: number, weights: { id: DomainId; weight: number }[]): Record<DomainId, number> {
  // Integer arithmetic so ties (e.g. two domains with the same remainder) break by blueprint order, not float noise.
  const sum = weights.reduce((a, w) => a + w.weight, 0)
  const rows = weights.map((w, i) => ({ id: w.id, i, floor: Math.floor((w.weight * total) / sum), rem: (w.weight * total) % sum }))
  const out = Object.fromEntries(rows.map((r) => [r.id, r.floor])) as Record<DomainId, number>
  let remaining = total - rows.reduce((a, r) => a + r.floor, 0)
  for (const r of [...rows].sort((a, b) => b.rem - a.rem || a.i - b.i)) {
    if (remaining <= 0) break
    out[r.id] += 1
    remaining -= 1
  }
  return out
}

export interface ExamItem {
  qid: string
  /** Display order of the question's options. */
  order: OptionId[]
}

export interface ExamState {
  id: string
  seed: number
  startedAt: number
  durationMs: number
  items: ExamItem[]
  answers: Record<string, OptionId[]>
  flagged: string[]
  current: number
  submittedAt?: number
}

/**
 * Pick a blueprint-weighted, shuffled set of questions. Deterministic for a given seed.
 * Questions in `seen` are used only after the unseen ones in the same domain run out, so
 * mock scores measure judgment rather than memory of practice items.
 */
export function buildExam(
  pool: readonly Question[],
  seed: number,
  total: number = EXAM.totalItems,
  now: number = Date.now(),
  minutes: number = EXAM.minutes,
  seen: ReadonlySet<string> = new Set(),
): ExamState {
  const rand = mulberry32(seed)
  const counts = allocate(total, DOMAINS.map((d) => ({ id: d.id, weight: d.weight })))
  const chosen: Question[] = []
  const leftovers: Question[] = []
  for (const dm of DOMAINS) {
    const inDomain = shuffle(pool.filter((q) => q.domain === dm.id), rand)
    const qs = [...inDomain.filter((q) => !seen.has(q.id)), ...inDomain.filter((q) => seen.has(q.id))]
    chosen.push(...qs.slice(0, counts[dm.id]))
    leftovers.push(...qs.slice(counts[dm.id]))
  }
  // If a domain pool is short, top up from the rest so the exam is always full length.
  if (chosen.length < total) chosen.push(...shuffle(leftovers, rand).slice(0, total - chosen.length))
  const items = shuffle(chosen, rand).map((q) => ({ qid: q.id, order: shuffle(q.options.map((o) => o.id), rand) }))
  return {
    id: `exam-${now}-${seed}`,
    seed,
    startedAt: now,
    durationMs: minutes * 60_000,
    items,
    answers: {},
    flagged: [],
    current: 0,
  }
}

export const remainingMs = (exam: ExamState, now: number = Date.now()): number =>
  Math.max(0, exam.startedAt + exam.durationMs - now)

/** Letter shown for the option at a display position (A, B, C...). */
export const displayLetter = (index: number): string => String.fromCharCode(65 + index)
