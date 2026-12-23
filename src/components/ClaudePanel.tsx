import { useState } from 'react'
import { MODELS, modelOf, setClaudeSettings, useClaudeSettings } from '../lib/claude'

/** API key + model for the optional Claude features. The key stays in this browser. */
export function ClaudePanel() {
  const settings = useClaudeSettings()
  const [draft, setDraft] = useState('')
  const connected = Boolean(settings.apiKey)
  const masked = settings.apiKey ? `${settings.apiKey.slice(0, 10)}…${settings.apiKey.slice(-4)}` : ''

  return (
    <section className="card space-y-3" aria-label="Claude connection">
      <div>
        <h2 className="font-semibold">Claude connection <span className="font-normal text-muted">(optional)</span></h2>
        <p className="mt-1 text-sm text-muted">
          With your own Anthropic API key, Claude can explain why a wrong pick looked right and write a fresh, verified gauntlet of
          items aimed at one trap. Everything else on this site works without it.
        </p>
      </div>
      {connected ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="chip border-ok bg-ok-soft">Connected</span>
          <code className="text-muted">{masked}</code>
          <button type="button" className="btn" onClick={() => setClaudeSettings({ model: settings.model })}>
            Remove key
          </button>
        </div>
      ) : (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (draft.trim()) setClaudeSettings({ ...settings, apiKey: draft.trim() })
            setDraft('')
          }}
        >
          <label className="sr-only" htmlFor="claude-key">Anthropic API key</label>
          <input
            id="claude-key"
            className="field min-w-0 flex-1"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-ant-…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button className="btn-primary" type="submit" disabled={!draft.trim()}>Save key</button>
        </form>
      )}
      <label className="block text-sm font-medium">
        Model
        <select className="field mt-1 w-full" value={modelOf(settings)} onChange={(e) => setClaudeSettings({ ...settings, model: e.target.value })}>
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>{m.label}</option>
          ))}
        </select>
      </label>
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
        <li>
          The key is stored only in this browser (its own storage entry, never included in progress exports) and is sent only to
          api.anthropic.com. Anyone with access to this browser profile can read it, so use a key with a low spend limit and remove it
          on shared machines.
        </li>
        <li>Get a key in the Claude Console (platform.claude.com) under API keys. Usage is billed to that Console account.</li>
        <li>Rough cost with Opus 5.5: a debrief is about a cent; a five-item gauntlet (writing plus a blind review) is roughly $0.20–0.40.</li>
      </ul>
    </section>
  )
}
