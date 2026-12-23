import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Bar } from '../components/Bar'
import { ClaudePanel } from '../components/ClaudePanel'
import { trapById, type TrapId } from '../content/traps'
import { friendlyError, useHasClaude } from '../lib/claude'
import type { GauntletStage } from '../lib/claudeTasks'
import { useExam, usePath } from '../lib/examContext'
import { addGenerated, type GauntletReport, pickTarget } from '../lib/gauntlet'
import { usableGenerated } from '../lib/generated'
import { renderShareCard, shareRows } from '../lib/shareCard'
import { useAppState, useStore } from '../lib/store'
import { MIN_EXPOSURES, questionsWithTrap, type TrapRow, trapRows, WINDOW } from '../lib/trapStats'

const pct = (x: number) => `${Math.round(x * 100)}%`
const toneForRate = (r: number) => (r >= 0.3 ? 'bad' : r >= 0.15 ? 'warn' : 'ok')

const STAGE_TEXT: Record<GauntletStage, string> = {
  writing: 'Claude is writing new items aimed at this trap…',
  checking: 'Checking structure and answer-length cues…',
  reviewing: 'A second, blind Claude review is answering every item; items it disagrees with are dropped…',
}

export function TrapRadar() {
  const exam = useExam()
  const path = usePath()
  const navigate = useNavigate()
  const { setState, getState } = useStore()
  const [params] = useSearchParams()
  const focus = params.get('focus')
  const traps = useAppState((s) => s.traps)
  const generated = useAppState((s) => s.generated)
  const attempts = useAppState((s) => s.attempts)
  const hasClaude = useHasClaude()
  const [running, setRunning] = useState<{ trap: TrapId; stage: GauntletStage } | null>(null)
  const [report, setReport] = useState<(GauntletReport & { trap: TrapId; batch: string }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shareMsg, setShareMsg] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)

  const rows = useMemo(() => trapRows(traps), [traps])
  const measured = rows.filter((r) => r.calibrated).sort((a, b) => b.rate - a.rate || b.offered - a.offered)
  const calibrating = rows.filter((r) => !r.calibrated && questionsWithTrap(exam.questions, r.trap).length > 0)
  const exposures = rows.reduce((a, r) => a + r.offered, 0)
  const answered = exam.questions.filter((q) => attempts[q.id]).length
  const batches = useMemo(() => {
    const m = new Map<string, { trap?: TrapId; at: number; n: number }>()
    for (const q of usableGenerated(exam.key, generated)) {
      const b = m.get(q.generated!.batch) ?? { trap: q.generated!.trap, at: q.generated!.at, n: 0 }
      b.n++
      m.set(q.generated!.batch, b)
    }
    return [...m].sort(([, a], [, b]) => b.at - a.at)
  }, [generated, exam.key])

  useEffect(() => {
    if (focus) document.getElementById(`trap-${focus}`)?.scrollIntoView?.({ block: 'center' })
  }, [focus])
  useEffect(() => () => abort.current?.abort(), [])

  const runGauntlet = async (trap: TrapId) => {
    setError(null)
    setReport(null)
    setRunning({ trap, stage: 'writing' })
    abort.current = new AbortController()
    try {
      const { runGauntlet: run } = await import('../lib/claudeTasks')
      const target = pickTarget(exam, trap, getState().attempts)
      const result = await run(exam, target, (stage) => setRunning({ trap, stage }), Date.now(), abort.current.signal)
      if (result.kept.length) setState((s) => ({ ...s, generated: addGenerated(s.generated ?? [], result.kept) }))
      setReport({ ...result, trap })
    } catch (e) {
      if (!abort.current?.signal.aborted) setError(await friendlyError(e))
    } finally {
      setRunning(null)
    }
  }

  const share = async () => {
    setShareMsg(null)
    const chosen = shareRows(rows)
    if (!chosen.length) return setShareMsg(`Answer more questions first: a trap needs ${MIN_EXPOSURES} exposures before it shows a rate.`)
    const blob = await renderShareCard({ examCode: exam.meta.code, answered, rows: chosen })
    if (!blob) return setShareMsg('This browser cannot draw the card.')
    const file = new File([blob], `${exam.meta.code}-trap-radar.png`, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `${exam.meta.code} Trap Radar` })
        return
      } catch {
        // Cancelled or blocked: fall back to a download.
      }
    }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    a.click()
    URL.revokeObjectURL(url)
    setShareMsg('Card downloaded.')
  }

  const TrapCard = ({ r }: { r: TrapRow }) => {
    const t = trapById(r.trap)!
    const isRunning = running?.trap === r.trap
    return (
      <li id={`trap-${r.trap}`} className={`card space-y-3 ${focus === r.trap ? 'ring-2 ring-accent' : ''}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">{t.name}</h3>
          <span className="text-sm tabular-nums text-muted">
            fell for it {r.fell} of {r.offered} times
          </span>
        </div>
        <Bar value={r.rate} tone={toneForRate(r.rate)} label={`${t.name}: fall rate ${pct(r.rate)}`} />
        {r.before !== undefined && r.now !== undefined && (
          <p className="text-sm">
            First {Math.min(WINDOW, r.offered)} exposures: <strong>{pct(r.before)}</strong> → lately: <strong className={r.now < r.before ? 'text-ok' : r.now > r.before ? 'text-bad' : ''}>{pct(r.now)}</strong>
          </p>
        )}
        <details open={focus === r.trap} className="text-sm">
          <summary className="cursor-pointer font-medium">How to spot it and beat it</summary>
          <dl className="mt-2 space-y-1 leading-relaxed">
            <div><dt className="inline font-semibold">What it does: </dt><dd className="inline">{t.summary}</dd></div>
            <div><dt className="inline font-semibold">Tell: </dt><dd className="inline">{t.tell}</dd></div>
            <div><dt className="inline font-semibold">Antidote: </dt><dd className="inline">{t.antidote}</dd></div>
          </dl>
        </details>
        <div className="flex flex-wrap gap-2">
          <Link className="btn" to={`${path('/practice')}?trap=${r.trap}`}>Drill this trap</Link>
          <button
            type="button"
            className="btn-primary"
            disabled={!hasClaude || Boolean(running)}
            title={hasClaude ? 'Claude writes five new items aimed at this trap, then a second blind review drops any it disagrees with.' : 'Add an API key below to enable.'}
            onClick={() => runGauntlet(r.trap)}
          >
            {isRunning ? 'Generating…' : 'Generate a gauntlet'}
          </button>
        </div>
        {isRunning && running && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted" role="status">
            <span>{STAGE_TEXT[running.stage]}</span>
            <button type="button" className="btn text-xs" onClick={() => abort.current?.abort()}>Cancel</button>
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Trap Radar</h1>
          <p className="mt-1 text-muted">
            Every wrong option in the bank is tagged with the reasoning trap it sets. This page tracks which traps you fall for, so you fix
            the pattern instead of memorising single questions.
          </p>
        </div>
        <button type="button" className="btn" onClick={share}>Share my progress card</button>
      </header>
      {shareMsg && <p className="text-sm text-muted" role="status">{shareMsg}</p>}

      {error && (
        <p className="card border-bad bg-bad-soft text-sm" role="alert">
          {error}
        </p>
      )}
      {report && (
        <section className="card space-y-3" aria-label="Gauntlet result">
          <h2 className="font-semibold">Gauntlet: {trapById(report.trap)?.name}</h2>
          <p className="text-sm">
            {report.kept.length} new item{report.kept.length === 1 ? '' : 's'} passed every check
            {report.rejected.length > 0 && `; ${report.rejected.length} dropped`}.
          </p>
          {report.rejected.length > 0 && (
            <details className="text-sm text-muted">
              <summary className="cursor-pointer">Why items were dropped</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {report.rejected.map((r, i) => (
                  <li key={i}>{r.reason}</li>
                ))}
              </ul>
            </details>
          )}
          {report.kept.length > 0 ? (
            <button type="button" className="btn-primary" onClick={() => navigate(`${path('/practice')}?batch=${report.batch}`)}>
              Start the gauntlet
            </button>
          ) : (
            <p className="text-sm">Nothing survived review this time. Try again, or use a stronger model.</p>
          )}
        </section>
      )}

      {exposures === 0 ? (
        <div className="card space-y-2">
          <p>No data yet. Answer questions in Practice, Review or a mock exam: every answer shows which traps were on offer and whether you took one.</p>
          <Link className="btn-primary inline-block" to={path('/practice')}>Start practising</Link>
        </div>
      ) : (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Your traps, worst first</h2>
          {measured.length === 0 ? (
            <p className="text-sm text-muted">Calibrating: a trap shows a rate after you have met it {MIN_EXPOSURES} times.</p>
          ) : (
            <ul className="space-y-3">
              {measured.map((r) => (
                <TrapCard key={r.trap} r={r} />
              ))}
            </ul>
          )}
        </section>
      )}

      {calibrating.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Still calibrating</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {calibrating.map((r) => (
              <li key={r.trap} id={`trap-${r.trap}`}>
                <Link
                  className={`chip ${focus === r.trap ? 'border-accent' : ''}`}
                  to={`${path('/practice')}?trap=${r.trap}`}
                  title={`${trapById(r.trap)!.summary} Seen ${r.offered} of ${MIN_EXPOSURES} times needed.`}
                >
                  {trapById(r.trap)!.name} · {r.offered}/{MIN_EXPOSURES}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {batches.length > 0 && (
        <section className="card space-y-2" aria-label="Your gauntlets">
          <h2 className="font-semibold">Your gauntlets</h2>
          <p className="text-xs text-muted">
            AI-generated items, checked by a blind second review but not by a human. They appear only here, in gauntlet drills and in Review,
            never in mock exams or the readiness score.
          </p>
          <ul className="divide-y divide-line text-sm">
            {batches.map(([batch, b]) => (
              <li key={batch} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {trapById(b.trap)?.name ?? 'Mixed'} · {b.n} item{b.n === 1 ? '' : 's'} · {new Date(b.at).toLocaleDateString()}
                </span>
                <span className="flex gap-2">
                  <Link className="btn text-xs" to={`${path('/practice')}?batch=${batch}`}>Practise</Link>
                  <button
                    type="button"
                    className="btn text-xs"
                    onClick={() =>
                      setState((s) => {
                        const ids = new Set(s.generated.filter((q) => q.generated?.batch === batch).map((q) => `q:${q.id}`))
                        return {
                          ...s,
                          generated: s.generated.filter((q) => q.generated?.batch !== batch),
                          srs: Object.fromEntries(Object.entries(s.srs).filter(([k]) => !ids.has(k))),
                        }
                      })
                    }
                  >
                    Delete
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ClaudePanel />
    </div>
  )
}
