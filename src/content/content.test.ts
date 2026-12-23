import { describe, expect, it } from 'vitest'
import { EXAM_LIST } from './exams'
import { flashcardById, questionById } from './index'
import { isTrapId } from './traps'
import type { DomainId, ExamConfig, ExamKey, Question } from './types'

interface Targets {
  domains: number
  skills: number
  /** Minimum questions per domain. */
  questions: Partial<Record<DomainId, number>>
  /** Minimum questions per skill, per domain. */
  perSkill: Partial<Record<DomainId, number>>
  cardsPerSkill: number
  multiShare: number
  labs: number
  lessonChars: number
}

const TARGETS: Record<ExamKey, Targets> = {
  // ≈240 total, weighted by the blueprint.
  p: {
    domains: 7,
    skills: 39,
    questions: { d1: 43, d2: 31, d3: 51, d4: 41, d5: 38, d6: 17, d7: 19 },
    perSkill: { d1: 5, d2: 5, d3: 5, d4: 5, d5: 5, d6: 5, d7: 5 },
    cardsPerSkill: 3,
    multiShare: 0.15,
    labs: 10,
    lessonChars: 1500,
  },
  // ≈216 total: 27/18/20/20/15 weights, and enough per scenario for repeated full mocks.
  f: {
    domains: 5,
    skills: 30,
    questions: { f1: 56, f2: 40, f3: 42, f4: 42, f5: 36 },
    perSkill: { f1: 8, f2: 8, f3: 7, f4: 7, f5: 6 },
    cardsPerSkill: 5,
    multiShare: 0.2,
    labs: 6,
    lessonChars: 3500,
  },
}

/** CCAR-F: every scenario needs enough items for two full mocks (15 per scenario each) without repeats. */
const MIN_PER_SCENARIO = 30

/**
 * Distinctive details of the 12 official CCAR-F sample questions. Our items must not reuse their
 * situations, so none of these may appear in a CCAR-F stem.
 */
const OFFICIAL_SAMPLE_PHRASES = [
  'creative industries',
  'stock tracking',
  'CLAUDE_HEADLESS',
  '--batch',
  'verify_fact',
  'Button.test.tsx',
  'technical debt report',
  'lookup_entity',
  'damage replacement',
  'skips get_customer',
  'check my order',
  'into microservices',
]

/** Hosts allowed in CCAR-F `refs` (canonical official docs only). */
const REF_HOSTS = ['platform.claude.com', 'code.claude.com', 'modelcontextprotocol.io', 'www.anthropic.com', 'github.com']

const COUNT_WORDS = ['ONE', 'TWO', 'THREE', 'FOUR']

describe('all exams', () => {
  it('question and flashcard ids are globally unique', () => {
    const qids = EXAM_LIST.flatMap((e) => e.questions.map((q) => q.id))
    expect(new Set(qids).size).toBe(qids.length)
    expect(questionById.size).toBe(qids.length)
    const fids = EXAM_LIST.flatMap((e) => e.flashcards.map((f) => f.id))
    expect(new Set(fids).size).toBe(fids.length)
    expect(flashcardById.size).toBe(fids.length)
  })
})

describe.each(EXAM_LIST.map((e) => [e.key, e] as const))('exam %s', (key, exam) => {
  const t = TARGETS[key]

  it(`${key} blueprint has the right shape and weights summing to 100`, () => {
    expect(exam.domains).toHaveLength(t.domains)
    expect(exam.skills).toHaveLength(t.skills)
    expect(exam.domains.reduce((a, d) => a + d.weight, 0)).toBe(100)
    for (const d of exam.domains) expect(d.id.startsWith(key === 'f' ? 'f' : 'd'), d.id).toBe(true)
  })

  it(`${key} labs have metadata, text and a checklist`, () => {
    expect(exam.labs.length).toBeGreaterThanOrEqual(t.labs)
    for (const lab of exam.labs) {
      const text = exam.labText[lab.id]
      expect(text, lab.id).toBeTruthy()
      expect(text, lab.id).toMatch(/^## Checklist$/m)
      expect(text.match(/^- \[ \] /gm)?.length ?? 0, lab.id).toBeGreaterThanOrEqual(4)
      for (const s of lab.skills) expect(exam.skills.some((k) => k.id === s), `${lab.id} ${s}`).toBe(true)
    }
  })

  if (key === 'f') {
    it('f has six scenarios, each with enough items and valid domains', () => {
      expect(exam.scenarios).toHaveLength(6)
      const problems: string[] = []
      for (const sc of exam.scenarios) {
        const n = exam.questions.filter((q) => q.scenario === sc.id).length
        if (n < MIN_PER_SCENARIO) problems.push(`${sc.id} has ${n} items (min ${MIN_PER_SCENARIO})`)
        for (const d of sc.domains) if (!exam.domains.some((x) => x.id === d)) problems.push(`${sc.id} lists unknown domain ${d}`)
      }
      expect(problems).toEqual([])
    })
    it('f strategy page is written', () => {
      expect(exam.strategy.length).toBeGreaterThan(4000)
    })
  }

  describe.each(exam.domains.map((d) => [d.id, d] as const))('content %s', (id, domain) => {
    const qs = exam.questions.filter((q) => q.domain === id)
    const singles = qs.filter((q) => q.type === 'single')
    const cards = exam.flashcards.filter((f) => f.domain === id)

    it(`${id} meets the question target`, () => {
      expect(qs.length).toBeGreaterThanOrEqual(t.questions[id] ?? 0)
    })

    it.each(domain.skills.map((s) => [s.id] as const))(`${id} skill %s has questions, a lesson and flashcards`, (sid) => {
      expect(qs.filter((q) => q.skill === sid).length, `questions for ${sid}`).toBeGreaterThanOrEqual(t.perSkill[id] ?? 0)
      const lesson = exam.lessons[sid]
      expect(lesson, `lesson ${sid}.md`).toBeTruthy()
      expect(lesson!.length, `lesson ${sid} length`).toBeGreaterThan(t.lessonChars)
      if (key === 'f') {
        for (const h of ['## Key concepts', '## Decision rules', '## Exam traps', '## Worked scenario', '## How it shows up in the scenarios', '## Check yourself', '## Official references'])
          expect(lesson, `lesson ${sid} section ${h}`).toContain(h)
      }
      expect(cards.filter((f) => f.skill === sid).length, `flashcards for ${sid}`).toBeGreaterThanOrEqual(t.cardsPerSkill)
    })

    it(`${id} questions are well-formed`, () => {
      const problems: string[] = []
      for (const q of qs) {
        const p = (msg: string) => problems.push(`${q.id}: ${msg}`)
        if (!q.id.startsWith(`${id}-`)) p('id must start with domain prefix')
        if (!domain.skills.some((s) => s.id === q.skill)) p(`skill ${q.skill} not in ${id}`)
        const correct = q.options.filter((o) => o.correct).length
        if (q.type === 'single') {
          if (q.selectCount !== 1) p('single must have selectCount 1')
          if (q.options.length !== 4) p('single must have 4 options')
        } else {
          if (q.selectCount < 2) p('multi needs selectCount >= 2')
          if (q.options.length !== 5) p('multi must have 5 options')
          if (!new RegExp(`\\(Choose ${COUNT_WORDS[q.selectCount - 1]}\\.\\)`).test(q.stem))
            p(`multi stem must contain "(Choose ${COUNT_WORDS[q.selectCount - 1]}.)"`)
        }
        if (correct !== q.selectCount) p(`has ${correct} correct options, expected ${q.selectCount}`)
        q.options.forEach((o, i) => {
          if (o.id !== String.fromCharCode(65 + i)) p(`option ${i} id should be ${String.fromCharCode(65 + i)}`)
          if (o.text.trim().length < 8) p(`option ${o.id} text too short`)
          if (o.why.trim().length < 20) p(`option ${o.id} missing a real explanation`)
          if (/\b(all|none) of the above\b/i.test(o.text)) p('no "all/none of the above" (options are shuffled)')
          if (/\b(option|answer|choice) [A-E]\b|\([A-E]\)/.test(o.why + o.text)) p(`option ${o.id} references a letter`)
        })
        if (/\b(option|answer|choice) [A-E]\b/.test(q.stem)) p('stem references an option letter')
        if (q.stem.length < 150) p('stem too short to be a scenario')
        if (q.takeaway.trim().length < 15) p('missing takeaway')
        for (const r of q.refs ?? []) if (!r.startsWith('https://')) p(`ref not https: ${r}`)
        if (key === 'f') checkCcarf(exam, q, p)
      }
      expect(problems).toEqual([])
    })

    if (key === 'f') {
      it(`${id} covers every objective of every task statement`, () => {
        const missing: string[] = []
        for (const s of domain.skills) {
          const covered = new Set(qs.filter((q) => q.skill === s.id).flatMap((q) => q.objectives ?? []))
          s.objectives?.forEach((o, i) => {
            if (!covered.has(i)) missing.push(`${s.id}[${i}] ${o}`)
          })
        }
        expect(missing).toEqual([])
      })

      it(`${id} mixes difficulty levels`, () => {
        if (qs.length === 0) return
        for (const d of [1, 2, 3] as const) {
          const share = qs.filter((q) => q.difficulty === d).length / qs.length
          expect(share, `difficulty ${d} share`).toBeGreaterThanOrEqual(0.15)
        }
      })
    }

    it(`${id} distractors carry a trap tag and keys do not`, () => {
      const problems: string[] = []
      for (const q of qs)
        for (const o of q.options) {
          if (o.correct && o.trap) problems.push(`${q.id} ${o.id}: correct option must not have a trap`)
          if (!o.correct && !isTrapId(o.trap)) problems.push(`${q.id} ${o.id}: distractor needs a valid trap (got ${o.trap})`)
        }
      expect(problems).toEqual([])
    })

    it(`${id} has a mix of multi-select items`, () => {
      if (qs.length === 0) return
      const multi = qs.length - singles.length
      expect(multi / qs.length).toBeGreaterThanOrEqual(t.multiShare)
    })

    it(`${id} option length does not give away the answer`, () => {
      const problems: string[] = []
      const byLen = (q: Question) => [...q.options].sort((a, b) => b.text.length - a.text.length)
      // Per item: every correct option is within 0.8–1.2x the mean distractor length.
      for (const q of qs) {
        const ds = q.options.filter((o) => !o.correct)
        const mean = ds.reduce((a, o) => a + o.text.length, 0) / ds.length
        for (const c of q.options.filter((o) => o.correct)) {
          const r = c.text.length / mean
          if (r < 0.8 || r > 1.2) problems.push(`${q.id}: correct ${c.id} length ratio ${r.toFixed(2)} (want 0.8–1.2)`)
        }
      }
      // Per domain: the rank of the key by length is not predictable.
      if (singles.length) {
        const rank = singles.map((q) => byLen(q).findIndex((o) => o.correct))
        const share = (f: (r: number) => boolean) => rank.filter(f).length / rank.length
        if (share((r) => r === 0) > 0.35) problems.push(`singles: key is longest in ${(share((r) => r === 0) * 100).toFixed(0)}% (max 35%)`)
        if (share((r) => r <= 1) > 0.65) problems.push(`singles: key is top-2 longest in ${(share((r) => r <= 1) * 100).toFixed(0)}% (max 65%)`)
        if (share((r) => r === 3) > 0.35) problems.push(`singles: key is shortest in ${(share((r) => r === 3) * 100).toFixed(0)}% (max 35%)`)
        const pos = singles.map((q) => q.options.findIndex((o) => o.correct))
        for (let i = 0; i < 4; i++)
          if (pos.filter((p) => p === i).length / pos.length > 0.4) problems.push(`singles: ${'ABCD'[i]} is the key in >40% of items`)
      }
      const multis = qs.filter((q) => q.type === 'multi')
      if (multis.length) {
        const topK = multis.filter((q) => byLen(q).slice(0, q.selectCount).every((o) => o.correct)).length
        if (topK / multis.length > 0.3) problems.push(`multi: keys are the k longest in ${topK}/${multis.length} (max 30%)`)
        const keys = multis.map((q) => q.options.filter((o) => o.correct).map((o) => o.id).join(''))
        const most = Math.max(...Object.values(keys.reduce<Record<string, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {})))
        if (most / multis.length > 0.4) problems.push(`multi: one key pattern is used in >40% of items`)
      }
      expect(problems).toEqual([])
    })

    it(`${id} flashcards are well-formed`, () => {
      for (const f of cards) {
        expect(f.id.startsWith(`${id}-f`), f.id).toBe(true)
        const skill = domain.skills.find((s) => s.id === f.skill)
        expect(skill, f.id).toBeTruthy()
        expect(f.front.length, f.id).toBeGreaterThan(10)
        expect(f.back.length, f.id).toBeGreaterThan(10)
        for (const o of f.objectives ?? []) expect(o >= 0 && o < (skill?.objectives?.length ?? 0), `${f.id} objective ${o}`).toBe(true)
      }
    })
  })
})

/** Extra rules for CCAR-F items: scenario framing, objective tags, official refs, originality. */
function checkCcarf(exam: ExamConfig, q: Question, p: (msg: string) => void) {
  const sc = exam.scenarios.find((s) => s.id === q.scenario)
  if (!sc) p(`missing or unknown scenario ${q.scenario}`)
  else if (!sc.domains.includes(q.domain)) p(`domain ${q.domain} is not a primary domain of ${sc.id} (${sc.domains.join(', ')})`)
  const skill = exam.skills.find((s) => s.id === q.skill)
  const n = skill?.objectives?.length ?? 0
  if (!q.objectives?.length) p('must tag at least one objective')
  for (const o of q.objectives ?? []) if (!Number.isInteger(o) || o < 0 || o >= n) p(`objective ${o} out of range for ${q.skill} (0–${n - 1})`)
  for (const r of q.refs ?? []) {
    const host = r.replace(/^https:\/\//, '').split('/')[0]
    if (!REF_HOSTS.includes(host)) p(`ref host ${host} is not an official docs host`)
  }
  for (const phrase of OFFICIAL_SAMPLE_PHRASES)
    if (q.stem.toLowerCase().includes(phrase.toLowerCase())) p(`stem reuses an official sample question detail ("${phrase}")`)
}
