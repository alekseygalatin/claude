import type { ExamConfig, SkillId } from '../types'
import { ALL_SKILLS_F, DOMAINS_F, EXAM_F, OFFICIAL_RESOURCES_F } from './blueprint'
import { flashcards as f1 } from './flashcards/f1'
import { flashcards as f2 } from './flashcards/f2'
import { flashcards as f3 } from './flashcards/f3'
import { flashcards as f4 } from './flashcards/f4'
import { flashcards as f5 } from './flashcards/f5'
import { LABS } from './labs/index'
import { questions as q1 } from './questions/f1'
import { questions as q2 } from './questions/f2'
import { questions as q3 } from './questions/f3'
import { questions as q4 } from './questions/f4'
import { questions as q5 } from './questions/f5'
import { SCENARIOS_F } from './scenarios'
import strategy from './strategy.md?raw'

const fileId = (path: string) => path.replace(/^.*\//, '').replace(/\.md$/, '')
const lessonFiles = import.meta.glob('./lessons/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const labFiles = import.meta.glob('./labs/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

export const CCARF: ExamConfig = {
  key: 'f',
  label: 'Foundations',
  storageKey: 'ccarf-study:v1',
  meta: EXAM_F,
  domains: DOMAINS_F,
  skills: ALL_SKILLS_F,
  scenarios: SCENARIOS_F,
  questions: [...q1, ...q2, ...q3, ...q4, ...q5],
  flashcards: [...f1, ...f2, ...f3, ...f4, ...f5],
  lessons: Object.fromEntries(Object.entries(lessonFiles).map(([p, t]) => [fileId(p), t])) as Partial<Record<SkillId, string>>,
  labs: LABS,
  labText: Object.fromEntries(Object.entries(labFiles).map(([p, t]) => [fileId(p), t])),
  strategy,
  officialResources: OFFICIAL_RESOURCES_F,
  sources: [],
  provenance:
    'The blueprint here (5 domains, their weights, the 30 task statements and the 6 scenarios) and the exam format (60 multiple-choice and multiple-response items, 4 of 6 scenarios, 120 minutes, 720 to pass) come from the official CCAR-F Exam Guide v1.0 (effective July 2026). The guide may change without notice, so check the current version on the Partner Academy before you book.',
  mockMode: 'scenario',
  itemsPerScenario: 15,
  mockLengths: [
    { items: 60, minutes: 120, scenarios: 4, label: 'Full exam', detail: '4 scenarios · 60 items · 120 min, same as the real exam' },
    { items: 30, minutes: 60, scenarios: 2, label: 'Half exam', detail: '2 scenarios · 30 items · 60 min' },
    { items: 15, minutes: 30, scenarios: 1, label: 'Quick check', detail: '1 scenario · 15 items · 30 min' },
  ],
  mockNotes: [
    'The real exam: 60 items, 120 minutes, pass at 720 on a 100–1000 scale. Four scenarios are drawn at random from the six published ones.',
    'Like the real exam, mocks mix multiple-choice and multiple-response items. Each item says how many answers to pick, and there is no partial credit.',
    'Items are grouped by scenario. Read the scenario brief once, then answer its items.',
    'Pace yourself at 2 minutes per item: about 30 minutes per scenario.',
  ],
}
