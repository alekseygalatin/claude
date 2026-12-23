import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EXAMS, examOfDomain, examPath } from '../content/index'
import { trapById } from '../content/traps'
import type { OptionId, Question } from '../content/types'
import { friendlyError, useHasClaude } from '../lib/claude'
import type { Debrief } from '../lib/claudeTasks'

/** "Why did I pick that?": Claude diagnoses the belief behind a wrong pick (needs the learner's own API key). */
export function PickDebrief({ question: q, picked, letterOf }: { question: Question; picked: OptionId[]; letterOf: (id: OptionId) => string }) {
  const hasClaude = useHasClaude()
  const [open, setOpen] = useState(false)
  const [reasoning, setReasoning] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Debrief | null>(null)
  const [error, setError] = useState<string | null>(null)
  const exam = examOfDomain(q.domain)

  if (!hasClaude) return null
  if (!open)
    return (
      <button type="button" className="btn text-sm" onClick={() => setOpen(true)}>
        Why did I pick that? Ask Claude
      </button>
    )

  const ask = async () => {
    setBusy(true)
    setError(null)
    try {
      const { debriefPick } = await import('../lib/claudeTasks')
      setResult(await debriefPick(EXAMS[exam], q, picked, reasoning))
    } catch (e) {
      setError(await friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  const trap = result ? trapById(result.trap) : undefined
  return (
    <section className="space-y-3 rounded-lg border border-line bg-surface-2 px-4 py-3" aria-label="Claude debrief">
      {!result && (
        <>
          <label className="block text-sm font-medium" htmlFor={`why-${q.id}`}>
            What made {picked.map(letterOf).join(' + ')} look right to you? <span className="font-normal text-muted">(optional, but the diagnosis is much better with it)</span>
          </label>
          <textarea
            id={`why-${q.id}`}
            className="field min-h-20 w-full"
            value={reasoning}
            maxLength={1500}
            onChange={(e) => setReasoning(e.target.value)}
            placeholder="e.g. I thought telling the model to check first would be enough…"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-primary" disabled={busy} onClick={ask}>
              {busy ? 'Diagnosing…' : 'Diagnose my pick'}
            </button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
            <span className="text-xs text-muted">Sends this item and your note to Claude with your API key.</span>
          </div>
        </>
      )}
      {error && <p className="text-sm text-bad" role="alert">{error}</p>}
      {result && (
        <div className="space-y-2 text-sm leading-relaxed">
          <p className="font-semibold">“{result.misconception}”</p>
          <p>{result.diagnosis}</p>
          <p>
            <span className="font-semibold">Next time: </span>
            {result.tip}
          </p>
          {trap && (
            <p className="text-muted">
              Pattern:{' '}
              <Link className="text-accent underline" to={`${examPath(exam, '/traps')}?focus=${trap.id}`}>
                {trap.name}
              </Link>
            </p>
          )}
        </div>
      )}
    </section>
  )
}
