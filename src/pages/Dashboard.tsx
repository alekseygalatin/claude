import { Link } from 'react-router-dom'
import { Bar, toneFor } from '../components/Bar'
import { useExam, usePath } from '../lib/examContext'
import { domainMastery, readiness, skillMastery } from '../lib/progress'
import { dueKeys } from '../lib/srs'
import { trapById } from '../content/traps'
import { MIN_EXPOSURES, trapRows, worstTraps } from '../lib/trapStats'
import { useAppState, useStore } from '../lib/store'

const DAY = 86_400_000

export function Dashboard() {
  const exam = useExam()
  const { meta: EXAM, domains: DOMAINS, skills: ALL_SKILLS, questions: QUESTIONS, flashcards: FLASHCARDS } = exam
  const path = usePath()
  const { setState } = useStore()
  const attempts = useAppState((s) => s.attempts)
  const srs = useAppState((s) => s.srs)
  const exams = useAppState((s) => s.exams)
  const lessonsRead = useAppState((s) => s.lessonsRead)
  const examDate = useAppState((s) => s.settings.examDate)
  const current = useAppState((s) => s.currentExam)
  const traps = useAppState((s) => s.traps)
  const topTraps = worstTraps(traps, 3)
  const trapExposures = trapRows(traps).reduce((a, r) => a + r.offered, 0)

  const ready = readiness(QUESTIONS, attempts, DOMAINS)
  const due = dueKeys(srs).length
  const answered = QUESTIONS.filter((q) => attempts[q.id]).length
  const daysLeft = examDate ? Math.ceil((new Date(`${examDate}T09:00:00`).getTime() - Date.now()) / DAY) : undefined

  const weakest = ALL_SKILLS.map((s) => ({ s, m: skillMastery(s.id, QUESTIONS, attempts) }))
    .filter(({ m }) => m.total > 0)
    .sort((a, b) => {
      // Unseen skills first only after weak seen ones; weight by domain importance.
      const score = (x: typeof a) => (x.m.answered === 0 ? 0.5 : x.m.accuracy) - (DOMAINS.find((d) => d.id === x.s.domain)!.weight / 1000)
      return score(a) - score(b)
    })
    .slice(0, 6)

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{EXAM.name}</h1>
          <p className="mt-1 text-muted">
            {EXAM.code} · Exam guide {EXAM.guideVersion} · {EXAM.totalItems} items{EXAM.unscoredItems ? ` (${EXAM.scoredItems} scored)` : ''} · {EXAM.minutes} min · pass {EXAM.passScaled}/{EXAM.scaleMax}
            {exam.mockMode === 'scenario' && ` · 4 of ${exam.scenarios.length} scenarios`}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          Exam date
          <input
            type="date"
            className="field"
            value={examDate ?? ''}
            onChange={(e) => setState((s) => ({ ...s, settings: { ...s.settings, examDate: e.target.value || undefined } }))}
          />
        </label>
      </section>

      {current && !current.submittedAt && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-warn bg-warn-soft">
          <span>You have a mock exam in progress.</span>
          <Link className="btn-primary" to={path('/exam')}>Resume exam</Link>
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Readiness estimate" value={`${Math.round(ready * 100)}%`} hint="Blueprint-weighted accuracy, discounted for low coverage. Aim for 80%+." />
        <Stat label="Questions answered" value={`${answered} / ${QUESTIONS.length}`} hint="Unique practice items attempted at least once." />
        <Stat label="Reviews due" value={String(due)} hint={`${FLASHCARDS.length} flashcards available.`} action={due > 0 ? { to: path('/review'), label: 'Review now' } : undefined} />
        <Stat
          label={daysLeft !== undefined ? 'Days to exam' : 'Mock exams taken'}
          value={daysLeft !== undefined ? String(Math.max(0, daysLeft)) : String(exams.length)}
          hint={daysLeft !== undefined ? `${exams.length} mock exam(s) taken.` : 'Set your exam date to get a countdown.'}
        />
      </section>

      <section className="card">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Domains</h2>
          <span className="text-xs text-muted">Accuracy = latest attempt per question · Coverage = share of bank attempted</span>
        </div>
        <div className="space-y-4">
          {DOMAINS.map((d) => {
            const m = domainMastery(d.id, QUESTIONS, attempts)
            const read = d.skills.filter((s) => lessonsRead[s.id]).length
            return (
              <div key={d.id} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                <div>
                  <Link to={path(`/study#${d.id}`)} className="font-medium hover:text-accent">
                    D{d.num}. {d.name}
                  </Link>
                  <div className="text-xs text-muted">
                    {d.weight}% of exam · {read}/{d.skills.length} lessons read
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-xs text-muted">Accuracy {m.answered ? `${Math.round(m.accuracy * 100)}%` : '—'}</div>
                  <Bar value={m.accuracy} tone={m.answered ? toneFor(m.accuracy) : 'accent'} label={`D${d.num} accuracy`} />
                </div>
                <div>
                  <div className="mb-1 text-xs text-muted">Coverage {m.answered}/{m.total}</div>
                  <Bar value={m.coverage} label={`D${d.num} coverage`} />
                </div>
                <Link className="btn justify-self-start px-3 py-1 text-xs sm:justify-self-end" to={path(`/practice?domain=${d.id}`)}>
                  Drill
                </Link>
              </div>
            )
          })}
        </div>
      </section>

      <section className="card" aria-label="Top traps">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Traps you fall for</h2>
          <Link className="text-sm text-accent underline" to={path('/traps')}>Open Trap Radar</Link>
        </div>
        {topTraps.length === 0 ? (
          <p className="text-sm text-muted">
            {trapExposures === 0
              ? 'Every wrong option is tagged with the reasoning trap it sets. Answer some questions and this shows the patterns that catch you most.'
              : `Calibrating: a trap shows a rate after you have met it ${MIN_EXPOSURES} times. No calibrated trap has caught you yet.`}
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-3">
            {topTraps.map((r) => (
              <li key={r.trap} className="space-y-1">
                <Link className="font-medium hover:text-accent" to={`${path('/traps')}?focus=${r.trap}`}>
                  {trapById(r.trap)?.name}
                </Link>
                <Bar value={r.rate} tone={r.rate >= 0.3 ? 'bad' : r.rate >= 0.15 ? 'warn' : 'ok'} label={`${trapById(r.trap)?.name} fall rate`} />
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>
                    fell {r.fell}/{r.offered}
                  </span>
                  <Link className="text-accent underline" to={`${path('/practice')}?trap=${r.trap}`}>Drill</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-3 text-lg font-semibold">Focus next</h2>
          <ul className="space-y-2">
            {weakest.map(({ s, m }) => (
              <li key={s.id} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link to={path(`/study/${s.id}`)} className="block truncate font-medium hover:text-accent">
                    {s.name}
                  </Link>
                  <span className="text-xs text-muted">
                    {s.id.toUpperCase()} · {m.answered ? `${Math.round(m.accuracy * 100)}% on ${m.answered}/${m.total}` : `not started · ${m.total} questions`}
                  </span>
                </div>
                <Link className="btn shrink-0 px-3 py-1 text-xs" to={path(`/practice?skill=${s.id}`)}>
                  Drill
                </Link>
              </li>
            ))}
            {weakest.length === 0 && <li className="text-sm text-muted">Question bank is empty.</li>}
          </ul>
        </div>
        <div className="card">
          <h2 className="mb-3 text-lg font-semibold">Mock exams</h2>
          {exams.length === 0 ? (
            <p className="text-sm text-muted">
              No mock exams yet. Take one early as a diagnostic, then again each week.{' '}
              <Link to={path('/exam')} className="text-accent underline">Start a mock exam</Link>
            </p>
          ) : (
            <ul className="space-y-2">
              {[...exams].reverse().slice(0, 6).map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 text-sm">
                  <Link to={path(`/exam/results/${e.id}`)} className="hover:text-accent">
                    {new Date(e.finishedAt).toLocaleDateString()} · {e.correct}/{e.total}
                  </Link>
                  <span className={`font-semibold ${e.scaled >= EXAM.passScaled ? 'text-ok' : 'text-bad'}`}>{e.scaled}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="card">
        <h2 className="mb-2 text-lg font-semibold">How to use this site</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Take a short mock exam as a diagnostic, before studying, to see where you stand.</li>
          <li>For each skill: read the lesson, then <em>drill</em> it. Mark answers “not sure” honestly; those come back for review.</li>
          <li>Do the daily <Link className="text-accent underline" to={path('/review')}>Review</Link> queue (spaced repetition) before new material.</li>
          <li>Use <em>Mixed</em> practice to interleave domains; do the hands-on labs for the domains you have never touched in production.</li>
          <li>Read the <Link className="text-accent underline" to={path('/strategy')}>exam strategy</Link>, then take full mock exams until you score 800+ consistently.</li>
        </ol>
      </section>
    </div>
  )
}

function Stat({ label, value, hint, action }: { label: string; value: string; hint: string; action?: { to: string; label: string } }) {
  return (
    <div className="card">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-3xl font-bold tabular-nums">{value}</div>
      <div className="mt-1 text-xs text-muted">{hint}</div>
      {action && (
        <Link to={action.to} className="mt-2 inline-block text-sm font-medium text-accent underline">
          {action.label}
        </Link>
      )}
    </div>
  )
}
