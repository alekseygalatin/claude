export type DomainId = 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'd6' | 'd7'

/** Skill ids look like "d3.5" (domain 3, skill 5). */
export type SkillId = `${DomainId}.${number}`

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
}

export interface Flashcard {
  id: string
  domain: DomainId
  skill: SkillId
  front: string
  back: string
}

export interface Skill {
  id: SkillId
  domain: DomainId
  name: string
  summary: string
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

export interface DocLink {
  title: string
  url: string
}
