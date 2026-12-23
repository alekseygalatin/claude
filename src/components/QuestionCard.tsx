import { Link } from 'react-router-dom'
import { domainById, examOfDomain, examPath, lessonPath, scenarioById, skillById } from '../content/index'
import { trapById } from '../content/traps'
import type { OptionId, Question } from '../content/types'
import { displayLetter } from '../lib/exam'
import { isCorrect } from '../lib/scoring'
import { PickDebrief } from './PickDebrief'

interface Props {
  question: Question
  order: OptionId[]
  selected: OptionId[]
  onChange?: (next: OptionId[]) => void
  revealed?: boolean
  /** Hide domain/skill labels (exam mode). */
  hideMeta?: boolean
  number?: number
}

export function toggleSelection(q: Question, selected: OptionId[], id: OptionId): OptionId[] {
  if (q.type === 'single') return [id]
  return selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]
}

export function QuestionCard({ question: q, order, selected, onChange, revealed = false, hideMeta = false, number }: Props) {
  const skill = skillById(q.skill)
  const scenario = scenarioById(q.scenario)
  const correct = revealed ? isCorrect(q, selected) : undefined
  const optionsById = Object.fromEntries(q.options.map((o) => [o.id, o]))

  return (
    <article className="card space-y-4" aria-label={number ? `Question ${number}` : 'Question'}>
      {!hideMeta && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip">D{domainById(q.domain).num} · {domainById(q.domain).short}</span>
          {skill && <span className="chip">{skill.name}</span>}
          <span className="chip">{q.type === 'multi' ? `Multi-select · choose ${q.selectCount}` : 'Single answer'}</span>
          {q.generated && (
            <span className="chip border-warn bg-warn-soft" title="Written by Claude for your trap gauntlet and checked by a second, blind Claude review. Not from the curated bank.">
              AI-generated
            </span>
          )}
        </div>
      )}
      {!hideMeta && scenario && (
        <details className="rounded-lg border border-line bg-surface-2 px-4 py-2 text-sm">
          <summary className="cursor-pointer font-medium">
            Scenario {scenario.num}: {scenario.title}
          </summary>
          <p className="mt-2 leading-relaxed text-muted">{scenario.brief}</p>
        </details>
      )}
      <p className="whitespace-pre-line text-[1.02rem] leading-relaxed">{q.stem}</p>
      {q.type === 'multi' && !revealed && (
        <p className="text-sm text-muted">
          Select {q.selectCount}. ({selected.length}/{q.selectCount} selected) No partial credit.
        </p>
      )}
      <div role={q.type === 'single' ? 'radiogroup' : 'group'} className="space-y-2">
        {order.map((id, i) => {
          const o = optionsById[id]
          const isSel = selected.includes(id)
          let cls = 'border-line bg-surface hover:bg-surface-2'
          if (isSel && !revealed) cls = 'border-accent bg-accent-soft'
          if (revealed && o.correct) cls = 'border-ok bg-ok-soft'
          if (revealed && isSel && !o.correct) cls = 'border-bad bg-bad-soft'
          return (
            <div key={id}>
              <button
                type="button"
                role={q.type === 'single' ? 'radio' : 'checkbox'}
                aria-checked={isSel}
                disabled={revealed || !onChange}
                onClick={() => onChange?.(toggleSelection(q, selected, id))}
                className={`flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left transition disabled:cursor-default ${cls}`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border text-xs font-semibold ${
                    q.type === 'single' ? 'rounded-full' : 'rounded-md'
                  } ${isSel ? 'border-accent bg-accent text-white dark:text-[#10202c]' : 'border-line text-muted'}`}
                >
                  {displayLetter(i)}
                </span>
                <span className="flex-1 leading-relaxed">{o.text}</span>
                {revealed && o.correct && <span className="text-sm font-semibold text-ok">Correct</span>}
                {revealed && isSel && !o.correct && <span className="text-sm font-semibold text-bad">Your pick</span>}
              </button>
              {revealed && (
                <p className={`mt-1 ml-9 text-sm leading-relaxed ${o.correct ? 'text-ok' : 'text-muted'}`}>
                  {!o.correct && trapById(o.trap) && (
                    <Link
                      className="mr-2 inline-block rounded-full border border-line px-2 py-0.5 text-xs font-medium text-muted no-underline hover:border-accent hover:text-accent"
                      to={`${examPath(examOfDomain(q.domain), '/traps')}?focus=${o.trap}`}
                      title={trapById(o.trap)!.tell}
                    >
                      Trap: {trapById(o.trap)!.name}
                    </Link>
                  )}
                  {o.why}
                </p>
              )}
            </div>
          )
        })}
      </div>
      {revealed && (
        <div className={`rounded-lg border px-4 py-3 ${correct ? 'border-ok bg-ok-soft' : 'border-bad bg-bad-soft'}`}>
          <p className="font-semibold">{correct ? 'Correct.' : selected.length === 0 ? 'Not answered.' : 'Incorrect.'}</p>
          <p className="mt-1 text-sm">
            <span className="font-semibold">Takeaway: </span>
            {q.takeaway}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {skill && (
              <Link className="text-accent underline" to={lessonPath(skill.id)}>
                Study: {skill.name}
              </Link>
            )}
            {q.refs?.map((r) => (
              <a key={r} className="text-accent underline" href={r} target="_blank" rel="noreferrer">
                {r.replace(/^https:\/\/(www\.)?/, '').slice(0, 60)}
              </a>
            ))}
          </div>
          {!correct && selected.length > 0 && !hideMeta && (
            <div className="mt-3">
              <PickDebrief question={q} picked={selected} letterOf={(id) => displayLetter(order.indexOf(id))} />
            </div>
          )}
        </div>
      )}
    </article>
  )
}
