import { EXAM_LIST, EXAMS, examOfDomain } from './exams'
import type { Domain, DomainId, Flashcard, Question, Scenario, Skill, SkillId } from './types'

export { EXAMS, EXAM_LIST, examOfDomain, isExamKey } from './exams'

/** Ids are unique across exams, so these lookups span every exam. */
export const questionById = new Map<string, Question>(EXAM_LIST.flatMap((e) => e.questions.map((q) => [q.id, q] as const)))
export const flashcardById = new Map<string, Flashcard>(EXAM_LIST.flatMap((e) => e.flashcards.map((f) => [f.id, f] as const)))
const domains = new Map<DomainId, Domain>(EXAM_LIST.flatMap((e) => e.domains.map((d) => [d.id, d] as const)))
const skills = new Map<SkillId, Skill>(EXAM_LIST.flatMap((e) => e.skills.map((s) => [s.id, s] as const)))
const scenarios = new Map<string, Scenario>(EXAMS.f.scenarios.map((s) => [s.id, s] as const))

export const domainById = (id: DomainId): Domain => {
  const found = domains.get(id)
  if (!found) throw new Error(`Unknown domain ${id}`)
  return found
}
export const skillById = (id: SkillId): Skill | undefined => skills.get(id)
export const scenarioById = (id: string | undefined): Scenario | undefined => (id ? scenarios.get(id) : undefined)

/** Route for a path inside an exam, e.g. examPath('f', '/study') → "/f/study". */
export const examPath = (exam: string, to = '/') => `/${exam}${to === '/' ? '' : to}`
/** Route to a skill's lesson in whichever exam owns it. */
export const lessonPath = (skill: SkillId) => examPath(examOfDomain(skill), `/study/${skill}`)
