import { isTrapId } from '../content/traps'
import type { ExamConfig, Question } from '../content/types'

export const COUNT_WORDS = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE']

/**
 * Structural and cueing checks for one item, mirroring the bank's content tests. Used at runtime to
 * reject generated items before they reach a learner. Returns a list of problems (empty = valid).
 */
export function validateItem(q: Question, exam: Pick<ExamConfig, 'domains' | 'skills' | 'scenarios'>): string[] {
  const problems: string[] = []
  const p = (msg: string) => problems.push(msg)
  const domain = exam.domains.find((d) => d.id === q.domain)
  if (!domain) p(`unknown domain ${q.domain}`)
  const skill = exam.skills.find((s) => s.id === q.skill)
  if (!skill || skill.domain !== q.domain) p(`skill ${q.skill} is not in ${q.domain}`)
  if (exam.scenarios.length) {
    const sc = exam.scenarios.find((s) => s.id === q.scenario)
    if (!sc) p('needs a valid scenario')
    else if (!sc.domains.includes(q.domain)) p(`domain ${q.domain} is not a primary domain of ${sc.id}`)
  }
  for (const o of q.objectives ?? []) if (!(o >= 0 && o < (skill?.objectives?.length ?? 0))) p(`objective ${o} out of range`)
  if (![1, 2, 3].includes(q.difficulty)) p('difficulty must be 1, 2 or 3')

  const correct = q.options.filter((o) => o.correct)
  if (q.type === 'single') {
    if (q.selectCount !== 1) p('single must have selectCount 1')
    if (q.options.length !== 4) p('single must have 4 options')
  } else {
    if (q.selectCount < 2) p('multi needs selectCount >= 2')
    if (q.options.length !== 5) p('multi must have 5 options')
    if (!q.stem.includes(`(Choose ${COUNT_WORDS[q.selectCount - 1]}.)`)) p(`multi stem must contain "(Choose ${COUNT_WORDS[q.selectCount - 1]}.)"`)
  }
  if (correct.length !== q.selectCount) p(`has ${correct.length} correct options, expected ${q.selectCount}`)
  q.options.forEach((o, i) => {
    if (o.id !== String.fromCharCode(65 + i)) p(`option ${i} id should be ${String.fromCharCode(65 + i)}`)
    if (o.text.trim().length < 8) p(`option ${o.id} text too short`)
    if (o.why.trim().length < 20) p(`option ${o.id} needs a real explanation`)
    if (/\b(all|none) of the above\b/i.test(o.text)) p('no "all/none of the above"')
    if (/\b(option|answer|choice) [A-E]\b|\([A-E]\)/.test(o.why + o.text)) p(`option ${o.id} references a letter`)
    if (o.correct && o.trap) p(`key ${o.id} must not carry a trap`)
    if (!o.correct && !isTrapId(o.trap)) p(`distractor ${o.id} needs a valid trap`)
  })
  if (/\b(option|answer|choice) [A-E]\b/.test(q.stem)) p('stem references an option letter')
  if (q.stem.length < 150) p('stem too short to be a scenario')
  if (q.takeaway.trim().length < 15) p('missing takeaway')
  for (const r of q.refs ?? []) if (!r.startsWith('https://')) p(`ref not https: ${r}`)

  // Length cue: each key within 0.8–1.2x of the mean distractor length.
  const ds = q.options.filter((o) => !o.correct)
  const meanLen = ds.reduce((a, o) => a + o.text.length, 0) / Math.max(1, ds.length)
  for (const c of correct) {
    const r = c.text.length / meanLen
    if (r < 0.8 || r > 1.2) p(`key ${c.id} length ratio ${r.toFixed(2)} gives it away (want 0.8–1.2)`)
  }
  return problems
}
