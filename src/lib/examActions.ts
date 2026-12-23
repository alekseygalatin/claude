import { questionById } from '../content/index'
import type { ExamConfig, OptionId, Question } from '../content/types'
import { buildExam, buildScenarioExam, type ExamState } from './exam'
import { recordAnswer } from './progress'
import { newSeed } from './random'
import { domainBreakdown, isCorrect, scaledScore } from './scoring'
import type { AppState, ExamRecord } from './storage'

/** Ids the learner has already answered in practice, review or an earlier mock exam. */
export const seenQuestionIds = (s: AppState): Set<string> =>
  new Set([...Object.keys(s.attempts), ...s.exams.flatMap((e) => e.items.map((i) => i.qid))])

/**
 * CCAR-P's real exam is scenario-based multiple choice only (official certification FAQ), so its mock
 * exams draw single-answer items; multi-select items stay available as practice.
 */
export const mockPool = <T extends { type: string }>(pool: readonly T[]): T[] => pool.filter((q) => q.type === 'single')

/** Build a mock exam for `config` using one of its `mockLengths`. */
export function createExam(config: ExamConfig, lengthIndex: number, seen: ReadonlySet<string>, seed = newSeed(), now = Date.now(), pool: readonly Question[] = config.questions): ExamState {
  const len = config.mockLengths[lengthIndex]
  if (config.mockMode === 'scenario') {
    return buildScenarioExam(pool, seed, {
      scenarios: config.scenarios.map((s) => s.id),
      count: len.scenarios ?? 1,
      perScenario: config.itemsPerScenario ?? 15,
      minutes: len.minutes,
      now,
      seen,
    })
  }
  return buildExam(mockPool(pool), seed, { domains: config.domains, total: len.items, minutes: len.minutes, now, seen })
}

export function startExam(s: AppState, config: ExamConfig, lengthIndex: number, now = Date.now()): AppState {
  return { ...s, currentExam: createExam(config, lengthIndex, seenQuestionIds(s), newSeed(), now) }
}

export function updateExam(s: AppState, f: (e: ExamState) => ExamState): AppState {
  return s.currentExam ? { ...s, currentExam: f(s.currentExam) } : s
}

export const answerExam = (s: AppState, qid: string, sel: OptionId[]) =>
  updateExam(s, (e) => ({ ...e, answers: { ...e.answers, [qid]: sel } }))

export const toggleFlag = (s: AppState, qid: string) =>
  updateExam(s, (e) => ({ ...e, flagged: e.flagged.includes(qid) ? e.flagged.filter((f) => f !== qid) : [...e.flagged, qid] }))

/** Grade the current exam, store a record, feed misses into spaced review, and clear the exam. */
export function submitExam(s: AppState, config: Pick<ExamConfig, 'domains' | 'meta'>, now = Date.now()): { state: AppState; record?: ExamRecord } {
  const exam = s.currentExam
  if (!exam) return { state: s }
  let next: AppState = { ...s }
  const graded = exam.items.map((it) => {
    const q = questionById.get(it.qid)
    const sel = exam.answers[it.qid] ?? []
    if (!q) return { domain: config.domains[0].id, correct: false, missing: true }
    if (sel.length > 0) next = recordAnswer(next, q, sel, undefined, now)
    return { domain: q.domain, correct: isCorrect(q, sel), missing: false }
  })
  const valid = graded.filter((g) => !g.missing)
  const correct = valid.filter((g) => g.correct).length
  const record: ExamRecord = {
    id: exam.id,
    finishedAt: now,
    total: valid.length,
    correct,
    scaled: scaledScore(correct, valid.length, config.meta),
    durationMs: Math.min(exam.durationMs, now - exam.startedAt),
    byDomain: domainBreakdown(valid, config.domains.map((d) => d.id)).map(({ domain, correct: c, total }) => ({ domain, correct: c, total })),
    answers: exam.answers,
    items: exam.items,
    ...(exam.scenarios ? { scenarios: exam.scenarios } : {}),
  }
  next = { ...next, exams: [...next.exams, record].slice(-30), currentExam: undefined }
  return { state: next, record }
}
