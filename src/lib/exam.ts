import type { DomainId, OptionId, Question, ScenarioId } from '../content/types'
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
  /** Scenario-mode exams: the scenarios drawn, in the order their items appear. */
  scenarios?: ScenarioId[]
}

export interface BuildOptions {
  /** Blueprint domains and weights to allocate items by. */
  domains: readonly { id: DomainId; weight: number }[]
  total: number
  minutes: number
  now?: number
  /** Questions already answered; used only after the unseen ones in the same group run out. */
  seen?: ReadonlySet<string>
}

const unseenFirst = (qs: Question[], seen: ReadonlySet<string>) => [...qs.filter((q) => !seen.has(q.id)), ...qs.filter((q) => seen.has(q.id))]
const toItem = (rand: () => number) => (q: Question): ExamItem => ({ qid: q.id, order: shuffle(q.options.map((o) => o.id), rand) })

const newState = (items: ExamItem[], seed: number, now: number, minutes: number, scenarios?: ScenarioId[]): ExamState => ({
  id: `exam-${now}-${seed}`,
  seed,
  startedAt: now,
  durationMs: minutes * 60_000,
  items,
  answers: {},
  flagged: [],
  current: 0,
  ...(scenarios ? { scenarios } : {}),
})

/**
 * Pick a blueprint-weighted, shuffled set of questions. Deterministic for a given seed.
 * Questions in `seen` are used only after the unseen ones in the same domain run out, so
 * mock scores measure judgment rather than memory of practice items.
 */
export function buildExam(pool: readonly Question[], seed: number, opts: BuildOptions): ExamState {
  const { domains, total, minutes, now = Date.now(), seen = new Set<string>() } = opts
  const rand = mulberry32(seed)
  const counts = allocate(total, domains.map((d) => ({ id: d.id, weight: d.weight })))
  const chosen: Question[] = []
  const leftovers: Question[] = []
  for (const dm of domains) {
    const qs = unseenFirst(shuffle(pool.filter((q) => q.domain === dm.id), rand), seen)
    chosen.push(...qs.slice(0, counts[dm.id]))
    leftovers.push(...qs.slice(counts[dm.id]))
  }
  // If a domain pool is short, top up from the rest so the exam is always full length.
  if (chosen.length < total) chosen.push(...shuffle(leftovers, rand).slice(0, total - chosen.length))
  return newState(shuffle(chosen, rand).map(toItem(rand)), seed, now, minutes)
}

export interface ScenarioBuildOptions {
  /** Every scenario id in the bank. */
  scenarios: readonly ScenarioId[]
  /** How many scenarios to draw. */
  count: number
  perScenario: number
  minutes: number
  now?: number
  seen?: ReadonlySet<string>
}

/**
 * CCAR-F style: draw `count` scenarios at random, then `perScenario` items from each (unseen first),
 * keeping each scenario's items together like the real exam. If a drawn scenario is short of items,
 * the next undrawn scenario is added so the exam keeps its length. Deterministic for a given seed.
 */
export function buildScenarioExam(pool: readonly Question[], seed: number, opts: ScenarioBuildOptions): ExamState {
  const { scenarios, count, perScenario, minutes, now = Date.now(), seen = new Set<string>() } = opts
  const rand = mulberry32(seed)
  const target = count * perScenario
  const drawn: ScenarioId[] = []
  const items: ExamItem[] = []
  for (const sc of shuffle([...scenarios], rand)) {
    if (items.length >= target) break
    const qs = unseenFirst(shuffle(pool.filter((q) => q.scenario === sc), rand), seen).slice(0, Math.min(perScenario, target - items.length))
    if (qs.length === 0) continue
    drawn.push(sc)
    items.push(...shuffle(qs, rand).map(toItem(rand)))
  }
  return newState(items, seed, now, minutes, drawn)
}

export const remainingMs = (exam: ExamState, now: number = Date.now()): number =>
  Math.max(0, exam.startedAt + exam.durationMs - now)

/** Letter shown for the option at a display position (A, B, C...). */
export const displayLetter = (index: number): string => String.fromCharCode(65 + index)
