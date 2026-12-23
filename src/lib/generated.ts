import { EXAMS } from '../content/exams'
import { questionById } from '../content/index'
import type { ExamKey, Question } from '../content/types'
import { validateItem } from './validate'

/** Generated item ids: "g<exam>-<batch>-<n>", e.g. "gf-k3x9q-2". They never collide with bank ids. */
export const GENERATED_ID = /^g[pf]-[a-z0-9]{3,16}-\d{1,2}$/

/**
 * A stored generated item is usable only if it still passes every structural check. Stored state is
 * untrusted (it may come from an import or an older app version), so this runs on every load.
 */
export function isUsableGenerated(exam: ExamKey, q: Question): boolean {
  if (!q || typeof q !== 'object' || typeof q.id !== 'string' || !GENERATED_ID.test(q.id) || q.id[1] !== exam) return false
  if (!q.generated || !Array.isArray(q.options)) return false
  try {
    return validateItem(q, EXAMS[exam]).length === 0
  } catch {
    return false
  }
}

const registered: Partial<Record<ExamKey, Set<string>>> = {}

/**
 * Keep the global question lookup in step with one exam's generated items, so Review, QuestionCard and
 * Practice can resolve them by id like bank items. Mocks and readiness use the bank only.
 */
export function syncGenerated(exam: ExamKey, items: readonly Question[]): void {
  const prev = (registered[exam] ??= new Set())
  const next = new Set<string>()
  for (const q of items ?? []) {
    if (!isUsableGenerated(exam, q)) continue
    const existing = questionById.get(q.id)
    if (existing && !existing.generated) continue // never shadow a bank item
    questionById.set(q.id, q)
    next.add(q.id)
  }
  for (const id of prev) if (!next.has(id)) questionById.delete(id)
  registered[exam] = next
}

export const usableGenerated = (exam: ExamKey, items: readonly Question[]) => (items ?? []).filter((q) => isUsableGenerated(exam, q))
