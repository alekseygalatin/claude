import { CCARF } from './ccarf/index'
import { CCARP } from './ccarp/index'
import type { DomainId, ExamConfig, ExamKey } from './types'

export const EXAMS: Record<ExamKey, ExamConfig> = { p: CCARP, f: CCARF }
export const EXAM_LIST: ExamConfig[] = [CCARP, CCARF]

export const isExamKey = (k: string | undefined): k is ExamKey => k === 'p' || k === 'f'

/** CCAR-F ids start with "f" (f1, f1.2, f1-001); everything else is CCAR-P. */
export const examOfDomain = (domain: DomainId | string): ExamKey => (domain.startsWith('f') ? 'f' : 'p')
