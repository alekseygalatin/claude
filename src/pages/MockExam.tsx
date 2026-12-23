import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { QuestionCard } from '../components/QuestionCard'
import { questionById, scenarioById } from '../content/index'
import type { Scenario } from '../content/types'
import { type ExamState, remainingMs } from '../lib/exam'
import { answerExam, startExam, submitExam, toggleFlag, updateExam } from '../lib/examActions'
import { useExam, usePath } from '../lib/examContext'
import { useAppState, useStore } from '../lib/store'

const fmt = (ms: number) => {
  const t = Math.ceil(ms / 1000)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** Group exam item indexes by scenario, in exam order. Non-scenario exams form one unnamed group. */
export function scenarioGroups(exam: ExamState): { scenario?: Scenario; indexes: number[] }[] {
  const groups: { scenario?: Scenario; indexes: number[] }[] = []
  exam.items.forEach((it, i) => {
    const sc = exam.scenarios ? scenarioById(questionById.get(it.qid)?.scenario) : undefined
    const last = groups[groups.length - 1]
    if (last && last.scenario?.id === sc?.id) last.indexes.push(i)
    else groups.push({ scenario: sc, indexes: [i] })
  })
  return groups
}

export function MockExam() {
  const config = useExam()
  const path = usePath()
  const { getState, setState } = useStore()
  const exam = useAppState((s) => s.currentExam)
  const navigate = useNavigate()
  const [now, setNow] = useState(Date.now())
  const [reviewing, setReviewing] = useState(false)

  const submit = useCallback(() => {
    const { state, record } = submitExam(getState(), config)
    setState(() => state)
    if (record) navigate(path(`/exam/results/${record.id}`))
  }, [navigate, path, config, getState, setState])

  useEffect(() => {
    if (!exam) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [exam])

  const left = exam ? remainingMs(exam, now) : 0
  useEffect(() => {
    if (exam && left <= 0) submit()
  }, [exam, left, submit])

  if (!exam) return <ExamIntro />

  const item = exam.items[exam.current]
  const q = questionById.get(item.qid)
  const answeredCount = exam.items.filter((i) => (exam.answers[i.qid] ?? []).length > 0).length
  const go = (i: number) => {
    setReviewing(false)
    setState((s) => updateExam(s, (e) => ({ ...e, current: Math.max(0, Math.min(e.items.length - 1, i)) })))
  }
  const flagged = exam.flagged.includes(item.qid)
  const lowTime = left < 10 * 60_000
  const groups = scenarioGroups(exam)
  const groupIdx = groups.findIndex((g) => g.indexes.includes(exam.current))
  const group = groups[groupIdx]

  return (
    <div className="space-y-4">
      <div className="sticky top-[57px] z-10 -mx-4 flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg/95 px-4 py-2 backdrop-blur">
        <span className="text-sm font-medium">
          Question {exam.current + 1} of {exam.items.length} · {answeredCount} answered
        </span>
        <span className={`font-mono text-lg font-semibold tabular-nums ${lowTime ? 'text-bad' : ''}`} aria-live="off" title="Time remaining">
          {fmt(left)}
        </span>
        <button className="btn" onClick={() => setReviewing(true)}>Review &amp; submit</button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="min-w-0 space-y-3">
          {reviewing ? (
            <ReviewScreen
              total={exam.items.length}
              unanswered={exam.items.map((it, i) => ((exam.answers[it.qid] ?? []).length === 0 ? i : -1)).filter((i) => i >= 0)}
              incomplete={exam.items
                .map((it, i) => {
                  const a = exam.answers[it.qid] ?? []
                  const qq = questionById.get(it.qid)
                  return a.length > 0 && qq && a.length !== qq.selectCount ? i : -1
                })
                .filter((i) => i >= 0)}
              flagged={exam.items.map((it, i) => (exam.flagged.includes(it.qid) ? i : -1)).filter((i) => i >= 0)}
              onGo={go}
              onSubmit={submit}
              onBack={() => setReviewing(false)}
            />
          ) : q ? (
            <>
              {group?.scenario && (
                <section
                  className={`card space-y-1 py-3 ${group.indexes[0] === exam.current ? 'border-accent bg-accent-soft' : ''}`}
                  aria-label="Scenario"
                >
                  <div className="text-xs font-medium uppercase tracking-wide text-muted">
                    Scenario {groupIdx + 1} of {groups.length} · item {group.indexes.indexOf(exam.current) + 1} of {group.indexes.length}
                    {group.indexes[0] === exam.current && ' · new scenario'}
                  </div>
                  <h2 className="font-semibold">{group.scenario.title}</h2>
                  <p className="text-sm leading-relaxed text-muted">{group.scenario.brief}</p>
                </section>
              )}
              <QuestionCard
                key={item.qid}
                question={q}
                order={item.order}
                selected={exam.answers[item.qid] ?? []}
                onChange={(sel) => setState((s) => answerExam(s, item.qid, sel))}
                hideMeta
                number={exam.current + 1}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button className={flagged ? 'btn border-warn bg-warn-soft' : 'btn'} onClick={() => setState((s) => toggleFlag(s, item.qid))} aria-pressed={flagged}>
                  {flagged ? '⚑ Flagged' : '⚐ Flag for review'}
                </button>
                <div className="flex gap-2">
                  <button className="btn" disabled={exam.current === 0} onClick={() => go(exam.current - 1)}>← Previous</button>
                  {exam.current + 1 < exam.items.length ? (
                    <button className="btn-primary" onClick={() => go(exam.current + 1)}>Next →</button>
                  ) : (
                    <button className="btn-primary" onClick={() => setReviewing(true)}>Review &amp; submit</button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <p className="card">This question is no longer in the bank. Skip it.</p>
          )}
        </div>
        <aside className="card self-start" aria-label="Question navigator">
          <div className="mb-2 text-sm font-semibold">Navigator</div>
          <div className="space-y-3">
            {groups.map((g, gi) => (
              <div key={gi}>
                {g.scenario && <div className="mb-1 truncate text-xs text-muted" title={g.scenario.title}>{gi + 1}. {g.scenario.title}</div>}
                <div className="grid grid-cols-7 gap-1 sm:grid-cols-10 lg:grid-cols-6">
                  {g.indexes.map((i) => {
                    const it = exam.items[i]
                    const ans = (exam.answers[it.qid] ?? []).length > 0
                    const fl = exam.flagged.includes(it.qid)
                    const cur = i === exam.current && !reviewing
                    return (
                      <button
                        key={it.qid}
                        onClick={() => go(i)}
                        aria-label={`Question ${i + 1}${ans ? ', answered' : ''}${fl ? ', flagged' : ''}`}
                        className={`relative h-8 rounded text-xs tabular-nums ${cur ? 'ring-2 ring-accent' : ''} ${ans ? 'bg-accent-soft font-semibold text-accent' : 'bg-surface-2 text-muted'}`}
                      >
                        {i + 1}
                        {fl && <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-warn" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">Tinted = answered · dot = flagged. Time keeps running if you leave this page.</p>
        </aside>
      </div>
    </div>
  )
}

function ReviewScreen(props: {
  total: number
  unanswered: number[]
  incomplete: number[]
  flagged: number[]
  onGo: (i: number) => void
  onSubmit: () => void
  onBack: () => void
}) {
  const list = (label: string, idx: number[]) =>
    idx.length > 0 && (
      <div>
        <div className="mb-1 text-sm font-medium">{label} ({idx.length})</div>
        <div className="flex flex-wrap gap-1">
          {idx.map((i) => (
            <button key={i} className="btn px-2 py-1 text-xs" onClick={() => props.onGo(i)}>{i + 1}</button>
          ))}
        </div>
      </div>
    )
  return (
    <div className="card space-y-4">
      <h2 className="text-lg font-semibold">Review before submitting</h2>
      <p className="text-sm text-muted">
        {props.total - props.unanswered.length} of {props.total} answered. Unanswered items score zero, so it's always worth guessing.
      </p>
      {list('Unanswered', props.unanswered)}
      {list('Wrong number of selections (scored as incorrect)', props.incomplete)}
      {list('Flagged', props.flagged)}
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={props.onBack}>Back to questions</button>
        <button
          className="btn-primary"
          onClick={() => {
            if (props.unanswered.length === 0 || window.confirm(`${props.unanswered.length} question(s) unanswered. Submit anyway?`)) props.onSubmit()
          }}
        >
          Submit exam
        </button>
      </div>
    </div>
  )
}

function ExamIntro() {
  const config = useExam()
  const { setState } = useStore()
  const [choice, setChoice] = useState(0)
  const len = config.mockLengths[choice]
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Mock exam</h1>
        <p className="mt-1 text-muted">
          {config.meta.code} format, with no feedback until you submit. Use it the way you'll sit the real exam.
        </p>
      </header>
      <div className="card space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Length</legend>
          {config.mockLengths.map((l, i) => (
            <label key={l.items} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 ${choice === i ? 'border-accent bg-accent-soft' : 'border-line'}`}>
              <input type="radio" name="len" checked={choice === i} onChange={() => setChoice(i)} />
              <span>
                <span className="font-medium">{l.label}</span>
                <span className="block text-sm text-muted">{l.detail}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          {config.mockNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
          <li>Questions you haven't answered yet are picked first. Once you've practiced most of the bank, mock scores partly reflect memory, so treat them as optimistic.</li>
          <li>The scaled score here is an estimate. Anthropic doesn't publish its cut score, so we put 720 at 72% raw to be conservative.</li>
          <li>The exam resumes if you reload or close the tab. The timer keeps running.</li>
        </ul>
        <button className="btn-primary w-full" disabled={config.questions.length === 0} onClick={() => setState((s) => startExam(s, config, choice))}>
          Start {len.label.toLowerCase()}
        </button>
      </div>
    </div>
  )
}
