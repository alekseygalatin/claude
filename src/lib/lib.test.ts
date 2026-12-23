import { describe, expect, it, beforeEach } from 'vitest'
import { EXAMS } from '../content/exams'
import type { DomainId, ExamConfig, OptionId, Question, ScenarioId } from '../content/types'
import { allocate, buildExam, buildScenarioExam, remainingMs } from './exam'
import { createExam, mockPool, seenQuestionIds, startExam } from './examActions'
import { recordAnswer, readiness } from './progress'
import { mulberry32, shuffle } from './random'
import { domainBreakdown, isCorrect, scaledScore } from './scoring'
import { dueKeys, newCard, review, INTERVAL_DAYS, MAX_BOX } from './srs'
import { emptyState, exportState, importState, loadState, saveState, STORAGE_KEY, normalize } from './storage'
import { getState, resetStore, setState } from './store'

const DOMAINS = EXAMS.p.domains
const opts = (total = 70, now = 0, minutes = 120, seen?: Set<string>) => ({ domains: DOMAINS, total, minutes, now, seen })

const DAY = 86_400_000

function q(id: string, domain: DomainId, correct: OptionId[], type: 'single' | 'multi' = 'single'): Question {
  const ids: OptionId[] = type === 'single' ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E']
  return {
    id,
    domain,
    skill: `${domain}.1`,
    type,
    selectCount: correct.length,
    stem: 'stem',
    options: ids.map((o) => ({ id: o, text: `opt ${o}`, correct: correct.includes(o), why: 'because' })),
    takeaway: 't',
    difficulty: 1,
  }
}

/** A pool with `n` questions per domain. */
const pool = (n: number) => DOMAINS.flatMap((d) => Array.from({ length: n }, (_, i) => q(`${d.id}-${i}`, d.id, ['A'])))

describe('scoring', () => {
  it('grades single answers', () => {
    const item = q('x', 'd1', ['B'])
    expect(isCorrect(item, ['B'])).toBe(true)
    expect(isCorrect(item, ['A'])).toBe(false)
    expect(isCorrect(item, [])).toBe(false)
  })
  it('grades multi-response all-or-nothing', () => {
    const item = q('x', 'd1', ['A', 'C'], 'multi')
    expect(isCorrect(item, ['C', 'A'])).toBe(true)
    expect(isCorrect(item, ['A'])).toBe(false)
    expect(isCorrect(item, ['A', 'C', 'D'])).toBe(false)
    expect(isCorrect(item, ['A', 'D'])).toBe(false)
  })
  it('maps raw to the 100–1000 scale with the cut at 720', () => {
    expect(scaledScore(0, 70)).toBe(100)
    expect(scaledScore(70, 70)).toBe(1000)
    expect(scaledScore(72, 100)).toBe(720)
    expect(scaledScore(71, 100)).toBeLessThan(720)
    expect(scaledScore(73, 100)).toBeGreaterThan(720)
    expect(scaledScore(0, 0)).toBe(100)
  })
  it('breaks down by domain', () => {
    const rows = domainBreakdown(
      [
        { domain: 'd1', correct: true },
        { domain: 'd1', correct: false },
        { domain: 'd3', correct: true },
      ],
      ['d1', 'd2', 'd3'],
    )
    expect(rows).toEqual([
      { domain: 'd1', correct: 1, total: 2, pct: 0.5 },
      { domain: 'd2', correct: 0, total: 0, pct: 0 },
      { domain: 'd3', correct: 1, total: 1, pct: 1 },
    ])
  })
})

describe('exam', () => {
  it('allocates 70 items by blueprint weight', () => {
    const counts = allocate(70, DOMAINS.map((d) => ({ id: d.id, weight: d.weight })))
    expect(counts).toEqual({ d1: 13, d2: 9, d3: 15, d4: 12, d5: 11, d6: 5, d7: 5 })
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(70)
  })
  it('builds a full, duplicate-free, weighted exam', () => {
    const exam = buildExam(pool(20), 42, opts())
    expect(exam.items).toHaveLength(70)
    expect(new Set(exam.items.map((i) => i.qid)).size).toBe(70)
    const perDomain = (d: string) => exam.items.filter((i) => i.qid.startsWith(`${d}-`)).length
    expect(perDomain('d3')).toBe(15)
    expect(perDomain('d6')).toBe(5)
    expect(exam.durationMs).toBe(120 * 60_000)
  })
  it('is deterministic for a seed and varies across seeds', () => {
    const a = buildExam(pool(20), 7, opts())
    const b = buildExam(pool(20), 7, opts())
    const c = buildExam(pool(20), 8, opts())
    expect(a.items).toEqual(b.items)
    expect(a.items).not.toEqual(c.items)
  })
  it('tops up from other domains when a domain pool is short', () => {
    const small = pool(20).filter((x) => !(x.domain === 'd3' && Number(x.id.split('-')[1]) >= 4))
    const exam = buildExam(small, 1, opts())
    expect(exam.items).toHaveLength(70)
    expect(new Set(exam.items.map((i) => i.qid)).size).toBe(70)
  })
  it('shuffles option order but keeps every option', () => {
    const exam = buildExam(pool(20), 3, opts())
    for (const item of exam.items) expect([...item.order].sort()).toEqual(['A', 'B', 'C', 'D'])
  })
  it('prefers questions the learner has not seen yet', () => {
    const all = pool(20)
    const seen = new Set(all.filter((x) => x.domain === 'd6' && Number(x.id.split('-')[1]) < 15).map((x) => x.id))
    const exam = buildExam(all, 5, opts(70, 0, 120, seen))
    const d6 = exam.items.filter((i) => i.qid.startsWith('d6-'))
    expect(d6).toHaveLength(5)
    expect(d6.every((i) => !seen.has(i.qid))).toBe(true)
  })
  it('mock exams use single-answer items only and track seen ids', () => {
    const mixed = [...pool(20), q('d1-900', 'd1', ['A', 'B'], 'multi')]
    expect(mockPool(mixed).some((x) => x.type === 'multi')).toBe(false)
    let s = emptyState()
    s = { ...s, attempts: { 'd1-001': { seen: 1, correct: 1, lastCorrect: true, lastAt: 0 } } }
    expect(seenQuestionIds(s).has('d1-001')).toBe(true)
    const config: ExamConfig = { ...EXAMS.p, questions: mixed }
    const started = startExam(s, config, 0, 0)
    expect(started.currentExam!.items).toHaveLength(70)
    expect(started.currentExam!.items.some((i) => i.qid === 'd1-900')).toBe(false)
  })
  it('computes remaining time and floors at zero', () => {
    const exam = buildExam(pool(20), 3, opts(70, 1000))
    expect(remainingMs(exam, 1000 + 60_000)).toBe(119 * 60_000)
    expect(remainingMs(exam, 1000 + 10 * 3_600_000)).toBe(0)
  })
})

describe('random', () => {
  it('shuffle is a permutation', () => {
    const out = shuffle([1, 2, 3, 4, 5], mulberry32(9))
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5])
  })
})

describe('srs', () => {
  it('new cards are due now', () => {
    expect(newCard(100).due).toBe(100)
  })
  it('promotes on correct and resets on wrong', () => {
    let c = newCard(0)
    c = review(c, true, 0)
    expect(c.box).toBe(2)
    expect(c.due).toBe(INTERVAL_DAYS[1] * DAY)
    c = review(c, false, 0)
    expect(c.box).toBe(1)
    expect(c.lapses).toBe(1)
    expect(c.due).toBe(INTERVAL_DAYS[0] * DAY)
  })
  it('caps at the top box', () => {
    let c = newCard(0)
    for (let i = 0; i < 10; i++) c = review(c, true, 0)
    expect(c.box).toBe(MAX_BOX)
  })
  it('lists due keys, lowest box first', () => {
    const cards = {
      a: { box: 3, due: 0, lapses: 0, reviews: 1 },
      b: { box: 1, due: 0, lapses: 0, reviews: 1 },
      c: { box: 1, due: 10 * DAY, lapses: 0, reviews: 1 },
    }
    expect(dueKeys(cards, DAY)).toEqual(['b', 'a'])
  })
})

describe('storage', () => {
  beforeEach(() => localStorage.clear())
  it('returns an empty state when nothing is stored or data is corrupt', () => {
    expect(loadState()).toEqual(emptyState())
    localStorage.setItem(STORAGE_KEY, '{not json')
    expect(loadState()).toEqual(emptyState())
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 99 }))
    expect(loadState()).toEqual(emptyState())
  })
  it('round-trips through save/load and export/import', () => {
    const s = { ...emptyState(), settings: { examDate: '2027-01-15' } }
    expect(saveState(s)).toBe(true)
    expect(loadState()).toEqual(s)
    expect(importState(exportState(s))).toEqual(s)
    expect(importState(exportState(s, 'f'), 'f')).toEqual(s)
  })
  it('keeps exports for one exam out of the other, and treats untagged exports as CCAR-P', () => {
    const s = { ...emptyState(), settings: { examDate: '2027-01-15' } }
    expect(importState(exportState(s, 'f'), 'p')).toBeNull()
    expect(importState(exportState(s, 'p'), 'f')).toBeNull()
    const legacy = JSON.stringify(s)
    expect(importState(legacy, 'p')).toEqual(s)
    expect(importState(legacy, 'f')).toBeNull()
  })
  it('rejects invalid imports and drops malformed fields', () => {
    expect(importState('nope')).toBeNull()
    expect(importState(JSON.stringify({ version: 2 }))).toBeNull()
    expect(normalize({ version: 1, attempts: 'bad', exams: {} })).toEqual(emptyState())
  })
})

describe('progress', () => {
  const item = q('d1-0', 'd1', ['A'])
  it('records attempts and queues misses for review', () => {
    const s = recordAnswer(emptyState(), item, ['B'], true, 0)
    expect(s.attempts['d1-0']).toMatchObject({ seen: 1, correct: 0, lastCorrect: false })
    expect(s.srs['q:d1-0']).toMatchObject({ box: 1, due: 0 })
  })
  it('queues correct-but-unsure answers, not confident correct ones', () => {
    expect(recordAnswer(emptyState(), item, ['A'], false, 0).srs['q:d1-0']).toBeDefined()
    expect(recordAnswer(emptyState(), item, ['A'], true, 0).srs['q:d1-0']).toBeUndefined()
  })
  it('promotes a queued item on a confident correct answer', () => {
    let s = recordAnswer(emptyState(), item, ['B'], true, 0)
    s = recordAnswer(s, item, ['A'], true, 0)
    expect(s.srs['q:d1-0'].box).toBe(2)
    expect(s.attempts['d1-0']).toMatchObject({ seen: 2, correct: 1, lastCorrect: true })
  })
  it('readiness grows with weighted accuracy and coverage', () => {
    const p = pool(4)
    expect(readiness(p, {}, DOMAINS)).toBe(0)
    let s = emptyState()
    for (const x of p) s = recordAnswer(s, x, ['A'], true, 0)
    expect(readiness(p, s.attempts, DOMAINS)).toBeCloseTo(1)
  })
})

describe('scenario exams (CCAR-F)', () => {
  const SC: ScenarioId[] = ['s1', 's2', 's3', 's4', 's5', 's6']
  /** 20 items per scenario, every 4th one multi-response. */
  const fpool = SC.flatMap((sc, si) =>
    Array.from({ length: 20 }, (_, i) => ({ ...q(`f1-${si}${String(i).padStart(2, '0')}`, 'f1', i % 4 === 0 ? ['A', 'C'] : ['A'], i % 4 === 0 ? 'multi' : 'single'), scenario: sc })),
  )
  const sopts = (count = 4, seen?: Set<string>) => ({ scenarios: SC, count, perScenario: 15, minutes: 120, now: 0, seen })

  it('draws whole scenarios: 4 × 15 items, grouped, no duplicates, multi items included', () => {
    const exam = buildScenarioExam(fpool, 11, sopts())
    expect(exam.items).toHaveLength(60)
    expect(new Set(exam.items.map((i) => i.qid)).size).toBe(60)
    expect(exam.scenarios).toHaveLength(4)
    const scOf = (qid: string) => fpool.find((x) => x.id === qid)!.scenario
    exam.scenarios!.forEach((sc, gi) => {
      const group = exam.items.slice(gi * 15, gi * 15 + 15)
      expect(group.every((it) => scOf(it.qid) === sc)).toBe(true)
    })
    expect(exam.items.some((it) => fpool.find((x) => x.id === it.qid)!.type === 'multi')).toBe(true)
  })
  it('is deterministic for a seed and varies the scenarios drawn across seeds', () => {
    expect(buildScenarioExam(fpool, 3, sopts()).items).toEqual(buildScenarioExam(fpool, 3, sopts()).items)
    const draws = new Set(Array.from({ length: 12 }, (_, s) => buildScenarioExam(fpool, s, sopts()).scenarios!.join(',')))
    expect(draws.size).toBeGreaterThan(3)
  })
  it('prefers unseen items within a scenario and adds a scenario when one runs short', () => {
    const seen = new Set(fpool.filter((x) => Number(x.id.slice(-2)) < 5).map((x) => x.id))
    const exam = buildScenarioExam(fpool, 4, sopts(4, seen))
    expect(exam.items.every((it) => !seen.has(it.qid))).toBe(true)
    const short = fpool.filter((x) => x.scenario !== 's1' || Number(x.id.slice(-2)) < 5)
    for (let seed = 0; seed < 10; seed++) expect(buildScenarioExam(short, seed, sopts()).items).toHaveLength(60)
  })
  it('createExam uses scenario mode for CCAR-F and keeps multi items', () => {
    const config: ExamConfig = { ...EXAMS.f, questions: fpool }
    const quick = createExam(config, 2, new Set(), 1, 0)
    expect(quick.items).toHaveLength(15)
    expect(quick.scenarios).toHaveLength(1)
    expect(quick.durationMs).toBe(30 * 60_000)
    const full = createExam(config, 0, new Set(), 1, 0)
    expect(full.items).toHaveLength(60)
    expect(full.durationMs).toBe(120 * 60_000)
  })
})

describe('store', () => {
  beforeEach(() => {
    localStorage.clear()
    resetStore()
  })
  it('keeps each exam\'s progress separate, under its own storage key', () => {
    setState('f', (s) => ({ ...s, lessonsRead: { 'f1.1': 1 } }))
    expect(getState('f').lessonsRead).toEqual({ 'f1.1': 1 })
    expect(getState('p').lessonsRead).toEqual({})
    expect(JSON.parse(localStorage.getItem(EXAMS.f.storageKey)!).lessonsRead).toEqual({ 'f1.1': 1 })
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(EXAMS.p.storageKey).toBe(STORAGE_KEY)
  })
})
