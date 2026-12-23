import { useRef, useState } from 'react'
import { emptyState, exportState, importState } from '../lib/storage'
import { useExam } from '../lib/examContext'
import { useStore } from '../lib/store'

export function About() {
  const exam = useExam()
  const { meta: EXAM } = exam
  const { getState, replaceState } = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string>()

  const download = () => {
    const blob = new Blob([exportState(getState(), exam.key)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${EXAM.code.toLowerCase()}-progress-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const upload = async (file: File) => {
    const next = importState(await file.text(), exam.key)
    if (!next) return setMsg(`That file is not a valid ${EXAM.code} progress export.`)
    replaceState(next)
    setMsg('Progress imported.')
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="card space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">About this site</h1>
        <p>
          An <strong>unofficial</strong> study and practice site for the {EXAM.name} ({EXAM.code}) exam, aligned to exam guide{' '}
          {EXAM.guideVersion}. It is not affiliated with or endorsed by Anthropic.
        </p>
        <p className="text-sm text-muted">
          Every question, lesson, flashcard and lab is original practice material written to the published blueprint. None of it is real exam content. {exam.provenance}
        </p>
        <p className="text-sm text-muted">
          Bank: {exam.questions.length} questions · {exam.flashcards.length} flashcards · {exam.labs.length} labs.
        </p>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">Your data</h2>
        <p className="text-sm text-muted">
          Progress is stored only in this browser (localStorage), separately for each exam. Nothing is sent anywhere. Export and import below apply to your {EXAM.code} progress only.
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={download}>Export progress</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import progress</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <button
            className="btn text-bad"
            onClick={() => {
              if (window.confirm(`Erase all ${EXAM.code} progress in this browser? Export first if you want a backup.`)) {
                replaceState(emptyState())
                setMsg('Progress reset.')
              }
            }}
          >
            Reset progress
          </button>
        </div>
        {msg && <p className="text-sm" role="status">{msg}</p>}
      </section>

      <section className="card space-y-2">
        <h2 className="text-lg font-semibold">Official resources</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {exam.officialResources.map((r) => (
            <li key={r.url}><a className="text-accent underline" href={r.url} target="_blank" rel="noreferrer">{r.title}</a></li>
          ))}
        </ul>
      </section>

      {exam.sources.length > 0 && (
        <section className="card space-y-2">
          <h2 className="text-lg font-semibold">Blueprint sources</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {exam.sources.map((r) => (
              <li key={r.url}><a className="text-accent underline" href={r.url} target="_blank" rel="noreferrer">{r.title}</a></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
