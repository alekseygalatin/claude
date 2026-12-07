import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Bar, toneFor } from '../components/Bar'
import { QuestionCard } from '../components/QuestionCard'
import { domainById, EXAM } from '../content/blueprint'
import { questionById } from '../content/index'
import { isCorrect } from '../lib/scoring'
import { useAppState } from '../lib/store'

type Filter = 'incorrect' | 'all'

export function ExamResults() {
  const { examId } = useParams()
  const record = useAppState((s) => s.exams.find((e) => e.id === examId))
  const [filter, setFilter] = useState<Filter>('incorrect')
  const [open, setOpen] = useState<string | null>(null)

  if (!record) return <p>Result not found. <Link className="text-accent underline" to="/exam">Mock exam</Link></p>

  const pass = record.scaled >= EXAM.passScaled
  const rows = record.items
    .map((it, i) => ({ it, i, q: questionById.get(it.qid), sel: record.answers[it.qid] ?? [] }))
    .filter((r) => r.q)
    .map((r) => ({ ...r, ok: isCorrect(r.q!, r.sel) }))
  const shown = filter === 'all' ? rows : rows.filter((r) => !r.ok)
  const mins = Math.round(record.durationMs / 60_000)

  return (
    <div className="space-y-6">
      <section className="card flex flex-wrap items-center gap-6">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-muted">Estimated scaled score</div>
          <div className={`text-5xl font-bold tabular-nums ${pass ? 'text-ok' : 'text-bad'}`}>{record.scaled}</div>
          <div className="text-sm text-muted">pass mark {EXAM.passScaled}</div>
        </div>
        <div className="space-y-1">
          <div className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${pass ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad'}`}>
            {pass ? 'Likely pass' : 'Below passing estimate'}
          </div>
          <p className="text-sm text-muted">
            {record.correct}/{record.total} correct ({Math.round((record.correct / Math.max(1, record.total)) * 100)}%) · {mins} min ·{' '}
            {new Date(record.finishedAt).toLocaleString()}
          </p>
          <p className="text-xs text-muted">Missed items have been added to your review queue.</p>
        </div>
        <div className="ml-auto flex gap-2">
          <Link className="btn" to="/review">Review queue</Link>
          <Link className="btn-primary" to="/exam">New exam</Link>
        </div>
      </section>

      <section className="card">
        <h2 className="mb-3 text-lg font-semibold">Score by domain</h2>
        <div className="space-y-3">
          {record.byDomain.map((d) => {
            const dm = domainById(d.domain)
            const pct = d.total ? d.correct / d.total : 0
            return (
              <div key={d.domain} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,2fr)_5rem]">
                <span className="text-sm">
                  D{dm.num}. {dm.short} <span className="text-muted">({dm.weight}%)</span>
                </span>
                <Bar value={pct} tone={toneFor(pct)} label={`D${dm.num} score`} />
                <span className="text-right text-sm tabular-nums">
                  {d.correct}/{d.total}
                </span>
              </div>
            )
          })}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Item review</h2>
          <div className="flex gap-2">
            {(['incorrect', 'all'] as Filter[]).map((f) => (
              <button key={f} className={filter === f ? 'btn-primary' : 'btn'} onClick={() => setFilter(f)} aria-pressed={filter === f}>
                {f === 'incorrect' ? `Incorrect (${rows.filter((r) => !r.ok).length})` : `All (${rows.length})`}
              </button>
            ))}
          </div>
        </div>
        {shown.map((r) => (
          <div key={r.it.qid} className="space-y-2">
            <button
              className="card flex w-full items-center gap-3 py-3 text-left hover:bg-surface-2"
              onClick={() => setOpen(open === r.it.qid ? null : r.it.qid)}
              aria-expanded={open === r.it.qid}
            >
              <span className={`w-6 font-semibold ${r.ok ? 'text-ok' : 'text-bad'}`}>{r.ok ? '✓' : '✗'}</span>
              <span className="w-8 text-sm text-muted tabular-nums">#{r.i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{r.q!.stem}</span>
              <span className="chip hidden sm:inline-flex">D{domainById(r.q!.domain).num}</span>
            </button>
            {open === r.it.qid && <QuestionCard question={r.q!} order={r.it.order} selected={r.sel} revealed />}
          </div>
        ))}
        {shown.length === 0 && <p className="text-sm text-muted">Nothing to show. Every answer was correct.</p>}
      </section>
    </div>
  )
}
