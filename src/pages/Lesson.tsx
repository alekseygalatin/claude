import { Link, useParams } from 'react-router-dom'
import { FlipCard } from '../components/FlipCard'
import { Markdown } from '../components/Markdown'
import { domainById } from '../content/index'
import type { SkillId } from '../content/types'
import { useExam, usePath } from '../lib/examContext'
import { newCard } from '../lib/srs'
import { useAppState, useStore } from '../lib/store'

export function Lesson() {
  const { skillId } = useParams()
  const { skills: ALL_SKILLS, flashcards: FLASHCARDS, lessons: LESSONS, questions: QUESTIONS } = useExam()
  const path = usePath()
  const { setState } = useStore()
  const idx = ALL_SKILLS.findIndex((s) => s.id === skillId)
  const read = useAppState((s) => (skillId ? s.lessonsRead[skillId as SkillId] : undefined))
  const srs = useAppState((s) => s.srs)
  if (idx < 0) return <p>Unknown skill. <Link className="text-accent underline" to={path('/study')}>Back to study guide</Link></p>

  const skill = ALL_SKILLS[idx]
  const domain = domainById(skill.domain)
  const text = LESSONS[skill.id]
  const cards = FLASHCARDS.filter((f) => f.skill === skill.id)
  const qCount = QUESTIONS.filter((q) => q.skill === skill.id).length
  const prev = ALL_SKILLS[idx - 1]
  const next = ALL_SKILLS[idx + 1]
  const unqueued = cards.filter((c) => !srs[`f:${c.id}`])

  const markRead = () =>
    setState((s) => ({ ...s, lessonsRead: { ...s.lessonsRead, [skill.id]: read ? undefined : Date.now() } }))
  const queueCards = () =>
    setState((s) => {
      const add = Object.fromEntries(unqueued.map((c) => [`f:${c.id}`, newCard()]))
      return { ...s, srs: { ...s.srs, ...add } }
    })

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-4">
        <nav className="text-sm text-muted">
          <Link to={path('/study')} className="hover:text-accent">Study</Link> / <Link to={path(`/study#${domain.id}`)} className="hover:text-accent">D{domain.num} {domain.short}</Link> / {skill.id.toUpperCase()}
        </nav>
        <div className="card">
          {text ? <Markdown text={text} /> : <p className="text-muted">The lesson for this skill hasn't been written yet. {skill.summary}</p>}
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          {prev ? <Link className="btn" to={path(`/study/${prev.id}`)}>← {prev.name}</Link> : <span />}
          {next && <Link className="btn" to={path(`/study/${next.id}`)}>{next.name} →</Link>}
        </div>
      </div>
      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <div className="card space-y-3">
          <button className={read ? 'btn w-full' : 'btn-primary w-full'} onClick={markRead}>
            {read ? '✓ Marked as read' : 'Mark lesson as read'}
          </button>
          <Link className="btn w-full" to={path(`/practice?skill=${skill.id}`)}>Drill this skill ({qCount})</Link>
          <p className="text-xs text-muted">{domain.weight}% domain · {skill.summary}</p>
        </div>
        {cards.length > 0 && (
          <div className="card space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Flashcards</h2>
              <span className="text-xs text-muted">{cards.length}</span>
            </div>
            {cards.map((c) => <FlipCard key={c.id} card={c} />)}
            <button className="btn w-full" disabled={unqueued.length === 0} onClick={queueCards}>
              {unqueued.length === 0 ? 'All cards in review deck' : `Add ${unqueued.length} to review deck`}
            </button>
          </div>
        )}
      </aside>
    </div>
  )
}
