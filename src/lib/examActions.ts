import { DOMAINS } from '../content/blueprint'
import { questionById } from '../content/index'
import type { OptionId } from '../content/types'
import { buildExam, type ExamState } from './exam'
import { recordAnswer } from './progress'
import { newSeed } from './random'
import { domainBreakdown, isCorrect, scaledScore } from './scoring'
import type { AppState, ExamRecord } from './storage'

export const EXAM_LENGTHS = [
  { items: 70, minutes: 120, label: 'Full exam', detail: '70 items · 120 min, same as the real exam' },
  { items: 35, minutes: 60, label: 'Half exam', detail: '35 items · 60 min' },
  { items: 15, minutes: 26, label: 'Quick check', detail: '15 items · 26 min' },
] as const

/** Ids the learner has already answered in practice, review or an earlier mock exam. */
export const seenQuestionIds = (s: AppState): Set<string> =>
  new Set([...Object.keys(s.attempts), ...s.exams.flatMap((e) => e.items.map((i) => i.qid))])

/**
 * The real exam is scenario-based multiple choice only (official certification FAQ), so mock
 * exams draw single-answer items; multi-select items stay available as practice.
 */
export const mockPool = <T extends { type: string }>(pool: readonly T[]): T[] => pool.filter((q) => q.type === 'single')

export function startExam(s: AppState, pool: Parameters<typeof buildExam>[0], items: number, minutes: number, now = Date.now()): AppState {
  return { ...s, currentExam: buildExam(mockPool(pool), newSeed(), items, now, minutes, seenQuestionIds(s)) }
}

export function updateExam(s: AppState, f: (e: ExamState) => ExamState): AppState {
  return s.currentExam ? { ...s, currentExam: f(s.currentExam) } : s
}

export const answerExam = (s: AppState, qid: string, sel: OptionId[]) =>
  updateExam(s, (e) => ({ ...e, answers: { ...e.answers, [qid]: sel } }))

export const toggleFlag = (s: AppState, qid: string) =>
  updateExam(s, (e) => ({ ...e, flagged: e.flagged.includes(qid) ? e.flagged.filter((f) => f !== qid) : [...e.flagged, qid] }))

/** Grade the current exam, store a record, feed misses into spaced review, and clear the exam. */
export function submitExam(s: AppState, now = Date.now()): { state: AppState; record?: ExamRecord } {
  const exam = s.currentExam
  if (!exam) return { state: s }
  let next: AppState = { ...s }
  const graded = exam.items.map((it) => {
    const q = questionById.get(it.qid)
    const sel = exam.answers[it.qid] ?? []
    if (!q) return { domain: 'd1' as const, correct: false, missing: true }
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
    scaled: scaledScore(correct, valid.length),
    durationMs: Math.min(exam.durationMs, now - exam.startedAt),
    byDomain: domainBreakdown(valid, DOMAINS.map((d) => d.id)).map(({ domain, correct: c, total }) => ({ domain, correct: c, total })),
    answers: exam.answers,
    items: exam.items,
  }
  next = { ...next, exams: [...next.exams, record].slice(-30), currentExam: undefined }
  return { state: next, record }
}
