import type { Domain, DomainId, OptionId, Question, SkillId } from '../content/types'
import { isCorrect } from './scoring'
import { newCard, review } from './srs'
import type { AppState } from './storage'
import { recordTraps } from './trapStats'

export interface Mastery {
  answered: number
  total: number
  correctLast: number
  /** Share of answered questions whose latest attempt was correct (0..1). */
  accuracy: number
  /** Share of the pool attempted at least once (0..1). */
  coverage: number
}

export function masteryFor(questions: readonly Question[], attempts: AppState['attempts']): Mastery {
  const answered = questions.filter((q) => attempts[q.id])
  const correctLast = answered.filter((q) => attempts[q.id].lastCorrect).length
  return {
    answered: answered.length,
    total: questions.length,
    correctLast,
    accuracy: answered.length ? correctLast / answered.length : 0,
    coverage: questions.length ? answered.length / questions.length : 0,
  }
}

export const skillMastery = (skill: SkillId, pool: readonly Question[], attempts: AppState['attempts']) =>
  masteryFor(pool.filter((q) => q.skill === skill), attempts)

export const domainMastery = (domain: DomainId, pool: readonly Question[], attempts: AppState['attempts']) =>
  masteryFor(pool.filter((q) => q.domain === domain), attempts)

/**
 * Weighted readiness estimate: blueprint-weighted accuracy, discounted when coverage is low so a
 * handful of lucky answers doesn't read as "ready".
 */
export function readiness(pool: readonly Question[], attempts: AppState['attempts'], domains: readonly Pick<Domain, 'id' | 'weight'>[]): number {
  let score = 0
  for (const dm of domains) {
    const m = domainMastery(dm.id, pool, attempts)
    const confidence = Math.min(1, m.coverage / 0.5)
    score += (dm.weight / 100) * m.accuracy * confidence
  }
  return score
}

/**
 * Record a practice answer. Wrong answers, and right answers given without confidence, are queued
 * for spaced review; items already in the queue are rescheduled.
 */
export function recordAnswer(
  s: AppState,
  q: Question,
  selected: readonly OptionId[],
  sure: boolean | undefined,
  now: number = Date.now(),
): AppState {
  const correct = isCorrect(q, selected)
  const prev = s.attempts[q.id]
  const attempts = {
    ...s.attempts,
    [q.id]: {
      seen: (prev?.seen ?? 0) + 1,
      correct: (prev?.correct ?? 0) + (correct ? 1 : 0),
      lastCorrect: correct,
      lastAt: now,
      lastSure: sure,
      lastPick: [...selected],
    },
  }
  const key = `q:${q.id}`
  const existing = s.srs[key]
  const srs = { ...s.srs }
  if (existing) srs[key] = review(existing, correct && sure !== false, now)
  else if (!correct || sure === false) srs[key] = newCard(now)
  return { ...s, attempts, srs, traps: recordTraps(s.traps ?? {}, q, selected) }
}
