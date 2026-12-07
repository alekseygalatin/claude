import { ALL_SKILLS } from './blueprint'
import { flashcards as f1 } from './flashcards/d1'
import { flashcards as f2 } from './flashcards/d2'
import { flashcards as f3 } from './flashcards/d3'
import { flashcards as f4 } from './flashcards/d4'
import { flashcards as f5 } from './flashcards/d5'
import { flashcards as f6 } from './flashcards/d6'
import { flashcards as f7 } from './flashcards/d7'
import { LABS } from './labs/index'
import { questions as q1 } from './questions/d1'
import { questions as q2 } from './questions/d2'
import { questions as q3 } from './questions/d3'
import { questions as q4 } from './questions/d4'
import { questions as q5 } from './questions/d5'
import { questions as q6 } from './questions/d6'
import { questions as q7 } from './questions/d7'
import type { Flashcard, Question, SkillId } from './types'

export const QUESTIONS: Question[] = [...q1, ...q2, ...q3, ...q4, ...q5, ...q6, ...q7]
export const FLASHCARDS: Flashcard[] = [...f1, ...f2, ...f3, ...f4, ...f5, ...f6, ...f7]
export { LABS }

export const questionById = new Map(QUESTIONS.map((q) => [q.id, q]))
export const flashcardById = new Map(FLASHCARDS.map((f) => [f.id, f]))

const lessonFiles = import.meta.glob('./lessons/*.md', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>
const labFiles = import.meta.glob('./labs/*.md', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>
const fileId = (path: string) => path.replace(/^.*\//, '').replace(/\.md$/, '')

export const LESSONS: Partial<Record<SkillId, string>> = Object.fromEntries(
  Object.entries(lessonFiles).map(([p, text]) => [fileId(p), text]),
)
export const LAB_TEXT: Record<string, string> = Object.fromEntries(
  Object.entries(labFiles).map(([p, text]) => [fileId(p), text]),
)

export const lessonFor = (skill: SkillId): string | undefined => LESSONS[skill]
export const skillsWithoutLessons = (): SkillId[] => ALL_SKILLS.filter((s) => !LESSONS[s.id]).map((s) => s.id)
