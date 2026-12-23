import type { ExamConfig, SkillId } from '../types'
import { ALL_SKILLS, DOMAINS, EXAM, OFFICIAL_RESOURCES } from './blueprint'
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
import strategy from './strategy.md?raw'

const fileId = (path: string) => path.replace(/^.*\//, '').replace(/\.md$/, '')
const lessonFiles = import.meta.glob('./lessons/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const labFiles = import.meta.glob('./labs/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

export const CCARP: ExamConfig = {
  key: 'p',
  label: 'Professional',
  storageKey: 'ccarp-study:v1',
  meta: EXAM,
  domains: DOMAINS,
  skills: ALL_SKILLS,
  scenarios: [],
  questions: [...q1, ...q2, ...q3, ...q4, ...q5, ...q6, ...q7],
  flashcards: [...f1, ...f2, ...f3, ...f4, ...f5, ...f6, ...f7],
  lessons: Object.fromEntries(Object.entries(lessonFiles).map(([p, t]) => [fileId(p), t])) as Partial<Record<SkillId, string>>,
  labs: LABS,
  labText: Object.fromEntries(Object.entries(labFiles).map(([p, t]) => [fileId(p), t])),
  strategy,
  officialResources: OFFICIAL_RESOURCES,
  sources: [
    { title: 'Preporato: CCAR-P exam changes on 7 Dec 2026', url: 'https://preporato.com/blog/ccar-p-exam-changes-december-2026' },
    { title: 'AI Cert Guides: CCAR-P exam guide', url: 'https://aicertguides.com/blog/claude-certified-architect-professional-exam-guide' },
    { title: 'dev.to: What changes in the CCAR-P exam on 7 December 2026', url: 'https://dev.to/airunbookprep/what-changes-in-the-claude-certified-architect-professional-exam-on-7-december-2026-56kk' },
    { title: 'Timo Labs: Claude certification exam changes', url: 'https://www.timolabs.dev/claude-certification-exam-changes' },
    { title: 'Whizlabs: CCAR-P exam guide', url: 'https://www.whizlabs.com/blog/ccar-p-exam-guide/' },
    { title: 'Educative: what the CCAR-P exam tests', url: 'https://www.educative.io/courses/claude-certified-architect-professional-exam/what-this-exam-tests' },
  ],
  provenance:
    'The exam format (scenario-based multiple choice only, 70 items, 120 minutes, 720 to pass), fee and retake rules are confirmed on the official certification FAQ and policies pages. The blueprint here (domains, weights and the 39 skills) comes from public third-party summaries of the official guide, which matched each other. Always check details against the official exam guide on the Partner Academy.',
  mockMode: 'single-only',
  mockLengths: [
    { items: 70, minutes: 120, label: 'Full exam', detail: '70 items · 120 min, same as the real exam' },
    { items: 35, minutes: 60, label: 'Half exam', detail: '35 items · 60 min' },
    { items: 15, minutes: 26, label: 'Quick check', detail: '15 items · 26 min' },
  ],
  mockNotes: [
    'The real exam: 70 items (60 scored, 10 unscored and not identified), 120 minutes, pass at 720 on a 100–1000 scale.',
    'Questions are drawn by blueprint weight and in random order.',
    'The real exam is scenario-based multiple choice only, so mock exams use single-answer items. The bank\'s "Choose TWO" items are practice-only.',
    'Pace yourself at about 1:35 per item, which leaves 10 minutes to revisit flagged items.',
  ],
}
