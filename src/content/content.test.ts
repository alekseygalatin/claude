import { describe, expect, it } from 'vitest'
import { ALL_SKILLS, DOMAINS } from './blueprint'
import { FLASHCARDS, LAB_TEXT, LABS, LESSONS, QUESTIONS } from './index'
import type { DomainId } from './types'

/** Minimum question counts per domain (≈240 total, weighted by the blueprint). */
const QUESTION_TARGETS: Record<DomainId, number> = { d1: 43, d2: 31, d3: 51, d4: 41, d5: 38, d6: 17, d7: 19 }
const MIN_PER_SKILL = 5
const MIN_CARDS_PER_SKILL = 3
const COUNT_WORDS = ['ONE', 'TWO', 'THREE', 'FOUR']

describe('blueprint', () => {
  it('has 7 domains, 39 skills and weights summing to 100', () => {
    expect(DOMAINS).toHaveLength(7)
    expect(ALL_SKILLS).toHaveLength(39)
    expect(DOMAINS.reduce((a, d) => a + d.weight, 0)).toBe(100)
  })
  it('question and flashcard ids are globally unique', () => {
    const qids = QUESTIONS.map((q) => q.id)
    expect(new Set(qids).size).toBe(qids.length)
    const fids = FLASHCARDS.map((f) => f.id)
    expect(new Set(fids).size).toBe(fids.length)
  })
})

describe.each(DOMAINS.map((d) => [d.id, d] as const))('content %s', (id, domain) => {
  const qs = QUESTIONS.filter((q) => q.domain === id)
  const singles = qs.filter((q) => q.type === 'single')

  it(`${id} meets the question target`, () => {
    expect(qs.length).toBeGreaterThanOrEqual(QUESTION_TARGETS[id])
  })

  it.each(domain.skills.map((s) => [s.id] as const))(`${id} skill %s has questions, a lesson and flashcards`, (sid) => {
    expect(qs.filter((q) => q.skill === sid).length, `questions for ${sid}`).toBeGreaterThanOrEqual(MIN_PER_SKILL)
    expect(LESSONS[sid], `lesson ${sid}.md`).toBeTruthy()
    expect(LESSONS[sid]!.length, `lesson ${sid} length`).toBeGreaterThan(1500)
    expect(FLASHCARDS.filter((f) => f.skill === sid).length, `flashcards for ${sid}`).toBeGreaterThanOrEqual(
      MIN_CARDS_PER_SKILL,
    )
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
    }
    expect(problems).toEqual([])
  })

  it(`${id} has a mix of multi-select items`, () => {
    if (qs.length === 0) return
    const multi = qs.length - singles.length
    expect(multi / qs.length).toBeGreaterThanOrEqual(0.15)
  })

  it(`${id} option length does not give away the answer`, () => {
    const problems: string[] = []
    const byLen = (q: (typeof qs)[number]) => [...q.options].sort((a, b) => b.text.length - a.text.length)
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
      if (topK / multis.length > 0.3) problems.push(`multi: keys are the ${'k'} longest in ${topK}/${multis.length} (max 30%)`)
      const keys = multis.map((q) => q.options.filter((o) => o.correct).map((o) => o.id).join(''))
      const most = Math.max(...Object.values(keys.reduce<Record<string, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {})))
      if (most / multis.length > 0.4) problems.push(`multi: one key pattern is used in >40% of items`)
    }
    expect(problems).toEqual([])
  })

  it(`${id} flashcards are well-formed`, () => {
    for (const f of FLASHCARDS.filter((c) => c.domain === id)) {
      expect(f.id.startsWith(`${id}-f`), f.id).toBe(true)
      expect(domain.skills.some((s) => s.id === f.skill), f.id).toBe(true)
      expect(f.front.length, f.id).toBeGreaterThan(10)
      expect(f.back.length, f.id).toBeGreaterThan(10)
    }
  })
})

describe('labs', () => {
  it('every lab has metadata, text and a checklist', () => {
    expect(LABS.length).toBeGreaterThanOrEqual(10)
    for (const lab of LABS) {
      const text = LAB_TEXT[lab.id]
      expect(text, lab.id).toBeTruthy()
      expect(text, lab.id).toMatch(/^## Checklist$/m)
      expect(text.match(/^- \[ \] /gm)?.length ?? 0, lab.id).toBeGreaterThanOrEqual(4)
      for (const s of lab.skills) expect(ALL_SKILLS.some((k) => k.id === s), `${lab.id} ${s}`).toBe(true)
    }
  })
})
