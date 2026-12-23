import { TRAP_IDS, TRAPS, type TrapId } from '../content/traps'
import type { ExamConfig, OptionId, Question } from '../content/types'
import { claudeClient, FALLBACK, requireParsed } from './claude'
import {
  generatorPrompt,
  generatorSystem,
  type GauntletReport,
  type GauntletTarget,
  newBatchId,
  type RawItem,
  screen,
  toQuestion,
  verifierPrompt,
  verifierSystem,
  type Verdict,
} from './gauntlet'

async function zod() {
  const [z, helpers] = await Promise.all([import('zod/v4'), import('@anthropic-ai/sdk/helpers/beta/zod')])
  return { z, betaZodOutputFormat: helpers.betaZodOutputFormat }
}

// ── "Explain my pick" debrief ─────────────────────────────────────────────────────────────────────

export interface Debrief {
  diagnosis: string
  misconception: string
  trap: TrapId
  tip: string
}

export async function debriefPick(exam: ExamConfig, q: Question, picked: readonly OptionId[], reasoning: string): Promise<Debrief> {
  const { client, model } = await claudeClient()
  const { z, betaZodOutputFormat } = await zod()
  const schema = z.object({
    diagnosis: z.string(),
    misconception: z.string(),
    trap: z.enum(TRAP_IDS),
    tip: z.string(),
  })
  const item = {
    stem: q.stem,
    options: q.options.map((o) => ({ id: o.id, text: o.text, correct: o.correct, why: o.why, trap: o.trap ?? null })),
    takeaway: q.takeaway,
  }
  const res = await client.beta.messages.parse({
    model,
    max_tokens: 8000,
    ...FALLBACK,
    output_config: { effort: 'low', format: betaZodOutputFormat(schema) },
    system: `You are a tutor for the ${exam.meta.code} (${exam.meta.name}) certification exam. A learner answered a practice item wrongly. Your job is to find the belief that made the wrong option look right to them and to give them one way to catch it next time.

<trap_taxonomy>
${TRAPS.map((t) => `- ${t.id}: ${t.name}. ${t.summary}`).join('\n')}
</trap_taxonomy>

Write to the learner directly, in plain language.
- diagnosis: two or three sentences. If they explained their reasoning, respond to what they actually said, acknowledging what was reasonable in it before naming the gap. Point to the detail in the stem that decides the answer.
- misconception: one sentence naming the belief behind the pick, phrased as the belief itself (for example "Asking the model to be careful is enough to stop a risky action").
- trap: the taxonomy id that best matches the reasoning behind the pick (usually, but not always, the tag on the picked option).
- tip: one concrete check to run on the next question of this kind, in one sentence.`,
    messages: [
      {
        role: 'user',
        content: `<item>\n${JSON.stringify(item, null, 1)}\n</item>\n\nThe learner picked: ${picked.join(', ')}\n\n${
          reasoning.trim() ? `Their reasoning, in their words:\n<reasoning>\n${reasoning.trim().slice(0, 1500)}\n</reasoning>` : 'They did not explain their reasoning.'
        }`,
      },
    ],
  })
  return requireParsed(res)
}

// ── Trap gauntlet ────────────────────────────────────────────────────────────────────────────────

export type GauntletStage = 'writing' | 'checking' | 'reviewing'

export async function runGauntlet(
  exam: ExamConfig,
  target: GauntletTarget,
  onStage: (s: GauntletStage) => void,
  now = Date.now(),
  signal?: AbortSignal,
): Promise<GauntletReport & { batch: string }> {
  const { client, model } = await claudeClient()
  const { z, betaZodOutputFormat } = await zod()
  const skillIds = exam.skills.map((s) => s.id) as [string, ...string[]]
  const scenarioIds = (exam.scenarios.length ? exam.scenarios.map((s) => s.id) : ['none']) as [string, ...string[]]
  const itemSchema = z.object({
    skill: z.enum(skillIds),
    scenario: z.enum(scenarioIds).nullable(),
    objectives: z.array(z.number().int()),
    stem: z.string(),
    options: z.array(z.object({ text: z.string(), correct: z.boolean(), why: z.string(), trap: z.enum(TRAP_IDS).nullable() })),
    takeaway: z.string(),
    difficulty: z.number().int(),
  })

  onStage('writing')
  // Long output with thinking: stream so the request can't hit an HTTP timeout.
  const gen = await client.beta.messages
    .stream(
      {
        model,
        max_tokens: 32000,
        ...FALLBACK,
        output_config: { effort: 'high', format: betaZodOutputFormat(z.object({ items: z.array(itemSchema) })) },
        system: generatorSystem(exam),
        messages: [{ role: 'user', content: generatorPrompt(target) }],
      },
      { signal },
    )
    .finalMessage()
  const { items: raw } = requireParsed(gen)

  onStage('checking')
  const batch = newBatchId()
  const items = raw.map((r, i) => toQuestion(r as RawItem, exam, batch, i + 1, target.trap, now))

  onStage('reviewing')
  const verdictSchema = z.object({
    results: z.array(z.object({ index: z.number().int(), answer: z.array(z.string()), ambiguous: z.boolean(), factual_error: z.boolean(), note: z.string() })),
  })
  const review = await client.beta.messages
    .stream(
      {
        model,
        max_tokens: 32000,
        ...FALLBACK,
        output_config: { effort: 'high', format: betaZodOutputFormat(verdictSchema) },
        system: verifierSystem(exam),
        messages: [{ role: 'user', content: verifierPrompt(items) }],
      },
      { signal },
    )
    .finalMessage()
  const verdicts: Verdict[] = requireParsed(review).results
  return { ...screen(items, verdicts, exam), batch }
}
