import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { QuestionCard } from '../components/QuestionCard'
import { flashcardById, questionById, skillById } from '../content/index'
import type { DomainId, OptionId } from '../content/types'
import { useExam, usePath } from '../lib/examContext'
import { recordAnswer } from '../lib/progress'
import { mulberry32, newSeed, shuffle } from '../lib/random'
import { isCorrect } from '../lib/scoring'
import { dueKeys, MAX_BOX, newCard, review } from '../lib/srs'
import { useAppState, useStore } from '../lib/store'

export function Review() {
  const { domains: DOMAINS, flashcards: FLASHCARDS } = useExam()
  const path = usePath()
  const { getState, setState } = useStore()
  const srs = useAppState((s) => s.srs)
  const [queue, setQueue] = useState<string[] | null>(null)
  const [pos, setPos] = useState(0)
  const due = dueKeys(srs)
  const boxes = Array.from({ length: MAX_BOX }, (_, i) => Object.values(srs).filter((c) => c.box === i + 1).length)
  const totalCards = Object.keys(srs).length

  const addCards = (domain: DomainId | 'all', n: number) =>
    setState((s) => {
      const fresh = FLASHCARDS.filter((f) => (domain === 'all' || f.domain === domain) && !s.srs[`f:${f.id}`])
      const pick = shuffle(fresh, mulberry32(newSeed())).slice(0, n)
      return { ...s, srs: { ...s.srs, ...Object.fromEntries(pick.map((f) => [`f:${f.id}`, newCard()])) } }
    })

  if (queue) {
    const key = queue[pos]
    if (!key)
      return (
        <div className="card mx-auto max-w-xl space-y-3 text-center">
          <h1 className="text-xl font-bold">Review done</h1>
          <p className="text-muted">You reviewed {queue.length} item(s). Come back tomorrow for the next batch.</p>
          <div className="flex justify-center gap-2">
            <button className="btn" onClick={() => setQueue(null)}>Back</button>
            <Link className="btn-primary" to={path('/practice')}>Practice new questions</Link>
          </div>
        </div>
      )
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="flex justify-between text-sm text-muted">
          <span>Spaced review</span>
          <span className="tabular-nums">{pos + 1} / {queue.length}</span>
        </div>
        {key.startsWith('q:') ? (
          <QuestionReview key={key} qid={key.slice(2)} onDone={() => setPos((p) => p + 1)} />
        ) : (
          <CardReview key={key} fid={key.slice(2)} onDone={() => setPos((p) => p + 1)} />
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Spaced review</h1>
        <p className="mt-1 text-muted">
          Questions you missed or weren't sure about, plus the flashcards you add, come back at growing intervals (1, 2, 4, 8, 16 days). A correct answer moves an item up a box. A miss sends it back to box 1.
        </p>
      </header>
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-3xl font-bold tabular-nums">{due.length}</div>
            <div className="text-sm text-muted">due now · {totalCards} in deck</div>
          </div>
          <button className="btn-primary" disabled={due.length === 0} onClick={() => { setQueue(shuffle(due, mulberry32(newSeed())).sort((a, b) => getState().srs[a].box - getState().srs[b].box)); setPos(0) }}>
            Start review
          </button>
        </div>
        <div className="grid grid-cols-5 gap-2 text-center text-xs">
          {boxes.map((n, i) => (
            <div key={i} className="rounded-lg bg-surface-2 py-2">
              <div className="text-lg font-semibold tabular-nums">{n}</div>
              <div className="text-muted">box {i + 1}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="card space-y-3">
        <h2 className="font-semibold">Add flashcards to your deck</h2>
        <p className="text-sm text-muted">Cards from lessons you've read stick best. You can also add them from each lesson page.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => addCards('all', 10)}>+10 mixed</button>
          {DOMAINS.map((d) => (
            <button key={d.id} className="btn" onClick={() => addCards(d.id, 5)} title={d.name}>
              +5 D{d.num}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">{FLASHCARDS.filter((f) => !srs[`f:${f.id}`]).length} cards not yet in your deck.</p>
      </div>
    </div>
  )
}

function QuestionReview({ qid, onDone }: { qid: string; onDone: () => void }) {
  const { setState } = useStore()
  const q = questionById.get(qid)
  const order = useMemo(() => (q ? shuffle(q.options.map((o) => o.id), mulberry32(newSeed())) : []), [q])
  const [sel, setSel] = useState<OptionId[]>([])
  const [revealed, setRevealed] = useState(false)
  useEffect(() => {
    // The question was removed from the bank: drop it from the deck and move on.
    if (q) return
    setState((s) => {
      const rest = { ...s.srs }
      delete rest[`q:${qid}`]
      return { ...s, srs: rest }
    })
    onDone()
  }, [q, qid, onDone, setState])
  if (!q) return null
  const check = (sure: boolean) => {
    setRevealed(true)
    setState((s) => recordAnswer(s, q, sel, sure))
  }
  return (
    <>
      <QuestionCard question={q} order={order} selected={sel} onChange={setSel} revealed={revealed} />
      <div className="flex justify-end gap-2">
        {!revealed ? (
          <>
            <button className="btn" disabled={sel.length !== q.selectCount} onClick={() => check(false)}>Check: not sure</button>
            <button className="btn-primary" disabled={sel.length !== q.selectCount} onClick={() => check(true)}>Check: sure</button>
          </>
        ) : (
          <button className="btn-primary" onClick={onDone}>{isCorrect(q, sel) ? 'Next' : 'Next (back to box 1)'}</button>
        )}
      </div>
    </>
  )
}

function CardReview({ fid, onDone }: { fid: string; onDone: () => void }) {
  const { setState } = useStore()
  const card = flashcardById.get(fid)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!card) onDone()
  }, [card, onDone])
  if (!card) return null
  const grade = (ok: boolean) => {
    setState((s) => ({ ...s, srs: { ...s.srs, [`f:${fid}`]: review(s.srs[`f:${fid}`] ?? newCard(), ok) } }))
    onDone()
  }
  return (
    <div className="card space-y-4">
      <div className="chip">{skillById(card.skill)?.name}</div>
      <p className="text-lg leading-relaxed">{card.front}</p>
      {shown ? (
        <>
          <div className="rounded-lg border border-accent bg-accent-soft px-4 py-3 leading-relaxed">{card.back}</div>
          <div className="flex justify-end gap-2">
            <button className="btn" onClick={() => grade(false)}>Missed it</button>
            <button className="btn-primary" onClick={() => grade(true)}>Got it</button>
          </div>
        </>
      ) : (
        <div className="flex justify-end">
          <button className="btn-primary" onClick={() => setShown(true)}>Show answer</button>
        </div>
      )}
    </div>
  )
}
