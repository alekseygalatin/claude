import { useRef, useState } from 'react'
import { EXAM, OFFICIAL_RESOURCES } from '../content/blueprint'
import { FLASHCARDS, LABS, QUESTIONS } from '../content/index'
import { emptyState, exportState, importState } from '../lib/storage'
import { getState, replaceState } from '../lib/store'

const SOURCES = [
  { title: 'Preporato: CCAR-P exam changes on 7 Dec 2026', url: 'https://preporato.com/blog/ccar-p-exam-changes-december-2026' },
  { title: 'AI Cert Guides: CCAR-P exam guide', url: 'https://aicertguides.com/blog/claude-certified-architect-professional-exam-guide' },
  { title: 'dev.to: What changes in the CCAR-P exam on 7 December 2026', url: 'https://dev.to/airunbookprep/what-changes-in-the-claude-certified-architect-professional-exam-on-7-december-2026-56kk' },
  { title: 'Timo Labs: Claude certification exam changes', url: 'https://www.timolabs.dev/claude-certification-exam-changes' },
  { title: 'Whizlabs: CCAR-P exam guide', url: 'https://www.whizlabs.com/blog/ccar-p-exam-guide/' },
  { title: 'Educative: what the CCAR-P exam tests', url: 'https://www.educative.io/courses/claude-certified-architect-professional-exam/what-this-exam-tests' },
]

export function About() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string>()

  const download = () => {
    const blob = new Blob([exportState(getState())], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `ccarp-progress-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const upload = async (file: File) => {
    const next = importState(await file.text())
    if (!next) return setMsg('That file is not a valid progress export.')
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
          Every question, lesson, flashcard and lab is original practice material written to the published blueprint. None of it is real exam content. The exam format (scenario-based multiple choice only, 70 items, 120 minutes, 720 to pass), fee and retake rules are confirmed on the official certification FAQ and policies pages. The blueprint here (domains, weights and the 39 skills) comes from public third-party summaries of the official guide, which matched each other. Always check details against the official exam guide on the Partner Academy.
        </p>
        <p className="text-sm text-muted">
          Bank: {QUESTIONS.length} questions · {FLASHCARDS.length} flashcards · {LABS.length} labs.
        </p>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">Your data</h2>
        <p className="text-sm text-muted">
          Progress is stored only in this browser (localStorage). Nothing is sent anywhere. Export it to back it up or move it to another device.
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={download}>Export progress</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import progress</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <button
            className="btn text-bad"
            onClick={() => {
              if (window.confirm('Erase all progress in this browser? Export first if you want a backup.')) {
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
          {OFFICIAL_RESOURCES.map((r) => (
            <li key={r.url}><a className="text-accent underline" href={r.url} target="_blank" rel="noreferrer">{r.title}</a></li>
          ))}
        </ul>
      </section>

      <section className="card space-y-2">
        <h2 className="text-lg font-semibold">Blueprint sources</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {SOURCES.map((r) => (
            <li key={r.url}><a className="text-accent underline" href={r.url} target="_blank" rel="noreferrer">{r.title}</a></li>
          ))}
        </ul>
      </section>
    </div>
  )
}
