import type { DomainId, ExamMeta, OptionId, Question } from '../content/types'

/** All-or-nothing grading, as on the real exam: the selected set must equal the correct set. */
export function isCorrect(q: Question, selected: readonly OptionId[]): boolean {
  const correct = q.options.filter((o) => o.correct).map((o) => o.id)
  if (selected.length !== correct.length) return false
  const sel = new Set(selected)
  return correct.every((id) => sel.has(id))
}

/**
 * Raw percentage at which we place the 720 passing line. Anthropic's cut score comes from a
 * standard-setting study and is not published, so this is a deliberately conservative estimate.
 */
export const ESTIMATED_CUT = 0.72

/** Piecewise-linear estimate of the 100–1000 scaled score: 0% → 100, cut → 720, 100% → 1000. */
export type Scale = Pick<ExamMeta, 'scaleMin' | 'scaleMax' | 'passScaled'>
const DEFAULT_SCALE: Scale = { scaleMin: 100, scaleMax: 1000, passScaled: 720 }

export function scaledScore(correct: number, total: number, scale: Scale = DEFAULT_SCALE): number {
  const { scaleMin, scaleMax, passScaled } = scale
  if (total <= 0) return scaleMin
  const p = Math.min(1, Math.max(0, correct / total))
  const s =
    p <= ESTIMATED_CUT
      ? scaleMin + (p / ESTIMATED_CUT) * (passScaled - scaleMin)
      : passScaled + ((p - ESTIMATED_CUT) / (1 - ESTIMATED_CUT)) * (scaleMax - passScaled)
  return Math.round(s)
}

export interface DomainScore {
  domain: DomainId
  correct: number
  total: number
  pct: number
}

export function domainBreakdown(
  graded: { domain: DomainId; correct: boolean }[],
  domains: readonly DomainId[],
): DomainScore[] {
  return domains.map((domain) => {
    const rows = graded.filter((g) => g.domain === domain)
    const correct = rows.filter((g) => g.correct).length
    return { domain, correct, total: rows.length, pct: rows.length ? correct / rows.length : 0 }
  })
}
