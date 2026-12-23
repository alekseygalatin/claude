import { Link } from 'react-router-dom'
import { Bar, toneFor } from '../components/Bar'
import { useExam, usePath } from '../lib/examContext'
import { skillMastery } from '../lib/progress'
import { useAppState } from '../lib/store'

export function Study() {
  const exam = useExam()
  const { domains: DOMAINS, lessons: LESSONS, questions: QUESTIONS } = exam
  const path = usePath()
  const attempts = useAppState((s) => s.attempts)
  const lessonsRead = useAppState((s) => s.lessonsRead)
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Study guide</h1>
        <p className="mt-1 text-muted">
          {DOMAINS.length} domains, {exam.skills.length} {exam.mockMode === 'scenario' ? 'task statements' : 'skills'}, following exam guide {exam.meta.guideVersion}. Read a lesson, then drill it right away. Testing yourself straight after reading is what makes it stick.
        </p>
      </header>
      {DOMAINS.map((d) => (
        <section key={d.id} id={d.id} className="card scroll-mt-20">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">
              D{d.num}. {d.name}
            </h2>
            <span className="chip">{d.weight}% of exam</span>
          </div>
          <p className="mb-4 text-sm text-muted">{d.summary}</p>
          <ul className="divide-y divide-line">
            {d.skills.map((s) => {
              const m = skillMastery(s.id, QUESTIONS, attempts)
              return (
                <li key={s.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-center">
                  <div className="min-w-0">
                    <Link to={path(`/study/${s.id}`)} className="font-medium hover:text-accent">
                      <span className="mr-2 text-xs text-muted">{s.id.toUpperCase()}</span>
                      {s.name}
                      {lessonsRead[s.id] && <span className="ml-2 text-xs text-ok" title="Lesson read">✓ read</span>}
                      {!LESSONS[s.id] && <span className="ml-2 text-xs text-warn">(lesson coming)</span>}
                    </Link>
                    <p className="text-sm text-muted">{s.summary}</p>
                  </div>
                  <div>
                    <div className="mb-1 text-xs text-muted">{m.answered ? `${Math.round(m.accuracy * 100)}% · ${m.answered}/${m.total}` : `${m.total} questions`}</div>
                    <Bar value={m.answered ? m.accuracy : 0} tone={m.answered ? toneFor(m.accuracy) : 'accent'} label={`${s.id} accuracy`} />
                  </div>
                  <Link to={path(`/practice?skill=${s.id}`)} className="btn justify-self-start px-3 py-1 text-xs">
                    Drill
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
