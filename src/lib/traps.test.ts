import { beforeEach, describe, expect, it } from 'vitest'
import { EXAMS } from '../content/exams'
import { questionById } from '../content/index'
import { TRAP_IDS } from '../content/traps'
import type { Question } from '../content/types'
import { addGenerated, generatorPrompt, generatorSystem, MAX_GENERATED, pickTarget, type RawItem, screen, section, toQuestion, verifierPrompt } from './gauntlet'
import { isUsableGenerated, syncGenerated } from './generated'
import { recordAnswer } from './progress'
import { shareRows } from './shareCard'
import { emptyState, exportState, normalize } from './storage'
import { MIN_EXPOSURES, MIN_FOR_TREND, recordTraps, trapRows, trapsFallenFor, type TrapStats, WINDOW, worstTraps } from './trapStats'
import { validateItem } from './validate'

const F = EXAMS.f
const P = EXAMS.p

/** A minimal item whose distractors carry the given traps (A is the key). */
function item(traps: [string, string, string], id = 'x-1'): Question {
  return {
    id,
    domain: 'd1',
    skill: 'd1.1',
    type: 'single',
    selectCount: 1,
    stem: 'stem',
    options: [
      { id: 'A', text: 'key', correct: true, why: 'w' },
      { id: 'B', text: 'b', correct: false, why: 'w', trap: traps[0] as Question['options'][0]['trap'] },
      { id: 'C', text: 'c', correct: false, why: 'w', trap: traps[1] as Question['options'][0]['trap'] },
      { id: 'D', text: 'd', correct: false, why: 'w', trap: traps[2] as Question['options'][0]['trap'] },
    ],
    takeaway: 't',
    difficulty: 1,
  }
}

const sameLen = (s: string) => s.padEnd(90, ' detail').slice(0, 90)

/** A well-formed CCAR-F generator output for scenario s1 / a D1 skill. */
function rawF(overrides: Partial<RawItem> = {}): RawItem {
  const skill = F.skills.find((s) => s.domain === 'f1')!
  return {
    skill: skill.id,
    scenario: 's1',
    objectives: [0],
    stem: 'A support agent for a regional retailer issues refunds through a process_refund tool. Last week it refunded two orders above the $500 policy limit after a customer insisted. What should the team change first?',
    options: [
      { text: sameLen('Block refunds above the limit in a PreToolUse hook that denies the call'), correct: true, why: 'A hook enforces the limit in code, every time.', trap: null },
      { text: sameLen('Add a bold system-prompt rule that refunds above $500 are never allowed'), correct: false, why: 'A prompt rule is followed most of the time, not always.', trap: 'prompt-only' },
      { text: sameLen('Log every refund and review the log at the end of each business day'), correct: false, why: 'Logging finds the problem after the money is gone.', trap: 'after-the-fact' },
      { text: sameLen('Switch the agent to a larger model that follows policy more reliably'), correct: false, why: 'Capability is not the gap; enforcement is.', trap: 'bigger-model' },
    ],
    takeaway: 'Enforce hard business limits in code, not in prompt instructions.',
    difficulty: 2,
    ...overrides,
  }
}

describe('trap stats', () => {
  it('counts each trap once per question and records falls only for picked distractors', () => {
    const q = item(['prompt-only', 'prompt-only', 'bigger-model'])
    let s: TrapStats = {}
    s = recordTraps(s, q, ['B'])
    expect(s['prompt-only']).toMatchObject({ offered: 1, fell: 1, first: [1], recent: [1] })
    expect(s['bigger-model']).toMatchObject({ offered: 1, fell: 0 })
    s = recordTraps(s, q, ['A'])
    expect(s['prompt-only']).toMatchObject({ offered: 2, fell: 1, first: [1, 0] })
    expect(trapsFallenFor(q, ['C'])).toEqual(['prompt-only'])
    expect(recordTraps(s, q, [])).toBe(s) // unanswered: no exposure
  })

  it('keeps a frozen first window and a rolling recent window', () => {
    const q = item(['prompt-only', 'bigger-model', 'over-privilege'])
    let s: TrapStats = {}
    for (let i = 0; i < WINDOW + 10; i++) s = recordTraps(s, q, [i < WINDOW ? 'B' : 'A'])
    const st = s['prompt-only']!
    expect(st.first).toHaveLength(WINDOW)
    expect(st.first.every((x) => x === 1)).toBe(true)
    expect(st.recent).toHaveLength(WINDOW)
    expect(st.recent.slice(-10).every((x) => x === 0)).toBe(true)
    const row = trapRows(s).find((r) => r.trap === 'prompt-only')!
    expect(row.before).toBe(1)
    expect(row.now).toBe(0) // only exposures after the first window count as "now"
  })

  it('shows a rate only once calibrated, and a trend only with enough history', () => {
    const q = item(['prompt-only', 'bigger-model', 'over-privilege'])
    let s: TrapStats = {}
    for (let i = 0; i < MIN_EXPOSURES - 1; i++) s = recordTraps(s, q, ['B'])
    expect(worstTraps(s)).toEqual([])
    s = recordTraps(s, q, ['B'])
    expect(worstTraps(s)[0]).toMatchObject({ trap: 'prompt-only', rate: 1, calibrated: true })
    expect(trapRows(s).find((r) => r.trap === 'prompt-only')!.before).toBeUndefined()
    for (let i = MIN_EXPOSURES; i < MIN_FOR_TREND; i++) s = recordTraps(s, q, ['A'])
    expect(trapRows(s).find((r) => r.trap === 'prompt-only')!.before).toBeDefined()
  })

  it('recordAnswer stores the pick and the trap exposure', () => {
    const q = item(['prompt-only', 'bigger-model', 'over-privilege'])
    const s = recordAnswer(emptyState(), q, ['C'], true, 1)
    expect(s.attempts[q.id].lastPick).toEqual(['C'])
    expect(s.traps['bigger-model']).toMatchObject({ offered: 1, fell: 1 })
  })

  it('old saved progress without traps or generated items still loads', () => {
    const { traps: _t, generated: _g, ...old } = emptyState()
    const s = normalize(JSON.parse(JSON.stringify(old)))
    expect(s.traps).toEqual({})
    expect(s.generated).toEqual([])
  })

  it('share card prefers measured improvements, biggest first', () => {
    const rows = trapRows({})
    rows[0] = { ...rows[0], offered: 30, fell: 10, rate: 0.33, calibrated: true, before: 0.6, now: 0.2 }
    rows[1] = { ...rows[1], offered: 30, fell: 10, rate: 0.33, calibrated: true, before: 0.5, now: 0.4 }
    rows[2] = { ...rows[2], offered: 6, fell: 5, rate: 0.83, calibrated: true }
    expect(shareRows(rows).map((r) => r.trap)).toEqual([rows[0].trap, rows[1].trap])
  })
})

describe('bank trap tags (CCAR-P)', () => {
  it('every CCAR-P distractor carries a valid trap and every trap id is used', () => {
    const used = new Set(P.questions.flatMap((q) => q.options.filter((o) => !o.correct).map((o) => o.trap)))
    expect(used.has(undefined)).toBe(false)
    for (const t of used) expect(TRAP_IDS).toContain(t)
  })
})

describe('item validation', () => {
  it('accepts a well-formed generated CCAR-F item', () => {
    const q = toQuestion(rawF(), F, 'abc12', 1, 'prompt-only', 5)
    expect(validateItem(q, F)).toEqual([])
    expect(q).toMatchObject({ id: 'gf-abc12-1', domain: 'f1', type: 'single', selectCount: 1, scenario: 's1', generated: { at: 5, batch: 'abc12', trap: 'prompt-only' } })
    expect(q.options[0].trap).toBeUndefined()
  })

  it('rejects untagged distractors, length cues and scenario/domain mismatches', () => {
    const base = rawF()
    const untagged = rawF({ options: base.options.map((o, i) => (i === 2 ? { ...o, trap: null } : o)) })
    expect(validateItem(toQuestion(untagged, F, 'abc12', 1, 'prompt-only', 0), F).join()).toMatch(/distractor C needs a valid trap/)
    const cue = rawF({ options: base.options.map((o, i) => (i === 0 ? { ...o, text: `${o.text} because it is enforced in code on every single call, always` } : o)) })
    expect(validateItem(toQuestion(cue, F, 'abc12', 1, 'prompt-only', 0), F).join()).toMatch(/length ratio/)
    const wrongScenario = rawF({ scenario: 's6' }) // s6 is D4/D5 only
    expect(validateItem(toQuestion(wrongScenario, F, 'abc12', 1, 'prompt-only', 0), F).join()).toMatch(/not a primary domain/)
  })
})

describe('gauntlet', () => {
  it('extracts guide sections into the generator prompt', () => {
    expect(section('# A\n## B\nb1\n### C\nc\n## D\nd', '## B')).toBe('## B\nb1\n### C\nc')
    const sys = generatorSystem(F)
    expect(sys).toContain('Facts checked against current docs')
    expect(sys).toContain('<scenarios>')
    expect(sys).toContain('Customer Support')
    expect(generatorSystem(P)).not.toContain('<scenarios>')
  })

  it('aims at the skills where the learner fell for the trap', () => {
    const withTrap = P.questions.filter((q) => q.options.some((o) => !o.correct && o.trap === 'prompt-only'))
    const victim = withTrap[withTrap.length - 1]
    const pick = victim.options.find((o) => o.trap === 'prompt-only')!.id
    const target = pickTarget(P, 'prompt-only', { [victim.id]: { seen: 1, correct: 0, lastCorrect: false, lastAt: 0, lastPick: [pick] } })
    expect(target.skills[0].id).toBe(victim.skill)
    expect(target.examples.length).toBeGreaterThan(0)
    expect(target.examples.every((q) => q.options.some((o) => o.trap === 'prompt-only'))).toBe(true)
    const prompt = generatorPrompt(target)
    expect(prompt).toContain(victim.skill)
    expect(prompt).toMatch(/counter-example/)
  })

  it('keeps only items that pass checks and that the blind reviewer answers the same way', () => {
    const good = toQuestion(rawF(), F, 'abc12', 1, 'prompt-only', 0)
    const disputed = toQuestion(rawF(), F, 'abc12', 2, 'prompt-only', 0)
    const ambiguous = toQuestion(rawF(), F, 'abc12', 3, 'prompt-only', 0)
    const broken = toQuestion(rawF({ stem: 'Too short.' }), F, 'abc12', 4, 'prompt-only', 0)
    const unjudged = toQuestion(rawF(), F, 'abc12', 5, 'prompt-only', 0)
    const v = (index: number, answer: string[], ambiguous = false) => ({ index, answer, ambiguous, factual_error: false, note: 'n' })
    const r = screen([good, disputed, ambiguous, broken, unjudged], [v(0, ['a']), v(1, ['B']), v(2, ['A'], true), v(3, ['A'])], F)
    expect(r.kept.map((q) => q.id)).toEqual([good.id])
    expect(r.rejected.map((x) => x.reason)).toEqual([
      expect.stringMatching(/answered B, key is A/),
      expect.stringMatching(/ambiguous/),
      expect.stringMatching(/Failed checks/),
      expect.stringMatching(/did not return a verdict/),
    ])
  })

  it('shows the reviewer items without keys, explanations or trap tags', () => {
    const text = verifierPrompt([toQuestion(rawF(), F, 'abc12', 1, 'prompt-only', 0)])
    expect(text).toContain('A. Block refunds')
    expect(text).not.toMatch(/prompt-only|correct|hook enforces/)
  })

  it('caps stored generated items, dropping the oldest', () => {
    const many = Array.from({ length: MAX_GENERATED + 3 }, (_, i) => ({ id: `q${i}` }) as Question)
    const out = addGenerated([], many)
    expect(out).toHaveLength(MAX_GENERATED)
    expect(out[0].id).toBe('q3')
  })
})

describe('generated items', () => {
  beforeEach(() => syncGenerated('f', []))

  it('registers usable items in the global lookup and removes deleted ones', () => {
    const q = toQuestion(rawF(), F, 'abc12', 1, 'prompt-only', 0)
    syncGenerated('f', [q])
    expect(questionById.get(q.id)).toBe(q)
    syncGenerated('f', [])
    expect(questionById.has(q.id)).toBe(false)
  })

  it('ignores invalid, mislabelled or bank-shadowing items from untrusted storage', () => {
    const q = toQuestion(rawF(), F, 'abc12', 1, 'prompt-only', 0)
    const bank = F.questions[0] ?? P.questions[0]
    const cases: Question[] = [
      { ...q, id: 'gp-abc12-1' }, // wrong exam prefix
      { ...q, id: bank.id }, // a bank id
      { ...q, options: q.options.map((o) => ({ ...o, correct: true })) },
      { ...q, generated: undefined },
    ]
    for (const c of cases) expect(isUsableGenerated('f', c)).toBe(false)
    syncGenerated('f', cases)
    expect(questionById.get(bank.id)).toBe(bank)
  })

  it('progress exports carry generated items but never the API key', () => {
    localStorage.setItem('claude-cert-study:claude', JSON.stringify({ apiKey: 'sk-ant-secret' }))
    const q = toQuestion(rawF(), F, 'abc12', 1, 'prompt-only', 0)
    const text = exportState({ ...emptyState(), generated: [q] }, 'f')
    expect(text).toContain('gf-abc12-1')
    expect(text).not.toContain('sk-ant')
  })
})

