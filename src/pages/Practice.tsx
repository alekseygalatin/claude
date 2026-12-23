import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { QuestionCard, toggleSelection } from '../components/QuestionCard'
import { domainById, questionById, scenarioById, skillById } from '../content/index'
import { trapById, TRAPS } from '../content/traps'
import type { Domain, DomainId, OptionId, Question, SkillId } from '../content/types'
import { buildExam, type ExamItem } from '../lib/exam'
import { useExam, usePath } from '../lib/examContext'
import { recordAnswer } from '../lib/progress'
import { mulberry32, newSeed, shuffle } from '../lib/random'
import { isCorrect } from '../lib/scoring'
import { usableGenerated } from '../lib/generated'
import { useAppState, useStore } from '../lib/store'
import type { AppState } from '../lib/storage'

type Filter = 'all' | 'new' | 'missed'
const COUNTS = [10, 20, 40, 0] as const // 0 = all

export function pickPractice(
  pool: readonly Question[],
  attempts: AppState['attempts'],
  scope: string,
  filter: Filter,
  count: number,
  seed: number,
  domains: readonly Pick<Domain, 'id' | 'weight'>[],
): ExamItem[] {
  // Scope is 'mixed', a domain id (d3, f1), a skill id (d3.1, f1.2), a CCAR-F scenario id (s1–s6),
  // 'trap:<id>' (items with a distractor of that trap) or 'batch:<id>' (one generated gauntlet).
  let qs: Question[]
  if (scope.startsWith('batch:')) qs = pool.filter((q) => q.generated?.batch === scope.slice(6))
  else if (scope.startsWith('trap:')) qs = pool.filter((q) => !q.generated && q.options.some((o) => !o.correct && o.trap === scope.slice(5)))
  else qs = pool.filter((q) => !q.generated && (scope === 'mixed' || q.domain === scope || q.skill === scope || q.scenario === scope))
  if (filter === 'new') qs = qs.filter((q) => !attempts[q.id])
  if (filter === 'missed') qs = qs.filter((q) => attempts[q.id] && !attempts[q.id].lastCorrect)
  const n = count === 0 ? qs.length : Math.min(count, qs.length)
  if (scope === 'mixed' && n > 0) return buildExam(qs, seed, { domains, total: n, minutes: 0 }).items
  const rand = mulberry32(seed)
  return shuffle(qs, rand)
    .slice(0, n)
    .map((q) => ({ qid: q.id, order: shuffle(q.options.map((o) => o.id), rand) }))
}

interface Result {
  qid: string
  correct: boolean
  sure: boolean
}

export function Practice() {
  const exam = useExam()
  const { domains: DOMAINS, skills: ALL_SKILLS, questions: QUESTIONS, scenarios: SCENARIOS } = exam
  const path = usePath()
  const { getState, setState } = useStore()
  const [params, setParams] = useSearchParams()
  const deepTrap = params.get('trap')
  const deepBatch = params.get('batch')
  const initialScope =
    params.get('skill') ?? params.get('domain') ?? params.get('scenario') ?? (deepTrap ? `trap:${deepTrap}` : deepBatch ? `batch:${deepBatch}` : 'mixed')
  const generated = useAppState((s) => s.generated)
  const pool = useMemo(() => [...QUESTIONS, ...usableGenerated(exam.key, generated)], [QUESTIONS, exam.key, generated])
  const [scope, setScope] = useState<string>(initialScope)
  const [filter, setFilter] = useState<Filter>('all')
  const [count, setCount] = useState<number>(params.get('skill') || deepBatch ? 0 : 10)
  const [items, setItems] = useState<ExamItem[] | null>(null)
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<OptionId[]>([])
  const [revealed, setRevealed] = useState(false)
  const [results, setResults] = useState<Result[]>([])

  const start = useCallback(
    (sc = scope) => {
      const picked = pickPractice(pool, getState().attempts, sc, filter, count, newSeed(), DOMAINS)
      setItems(picked)
      setIndex(0)
      setSelected([])
      setRevealed(false)
      setResults([])
    },
    [scope, filter, count, pool, DOMAINS, getState],
  )

  // Deep links (?skill= / ?domain= / ?scenario= / ?trap= / ?batch=) start a drill immediately.
  useEffect(() => {
    if (params.get('skill') || params.get('domain') || params.get('scenario') || params.get('trap') || params.get('batch')) {
      setScope(initialScope)
      start(initialScope)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const item = items?.[index]
  const q = item ? questionById.get(item.qid) : undefined
  const ready = q ? selected.length === q.selectCount : false

  const submit = useCallback(
    (sure: boolean) => {
      if (!q || !ready || revealed) return
      setRevealed(true)
      setResults((r) => [...r, { qid: q.id, correct: isCorrect(q, selected), sure }])
      setState((s) => recordAnswer(s, q, selected, sure))
    },
    [q, ready, revealed, selected, setState],
  )

  const next = useCallback(() => {
    setIndex((i) => i + 1)
    setSelected([])
    setRevealed(false)
  }, [])

  useEffect(() => {
    if (!q || !item) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      const n = Number(e.key)
      if (!revealed && n >= 1 && n <= item.order.length) setSelected((s) => toggleSelection(q, s, item.order[n - 1]))
      else if (e.key === 'Enter') revealed ? next() : submit(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [q, item, revealed, next, submit])

  const scopeLabel = useMemo(() => {
    if (scope === 'mixed') return 'Mixed (blueprint-weighted)'
    if (scope.startsWith('trap:')) return `Trap drill: ${trapById(scope.slice(5))?.name ?? scope}`
    if (scope.startsWith('batch:')) {
      const g = pool.find((q) => q.generated?.batch === scope.slice(6))
      return `Trap gauntlet: ${trapById(g?.generated?.trap)?.name ?? 'generated items'}`
    }
    if (scope.includes('.')) return skillById(scope as SkillId)?.name ?? scope
    const sc = scenarioById(scope)
    if (sc) return `Scenario ${sc.num}: ${sc.title}`
    return domainById(scope as DomainId).name
  }, [scope, pool])

  if (!items) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Practice</h1>
          <p className="mt-1 text-muted">
            Instant feedback with an explanation for every option. Mark answers you guessed as <em>not sure</em>. They go into your review queue even if they were right.
          </p>
        </header>
        <div className="card space-y-4">
          <label className="block text-sm font-medium">
            Scope
            <select className="field mt-1 w-full" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="mixed">Mixed: all domains, weighted like the exam</option>
              {SCENARIOS.length > 0 && (
                <optgroup label="By exam scenario">
                  {SCENARIOS.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      Scenario {sc.num}: {sc.title} ({QUESTIONS.filter((x) => x.scenario === sc.id).length})
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="By trap (items where this wrong-answer pattern is on offer)">
                {TRAPS.map((t) => {
                  const n = QUESTIONS.filter((x) => x.options.some((o) => !o.correct && o.trap === t.id)).length
                  return n > 0 ? (
                    <option key={t.id} value={`trap:${t.id}`}>
                      Trap: {t.name} ({n})
                    </option>
                  ) : null
                })}
              </optgroup>
              {scope.startsWith('batch:') && <option value={scope}>{scopeLabel}</option>}
              {DOMAINS.map((d) => (
                <optgroup key={d.id} label={`D${d.num}. ${d.name} (${d.weight}%)`}>
                  <option value={d.id}>All of D{d.num}</option>
                  {ALL_SKILLS.filter((s) => s.domain === d.id).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id.toUpperCase()} {s.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <fieldset>
            <legend className="text-sm font-medium">Questions</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {(['all', 'new', 'missed'] as Filter[]).map((f) => (
                <button key={f} className={filter === f ? 'btn-primary' : 'btn'} onClick={() => setFilter(f)} aria-pressed={filter === f}>
                  {{ all: 'Any', new: 'Not yet seen', missed: 'Missed last time' }[f]}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-medium">How many</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {COUNTS.map((c) => (
                <button key={c} className={count === c ? 'btn-primary' : 'btn'} onClick={() => setCount(c)} aria-pressed={count === c}>
                  {c === 0 ? 'All' : c}
                </button>
              ))}
            </div>
          </fieldset>
          <button
            className="btn-primary w-full"
            onClick={() => {
              setParams({})
              start()
            }}
          >
            Start practice
          </button>
          <p className="text-xs text-muted">Keyboard: 1–5 to select · Enter to check (as sure) / next.</p>
        </div>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="card mx-auto max-w-2xl space-y-3">
        <p>No questions match that selection ({scopeLabel}).</p>
        <button className="btn" onClick={() => setItems(null)}>Change selection</button>
      </div>
    )
  }

  if (!q || !item) {
    const correct = results.filter((r) => r.correct).length
    const unsure = results.filter((r) => r.correct && !r.sure).length
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="card">
          <h1 className="text-xl font-bold">Session complete</h1>
          <p className="mt-1 text-muted">{scopeLabel}</p>
          <p className="mt-4 text-4xl font-bold tabular-nums">
            {correct}/{results.length}
            <span className="ml-2 text-lg text-muted">{results.length ? Math.round((correct / results.length) * 100) : 0}%</span>
          </p>
          {unsure > 0 && <p className="mt-2 text-sm text-muted">{unsure} correct but unsure, so they were added to review.</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => start()}>Another round</button>
            <button className="btn" onClick={() => setItems(null)}>Change selection</button>
            <Link className="btn" to={path('/review')}>Go to review</Link>
          </div>
        </div>
        {results.some((r) => !r.correct) && (
          <div className="card">
            <h2 className="mb-2 font-semibold">Missed</h2>
            <ul className="space-y-1 text-sm">
              {results.filter((r) => !r.correct).map((r) => {
                const mq = questionById.get(r.qid)!
                return (
                  <li key={r.qid}>
                    <Link className="text-accent underline" to={path(`/study/${mq.skill}`)}>{skillById(mq.skill)?.name}</Link>
                    <span className="text-muted"> · {mq.takeaway}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>{scopeLabel}</span>
        <span className="tabular-nums">
          {index + 1} / {items.length} · {results.filter((r) => r.correct).length} correct
        </span>
      </div>
      <QuestionCard key={item.qid + index} question={q} order={item.order} selected={selected} onChange={setSelected} revealed={revealed} />
      <div className="flex flex-wrap justify-end gap-2">
        {!revealed ? (
          <>
            <button className="btn" disabled={!ready} onClick={() => submit(false)}>Check: not sure</button>
            <button className="btn-primary" disabled={!ready} onClick={() => submit(true)}>Check: sure</button>
          </>
        ) : (
          <button className="btn-primary" onClick={next}>{index + 1 < items.length ? 'Next question' : 'Finish'}</button>
        )}
      </div>
    </div>
  )
}
