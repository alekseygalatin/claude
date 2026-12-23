import { Link, useParams } from 'react-router-dom'
import { Markdown } from '../components/Markdown'
import { skillById } from '../content/index'
import { useExam, usePath } from '../lib/examContext'
import { useAppState, useStore } from '../lib/store'

/** Split a lab into body and checklist items (the final "## Checklist" section). */
export function splitLab(text: string): { body: string; checklist: string[] } {
  const m = text.match(/^## Checklist\s*$/m)
  if (!m || m.index === undefined) return { body: text, checklist: [] }
  const body = text.slice(0, m.index)
  const checklist = text
    .slice(m.index + m[0].length)
    .split('\n')
    .filter((l) => /^- \[[ xX]\] /.test(l))
    .map((l) => l.replace(/^- \[[ xX]\] /, '').trim())
  return { body, checklist }
}

export function Labs() {
  const { labs: LABS, labText: LAB_TEXT } = useExam()
  const path = usePath()
  const labs = useAppState((s) => s.labs)
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Hands-on labs</h1>
        <p className="mt-1 text-muted">
          The exam is written for people with production experience. These labs give you that experience quickly with the real Claude API, Claude Code, MCP and the Agent SDK. You'll need an API key, and most labs cost only a few cents.
        </p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2">
        {LABS.map((lab) => {
          const total = splitLab(LAB_TEXT[lab.id] ?? '').checklist.length
          const done = (labs[lab.id] ?? []).length
          return (
            <Link key={lab.id} to={path(`/labs/${lab.id}`)} className="card block transition hover:border-accent">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-semibold">{lab.title}</h2>
                <span className={`chip shrink-0 ${total && done === total ? 'text-ok' : ''}`}>{total ? `${done}/${total}` : '—'}</span>
              </div>
              <p className="mt-1 text-sm text-muted">{lab.summary}</p>
              <div className="mt-3 flex flex-wrap gap-1">
                <span className="chip">~{lab.minutes} min</span>
                {lab.skills.map((s) => (
                  <span key={s} className="chip" title={skillById(s)?.name}>{s.toUpperCase()}</span>
                ))}
              </div>
            </Link>
          )
        })}
        {LABS.length === 0 && <p className="text-muted">Labs are being written.</p>}
      </div>
    </div>
  )
}

const NONE: number[] = []

export function Lab() {
  const { labs: LABS, labText: LAB_TEXT } = useExam()
  const path = usePath()
  const { setState } = useStore()
  const { labId } = useParams()
  const lab = LABS.find((l) => l.id === labId)
  const checked = useAppState((s) => (labId ? s.labs[labId] : undefined)) ?? NONE
  if (!lab || !LAB_TEXT[lab.id]) return <p>Lab not found. <Link className="text-accent underline" to={path('/labs')}>All labs</Link></p>
  const { body, checklist } = splitLab(LAB_TEXT[lab.id])
  const toggle = (i: number) =>
    setState((s) => {
      const cur = s.labs[lab.id] ?? []
      return { ...s, labs: { ...s.labs, [lab.id]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i] } }
    })
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="card min-w-0">
        <nav className="mb-3 text-sm text-muted">
          <Link to={path('/labs')} className="hover:text-accent">Labs</Link> / {lab.title}
        </nav>
        <Markdown text={body} />
      </div>
      <aside className="card space-y-3 lg:sticky lg:top-20 lg:self-start">
        <h2 className="font-semibold">Checklist</h2>
        <ul className="space-y-2">
          {checklist.map((c, i) => (
            <li key={i}>
              <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={checked.includes(i)} onChange={() => toggle(i)} />
                <span className={checked.includes(i) ? 'text-muted line-through' : ''}>
                  {c.split(/(`[^`]+`)/).map((part, j) =>
                    part.startsWith('`') && part.endsWith('`') ? (
                      <code key={j} className="rounded bg-surface-2 px-1 text-[0.85em]">{part.slice(1, -1)}</code>
                    ) : (
                      part
                    ),
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="border-t border-line pt-3 text-xs text-muted">
          Skills:{' '}
          {lab.skills.map((s, i) => (
            <span key={s}>
              {i > 0 && ', '}
              <Link className="text-accent underline" to={path(`/study/${s}`)}>{skillById(s)?.name ?? s}</Link>
            </span>
          ))}
        </div>
      </aside>
    </div>
  )
}
