import guideMd from '../../docs/CONTENT_GUIDE.md?raw'
import { trapById, TRAPS, type TrapId } from '../content/traps'
import type { ExamConfig, Option, OptionId, Question, Skill, SkillId } from '../content/types'
import type { AppState } from './storage'
import { questionsWithTrap, trapsFallenFor } from './trapStats'
import { validateItem } from './validate'

export const GAUNTLET_SIZE = 5
/** Most generated items kept per exam; the oldest batches are dropped first. */
export const MAX_GENERATED = 200

/** A markdown section from its heading line up to the next heading of the same or higher level. */
export function section(md: string, heading: string): string {
  const lines = md.split('\n')
  const start = lines.findIndex((l) => l.startsWith(heading))
  if (start < 0) return ''
  const level = heading.match(/^#+/)?.[0].length ?? 2
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#+) /)
    if (m && m[1].length <= level) {
      end = i
      break
    }
  }
  return lines.slice(start, end).join('\n').trim()
}

export interface GauntletTarget {
  trap: TrapId
  skills: Skill[]
  examples: Question[]
}

/**
 * Aim the gauntlet where the learner is weakest on this trap: skills where they fell for it most,
 * then skills where the bank exercises it most.
 */
export function pickTarget(exam: Pick<ExamConfig, 'questions' | 'skills'>, trap: TrapId, attempts: AppState['attempts']): GauntletTarget {
  const withTrap = questionsWithTrap(exam.questions, trap)
  const score = new Map<SkillId, { falls: number; items: number }>()
  for (const q of withTrap) {
    const s = score.get(q.skill) ?? { falls: 0, items: 0 }
    s.items++
    const pick = attempts[q.id]?.lastPick
    if (pick && trapsFallenFor(q, pick).includes(trap)) s.falls++
    score.set(q.skill, s)
  }
  const ranked = [...score].sort(([, a], [, b]) => b.falls - a.falls || b.items - a.items).map(([id]) => id)
  const skills = ranked.slice(0, 3).map((id) => exam.skills.find((s) => s.id === id)!).filter(Boolean)
  // Two style examples from different skills where possible.
  const examples: Question[] = []
  for (const sid of ranked) {
    const q = withTrap.find((x) => x.skill === sid && !examples.includes(x))
    if (q) examples.push(q)
    if (examples.length === 2) break
  }
  return { trap, skills: skills.length ? skills : exam.skills.slice(0, 3), examples }
}

const exampleJson = (q: Question) =>
  JSON.stringify(
    {
      skill: q.skill,
      scenario: q.scenario ?? null,
      objectives: q.objectives ?? [],
      stem: q.stem,
      options: q.options.map((o) => ({ text: o.text, correct: o.correct, why: o.why, trap: o.trap ?? null })),
      takeaway: q.takeaway,
      difficulty: q.difficulty,
    },
    null,
    1,
  )

export function generatorSystem(exam: ExamConfig): string {
  const isF = exam.key === 'f'
  const principles = section(guideMd, '## What the exam rewards')
  const fRules = isF ? `${section(guideMd, '## How CCAR-F differs from CCAR-P')}\n\n${section(guideMd, '## Item rules')}` : ''
  const facts = section(guideMd, '## Facts checked against current docs')
  return `You write practice items for the ${exam.meta.code} (${exam.meta.name}) certification exam. A learner will use them to break one specific misconception, so every item must be realistic for the exam, technically correct against current Claude documentation, and answerable by reasoning about the situation rather than by spotting cues in the options.

<exam_principles>
${principles}
</exam_principles>
${fRules ? `\n<ccarf_rules>\n${fRules}\n</ccarf_rules>\n` : ''}
<verified_facts>
${facts}
</verified_facts>

<trap_taxonomy>
${TRAPS.map((t) => `- ${t.id}: ${t.name}. ${t.summary} Tell: ${t.tell}`).join('\n')}
</trap_taxonomy>
${isF ? `\n<scenarios>\n${exam.scenarios.map((s) => `- ${s.id} "${s.title}" (domains ${s.domains.join(', ')}): ${s.brief}`).join('\n')}\n</scenarios>\n` : ''}
Item format:
- The stem describes a concrete production situation in at least 150 characters, states the constraint that decides the answer, and ends with a clear question such as "What should the team do first?".
- Single-answer items have exactly 4 options and one correct. Multi-response items have exactly 5 options and 2 correct, and the stem ends with "(Choose TWO.)".
- Options are parallel in form and similar in length: each correct option's length is within 0.8 to 1.2 times the average distractor length. Never write "all of the above" or "none of the above", and never refer to an option by letter.
- Every option has a "why" of one or two sentences explaining why it is right or wrong in this situation.
- Every wrong option carries the id of the trap it embodies from the taxonomy; correct options have trap null.
- "objectives" lists the indexes of the skill objectives the item tests.${isF ? '\n- "scenario" is the scenario id that frames the item; the item\'s skill must belong to one of that scenario\'s domains, and the stem should read as part of that scenario.' : '\n- "scenario" is null.'}
- The takeaway is one sentence that states the principle.
- Stay inside the exam's scope and the verified facts. If a detail is not covered by the facts and you are not certain of it, write the item so the answer does not depend on it.
- Write new situations. Do not copy or lightly reword the example items.`
}

export function generatorPrompt(target: GauntletTarget, n = GAUNTLET_SIZE): string {
  const t = trapById(target.trap)
  if (!t) throw new Error(`Unknown trap ${target.trap}`)
  const counter = Math.max(1, Math.round(n / 5))
  return `The learner keeps falling for this trap:

<trap id="${t.id}">
Name: ${t.name}
What it does: ${t.summary}
How to spot it: ${t.tell}
What usually beats it: ${t.antidote}
</trap>

Write ${n} new items on these skills (spread the items across them):
${target.skills.map((s) => `<skill id="${s.id}" name="${s.name}">\n${(s.objectives ?? []).map((o, i) => `${i}. ${o}`).join('\n')}\n</skill>`).join('\n')}

In ${n - counter} of the items, the most tempting wrong option must embody "${t.id}", written so that someone holding the misconception would pick it, while the situation contains a clear reason it is wrong. Include at least one multi-response item.

In the other ${counter} item${counter > 1 ? 's' : ''}, write a counter-example: the correct answer looks like "${t.id}" at first glance, but the situation's constraint makes it the right call. This teaches the learner to read the constraint instead of applying a rule blindly. Tag that item's wrong options with whatever traps they embody.

Here are items from the bank, to show the expected style and difficulty (do not reuse their situations):
${target.examples.map((q) => `<example>\n${exampleJson(q)}\n</example>`).join('\n')}`
}

export function verifierSystem(exam: ExamConfig): string {
  return `You are an independent expert reviewer for ${exam.meta.code} (${exam.meta.name}) practice items. You see each item exactly as a candidate would, without the answer key.

<verified_facts>
${section(guideMd, '## Facts checked against current docs')}
</verified_facts>

For each item:
1. Choose the answer you would give: one letter for single-answer items, or as many letters as the stem asks for.
2. Set "ambiguous" to true if more than one answer is defensible, if no option is clearly best, or if the stem leaves out information the answer depends on.
3. Set "factual_error" to true if the stem or any option contradicts current Claude documentation or the verified facts.
4. Write a one-sentence note explaining your answer or the problem.
Judge each item on its own merits; do not assume the items share an answer pattern.`
}

const LETTERS: OptionId[] = ['A', 'B', 'C', 'D', 'E']

export function verifierPrompt(items: readonly Question[]): string {
  return items
    .map(
      (q, i) =>
        `<item index="${i}">\n${q.stem}\n${q.options.map((o) => `${o.id}. ${o.text}`).join('\n')}\n${q.type === 'multi' ? `(Select ${q.selectCount}.)` : '(Select one.)'}\n</item>`,
    )
    .join('\n\n')
}

/** The generator's output shape (mirrors the structured-output schema). */
export interface RawItem {
  skill: string
  scenario: string | null
  objectives: number[]
  stem: string
  options: { text: string; correct: boolean; why: string; trap: string | null }[]
  takeaway: string
  difficulty: number
}

export interface Verdict {
  index: number
  answer: string[]
  ambiguous: boolean
  factual_error: boolean
  note: string
}

export function toQuestion(raw: RawItem, exam: ExamConfig, batch: string, n: number, trap: TrapId, now: number): Question {
  const skill = exam.skills.find((s) => s.id === raw.skill)
  const options: Option[] = raw.options.slice(0, 5).map((o, i) => ({
    id: LETTERS[i],
    text: o.text.trim(),
    correct: Boolean(o.correct),
    why: o.why.trim(),
    ...(!o.correct && o.trap ? { trap: o.trap as TrapId } : {}),
  }))
  const correct = options.filter((o) => o.correct).length
  const d = Math.round(raw.difficulty)
  return {
    id: `g${exam.key}-${batch}-${n}`,
    domain: skill?.domain ?? exam.domains[0].id,
    skill: (skill?.id ?? raw.skill) as SkillId,
    type: correct > 1 || options.length === 5 ? 'multi' : 'single',
    selectCount: correct,
    stem: raw.stem.trim(),
    options,
    takeaway: raw.takeaway.trim(),
    difficulty: (d >= 1 && d <= 3 ? d : 2) as 1 | 2 | 3,
    ...(exam.key === 'f' && raw.scenario ? { scenario: raw.scenario as Question['scenario'] } : {}),
    objectives: raw.objectives.filter((o) => Number.isInteger(o)),
    generated: { at: now, batch, trap },
  }
}

export interface GauntletReport {
  kept: Question[]
  rejected: { stem: string; reason: string }[]
}

/** Structural validation first, then agreement with the blind reviewer. */
export function screen(items: readonly Question[], verdicts: readonly Verdict[] | null, exam: ExamConfig): GauntletReport {
  const kept: Question[] = []
  const rejected: GauntletReport['rejected'] = []
  items.forEach((q, i) => {
    const problems = validateItem(q, exam)
    if (problems.length) return rejected.push({ stem: q.stem, reason: `Failed checks: ${problems.slice(0, 2).join('; ')}` })
    if (!verdicts) return kept.push(q)
    const v = verdicts.find((x) => x.index === i)
    if (!v) return rejected.push({ stem: q.stem, reason: 'The reviewer did not return a verdict.' })
    const key = q.options.filter((o) => o.correct).map((o) => o.id).sort().join('')
    const answer = [...v.answer].map((a) => a.trim().toUpperCase()).sort().join('')
    if (v.factual_error) return rejected.push({ stem: q.stem, reason: `Reviewer found a factual problem: ${v.note}` })
    if (v.ambiguous) return rejected.push({ stem: q.stem, reason: `Reviewer found it ambiguous: ${v.note}` })
    if (answer !== key) return rejected.push({ stem: q.stem, reason: `Reviewer answered ${answer || '—'}, key is ${key}: ${v.note}` })
    kept.push(q)
  })
  return { kept, rejected }
}

/** Stored list after adding a batch: newest last, capped. */
export const addGenerated = (existing: readonly Question[], batch: readonly Question[]) => [...existing, ...batch].slice(-MAX_GENERATED)

/** Short random batch id (letters and digits), unique enough per learner. */
export const newBatchId = () => Math.random().toString(36).slice(2, 8).padEnd(5, '0')
