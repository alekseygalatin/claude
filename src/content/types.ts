/** Which exam a piece of content or progress belongs to: CCAR-P (Professional) or CCAR-F (Foundations). */
export type ExamKey = 'p' | 'f'

/** CCAR-P domains are d1–d7; CCAR-F domains are f1–f5. Ids are globally unique across exams. */
export type DomainId = 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'd6' | 'd7' | 'f1' | 'f2' | 'f3' | 'f4' | 'f5'

/** Skill ids look like "d3.5" (domain 3, skill 5) or "f1.4" (CCAR-F task statement 1.4). */
export type SkillId = `${DomainId}.${number}`

/** CCAR-F exam scenarios (4 of the 6 are drawn per exam). */
export type ScenarioId = 's1' | 's2' | 's3' | 's4' | 's5' | 's6'

export type OptionId = 'A' | 'B' | 'C' | 'D' | 'E'

export interface Option {
  id: OptionId
  text: string
  correct: boolean
  /** Why this option is right or wrong. Shown after answering. */
  why: string
}

export interface Question {
  id: string
  domain: DomainId
  skill: SkillId
  /** 'single' = exactly one correct option. 'multi' = stem states how many to choose. */
  type: 'single' | 'multi'
  selectCount: number
  /** Business scenario plus the ask. Multi-select stems end with e.g. "(Choose TWO.)" */
  stem: string
  options: Option[]
  /** The one-line principle the item tests. */
  takeaway: string
  difficulty: 1 | 2 | 3
  refs?: string[]
  /** CCAR-F only: the exam scenario that frames this item. */
  scenario?: ScenarioId
  /** CCAR-F only: indexes into the skill's `objectives` that this item tests. */
  objectives?: number[]
}

export interface Flashcard {
  id: string
  domain: DomainId
  skill: SkillId
  front: string
  back: string
  /** CCAR-F only: indexes into the skill's `objectives`. */
  objectives?: number[]
}

export interface Skill {
  id: SkillId
  domain: DomainId
  name: string
  summary: string
  /** CCAR-F only: short paraphrases of the guide's "Knowledge of" and "Skills in" bullets. */
  objectives?: string[]
}

export interface Domain {
  id: DomainId
  num: number
  name: string
  short: string
  weight: number
  summary: string
  skills: Skill[]
}

export interface Scenario {
  id: ScenarioId
  num: number
  title: string
  /** Our own paraphrase of the production context the scenario sets up. */
  brief: string
  /** The domains the official guide lists as primary for this scenario. */
  domains: DomainId[]
}

export interface DocLink {
  title: string
  url: string
}

export interface LabMeta {
  id: string
  title: string
  summary: string
  skills: SkillId[]
  minutes: number
}

export interface MockLength {
  label: string
  detail: string
  items: number
  minutes: number
  /** Scenario mode only: how many scenarios to draw (items = scenarios × itemsPerScenario). */
  scenarios?: number
}

export interface ExamMeta {
  code: string
  name: string
  guideVersion: string
  totalItems: number
  scoredItems: number
  unscoredItems: number
  minutes: number
  passScaled: number
  scaleMin: number
  scaleMax: number
}

/** Everything the UI needs to run one exam's study site. */
export interface ExamConfig {
  key: ExamKey
  /** Short label for the switcher, e.g. "Professional". */
  label: string
  /** localStorage key for this exam's progress. */
  storageKey: string
  meta: ExamMeta
  domains: Domain[]
  skills: Skill[]
  scenarios: Scenario[]
  questions: Question[]
  flashcards: Flashcard[]
  lessons: Partial<Record<SkillId, string>>
  labs: LabMeta[]
  labText: Record<string, string>
  strategy: string
  officialResources: DocLink[]
  /** Third-party sources used for the blueprint, if any. */
  sources: DocLink[]
  /** Text for the About page explaining where the blueprint comes from. */
  provenance: string
  /**
   * 'single-only': blueprint-weighted draw of single-answer items (CCAR-P's real exam is single-answer only).
   * 'scenario': draw whole scenarios with every item type (CCAR-F draws 4 of 6 scenarios).
   */
  mockMode: 'single-only' | 'scenario'
  mockLengths: MockLength[]
  /** Scenario mode: items drawn per scenario. */
  itemsPerScenario?: number
  /** Mock-exam intro bullets specific to this exam. */
  mockNotes: string[]
}
