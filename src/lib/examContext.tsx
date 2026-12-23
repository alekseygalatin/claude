import { createContext, type ReactNode, useCallback, useContext } from 'react'
import { EXAMS } from '../content/exams'
import type { ExamConfig, ExamKey } from '../content/types'

const ExamContext = createContext<ExamConfig | null>(null)

export function ExamProvider({ exam, children }: { exam: ExamKey; children: ReactNode }) {
  return <ExamContext.Provider value={EXAMS[exam]}>{children}</ExamContext.Provider>
}

/** The exam of the current route. Only valid inside an exam route (/p/… or /f/…). */
export function useExam(): ExamConfig {
  const exam = useContext(ExamContext)
  if (!exam) throw new Error('useExam() used outside an exam route')
  return exam
}

/** The current exam, or null on pages outside any exam (the exam picker). */
export const useOptionalExam = (): ExamConfig | null => useContext(ExamContext)

/** Build a route inside the current exam: path('/study') → "/f/study". */
export function usePath(): (to?: string) => string {
  const { key } = useExam()
  return useCallback((to = '/') => `/${key}${to === '/' ? '' : to}`, [key])
}
