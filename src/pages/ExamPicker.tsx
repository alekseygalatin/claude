import { Link } from 'react-router-dom'
import { Bar } from '../components/Bar'
import { EXAM_LIST } from '../content/exams'
import type { ExamConfig } from '../content/types'
import { readiness } from '../lib/progress'
import { useExamState } from '../lib/store'

export function ExamPicker() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Claude Certified Architect study</h1>
        <p className="mt-1 text-muted">
          Unofficial study and practice for Anthropic's two architect exams. Pick the exam you're preparing for. Progress is kept separately for each exam, and you can switch at any time from the header.
        </p>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        {EXAM_LIST.map((e) => (
          <ExamCard key={e.key} exam={e} />
        ))}
      </div>
    </div>
  )
}

function ExamCard({ exam }: { exam: ExamConfig }) {
  const attempts = useExamState(exam.key, (s) => s.attempts)
  const exams = useExamState(exam.key, (s) => s.exams)
  const answered = exam.questions.filter((q) => attempts[q.id]).length
  const ready = readiness(exam.questions, attempts, exam.domains)
  const { meta } = exam
  return (
    <section className="card flex flex-col gap-3">
      <div>
        <div className="chip">{meta.code}</div>
        <h2 className="mt-2 text-xl font-semibold">{meta.name}</h2>
        <p className="mt-1 text-sm text-muted">
          Guide {meta.guideVersion} · {exam.domains.length} domains · {meta.totalItems} items · {meta.minutes} min · pass {meta.passScaled}/{meta.scaleMax}
          {exam.mockMode === 'scenario' ? ` · ${exam.scenarios.length} scenarios, 4 drawn per exam` : ''}
        </p>
      </div>
      <p className="text-sm text-muted">
        {exam.questions.length} questions · {exam.skills.length} lessons · {exam.flashcards.length} flashcards · {exam.labs.length} labs
      </p>
      <div>
        <div className="mb-1 text-xs text-muted">
          Readiness {Math.round(ready * 100)}% · {answered}/{exam.questions.length} answered · {exams.length} mock exam(s)
        </div>
        <Bar value={ready} label={`${meta.code} readiness`} />
      </div>
      <Link className="btn-primary mt-auto" to={`/${exam.key}`}>
        {answered > 0 ? 'Continue' : 'Start'} {meta.code}
      </Link>
    </section>
  )
}
