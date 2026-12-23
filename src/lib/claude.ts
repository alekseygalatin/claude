import { useSyncExternalStore } from 'react'

/**
 * Bring-your-own-key access to the Claude API, straight from the browser. The key lives in its own
 * localStorage entry: it is never part of exported progress and is only ever sent to api.anthropic.com.
 */
export const CLAUDE_KEY = 'claude-cert-study:claude'

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (best quality)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (cheaper)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (cheapest, weakest items)' },
] as const
export const DEFAULT_MODEL = 'claude-opus-5-5'

export interface ClaudeSettings {
  apiKey?: string
  model?: string
}

function load(): ClaudeSettings {
  if (typeof window === 'undefined') return {}
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CLAUDE_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as ClaudeSettings) : {}
  } catch {
    return {}
  }
}

let current = load()
const listeners = new Set<() => void>()

export function setClaudeSettings(next: ClaudeSettings): void {
  current = next
  try {
    if (next.apiKey || next.model) localStorage.setItem(CLAUDE_KEY, JSON.stringify(next))
    else localStorage.removeItem(CLAUDE_KEY)
  } catch {
    // Storage unavailable: keep it for this tab only.
  }
  listeners.forEach((l) => l())
}

export const getClaudeSettings = () => current
export const modelOf = (s: ClaudeSettings) => (MODELS.some((m) => m.id === s.model) ? s.model! : DEFAULT_MODEL)

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useClaudeSettings = (): ClaudeSettings => useSyncExternalStore(subscribe, () => current, () => current)
export const useHasClaude = () => Boolean(useClaudeSettings().apiKey)

/** For tests. */
export function resetClaudeSettings(next: ClaudeSettings = {}) {
  current = next
  listeners.forEach((l) => l())
}

export class ClaudeError extends Error {}

/**
 * Loads the SDK on first use (keeps it out of the main bundle) and builds a browser client.
 * The SDK sends the `anthropic-dangerous-direct-browser-access` header when browser use is allowed.
 */
export async function claudeClient() {
  const { apiKey } = current
  if (!apiKey) throw new ClaudeError('Add your Anthropic API key first (Trap Radar → Claude connection).')
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  return { client: new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 }), Anthropic, model: modelOf(current) }
}

/** Turn SDK errors into a message a learner can act on. Most specific classes first. */
export async function friendlyError(e: unknown): Promise<string> {
  if (e instanceof ClaudeError) return e.message
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  if (e instanceof Anthropic.AuthenticationError) return 'The API key was rejected. Check it in the Claude connection panel.'
  if (e instanceof Anthropic.PermissionDeniedError) return 'This key is not allowed to use that model. Try another model or key.'
  if (e instanceof Anthropic.RateLimitError) return 'Rate limited by the API. Wait a minute and try again.'
  if (e instanceof Anthropic.BadRequestError) return `The API rejected the request: ${e.message}`
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach api.anthropic.com. Check your connection.'
  if (e instanceof Anthropic.APIError) return `API error ${e.status ?? ''}: ${e.message}`
  return e instanceof Error ? e.message : String(e)
}

/** Every request opts into server-side refusal fallback; a model without it simply runs alone. */
export const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }

/** Throws a readable error unless the response finished normally with parsed output. */
export function requireParsed<T>(res: { stop_reason: string | null; parsed_output?: T | null }): T {
  if (res.stop_reason === 'refusal') throw new ClaudeError('Claude declined this request. Try again or pick another trap.')
  if (res.stop_reason === 'max_tokens') throw new ClaudeError('The response was cut off. Try again (or a stronger model).')
  if (res.parsed_output == null) throw new ClaudeError('Claude returned output that did not match the expected format.')
  return res.parsed_output
}
