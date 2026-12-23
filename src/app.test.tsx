import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from './App'
import { EXAMS } from './content/index'
import { getState as getExamState, resetStore } from './lib/store'
import { trapById } from './content/traps'
import type { Question } from './content/types'
import { resetClaudeSettings } from './lib/claude'
import * as tasks from './lib/claudeTasks'
import { emptyState } from './lib/storage'

vi.mock('./lib/claudeTasks', () => ({ runGauntlet: vi.fn(), debriefPick: vi.fn() }))

const QUESTIONS = EXAMS.p.questions
const getState = () => getExamState('p')

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AppRoutes />
    </MemoryRouter>,
  )

beforeEach(() => {
  localStorage.clear()
  resetStore()
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
})

describe('app flows', () => {
  it('opens on an exam picker that links to both exams', () => {
    renderAt('/')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Claude Certified Architect study')
    expect(screen.getByRole('link', { name: /CCAR-P/ })).toHaveAttribute('href', '/p')
    expect(screen.getByRole('link', { name: /CCAR-F/ })).toHaveAttribute('href', '/f')
  })

  it('renders the CCAR-P dashboard with all 7 domains', () => {
    renderAt('/p')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Claude Certified Architect')
    expect(screen.getByText(/D3\. Integration/)).toBeInTheDocument()
    expect(screen.getByText(/D7\. Developer Productivity/)).toBeInTheDocument()
  })

  it('runs a practice drill with feedback and records the attempt', async () => {
    const user = userEvent.setup()
    const skill = QUESTIONS[0].skill
    renderAt(`/p/practice?skill=${skill}`)
    const card = await screen.findByRole('article')
    const q = QUESTIONS.find((x) => card.textContent?.includes(x.stem.slice(0, 60)))!
    const options = within(card).getAllByRole(q.type === 'single' ? 'radio' : 'checkbox')
    for (let i = 0; i < q.selectCount; i++) await user.click(options[i])
    await user.click(screen.getByRole('button', { name: 'Check: not sure' }))
    expect(screen.getByText(/Takeaway:/)).toBeInTheDocument()
    expect(getState().attempts[q.id]?.seen).toBe(1)
    // "Not sure" always queues the item for spaced review.
    expect(getState().srs[`q:${q.id}`]).toBeDefined()
  })

  it('takes a quick mock exam: answer, flag, review, submit, see results', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderAt('/p/exam')
    await user.click(screen.getByLabelText(/Quick check/))
    await user.click(screen.getByRole('button', { name: /Start quick check/ }))
    const exam = getState().currentExam!
    expect(exam.items).toHaveLength(15)

    const card = screen.getByRole('article')
    const radios = within(card).queryAllByRole('radio')
    await user.click(radios.length ? radios[0] : within(card).getAllByRole('checkbox')[0])
    expect(Object.keys(getState().currentExam!.answers)).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: /Flag for review/ }))
    expect(getState().currentExam!.flagged).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(getState().currentExam!.current).toBe(1)

    await user.click(screen.getAllByRole('button', { name: /Review & submit/ })[0])
    expect(screen.getByText(/Review before submitting/)).toBeInTheDocument()
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Submit exam' }))
    })
    expect(await screen.findByText(/Estimated scaled score/)).toBeInTheDocument()
    expect(getState().currentExam).toBeUndefined()
    expect(getState().exams).toHaveLength(1)
    expect(getState().exams[0].total).toBe(15)
  })
})

describe('regressions', () => {
  it('renders a lab page without an update loop and persists checklist ticks', async () => {
    const user = userEvent.setup()
    renderAt('/p/labs/mcp-server')
    const boxes = await screen.findAllByRole('checkbox')
    await user.click(boxes[0])
    expect(getState().labs['mcp-server']).toEqual([0])
  })

  it('shows the right lesson state when moving between lessons', async () => {
    const user = userEvent.setup()
    renderAt('/p/study/d3.1')
    await user.click(screen.getByRole('button', { name: 'Mark lesson as read' }))
    expect(screen.getByRole('button', { name: /Marked as read/ })).toBeInTheDocument()
    await user.click(screen.getAllByRole('link', { name: /→/ })[0])
    expect(await screen.findByRole('button', { name: 'Mark lesson as read' })).toBeInTheDocument()
  })
})

describe('two exams', () => {
  it('renders the CCAR-F dashboard with its 5 domains', () => {
    renderAt('/f')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Foundations')
    expect(screen.getByText(/D1\. Agentic Architecture & Orchestration/)).toBeInTheDocument()
    expect(screen.getByText(/D5\. Context Management & Reliability/)).toBeInTheDocument()
    expect(screen.queryByText(/D7\./)).not.toBeInTheDocument()
  })

  it('switches exam from the header and keeps the section', async () => {
    const user = userEvent.setup()
    renderAt('/p/practice')
    await user.click(screen.getByRole('link', { name: 'CCAR-F' }))
    expect(await screen.findByRole('option', { name: /Scenario 1: Customer Support Resolution Agent/ })).toBeInTheDocument()
  })

  it('redirects links from before the exam switcher into CCAR-P', async () => {
    renderAt('/study/d3.1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Least-Privilege Tool Configuration' })).toBeInTheDocument()
  })

  it('keeps progress separate per exam', async () => {
    const user = userEvent.setup()
    renderAt('/f/study/f1.1')
    await user.click(await screen.findByRole('button', { name: 'Mark lesson as read' }))
    expect(getExamState('f').lessonsRead['f1.1']).toBeDefined()
    expect(getExamState('p').lessonsRead).toEqual({})
  })

  it('takes a CCAR-F quick mock: one scenario, 15 items, scenario brief shown, results by scenario', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderAt('/f/exam')
    await user.click(screen.getByLabelText(/Quick check/))
    await user.click(screen.getByRole('button', { name: /Start quick check/ }))
    const exam = getExamState('f').currentExam!
    expect(exam.items).toHaveLength(15)
    expect(exam.scenarios).toHaveLength(1)
    expect(screen.getByRole('region', { name: 'Scenario' })).toHaveTextContent(/Scenario 1 of 1/)
    await user.click(screen.getAllByRole('button', { name: /Review & submit/ })[0])
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Submit exam' }))
    })
    expect(await screen.findByText(/Score by scenario/)).toBeInTheDocument()
    expect(getExamState('f').exams).toHaveLength(1)
    expect(getState().exams).toHaveLength(0)
  })
})

describe('Trap Radar', () => {
  const seedTraps = () =>
    resetStore({
      p: { ...emptyState(), traps: { 'prompt-only': { offered: 6, fell: 3, first: [1, 1, 1, 0, 0, 0], recent: [1, 1, 1, 0, 0, 0] } } },
    })

  beforeEach(() => {
    resetClaudeSettings({})
    vi.mocked(tasks.runGauntlet).mockReset()
    vi.mocked(tasks.debriefPick).mockReset()
  })

  it('is in the nav and explains itself before there is data', () => {
    renderAt('/p/traps')
    expect(screen.getByRole('heading', { level: 1, name: 'Trap Radar' })).toBeInTheDocument()
    expect(screen.getByText(/No data yet/)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Trap Radar' })[0]).toHaveAttribute('href', '/p/traps')
    // Without an API key the Claude features are offered but disabled.
    expect(screen.getByRole('region', { name: 'Claude connection' })).toBeInTheDocument()
  })

  it('tags the distractor you fell for and counts it', async () => {
    const user = userEvent.setup()
    renderAt('/p/practice?trap=prompt-only')
    const card = await screen.findByRole('article')
    const q = QUESTIONS.find((x) => card.textContent?.includes(x.stem.slice(0, 60)))!
    expect(q.options.some((o) => !o.correct && o.trap === 'prompt-only')).toBe(true)
    const bait = q.options.filter((o) => o.trap === 'prompt-only').slice(0, q.selectCount)
    for (const o of bait) await user.click(within(card).getByRole(q.type === 'single' ? 'radio' : 'checkbox', { name: new RegExp(escape(o.text.slice(0, 40))) }))
    if (q.type === 'multi') {
      const rest = q.options.filter((o) => !bait.includes(o)).slice(0, q.selectCount - bait.length)
      for (const o of rest) await user.click(within(card).getByRole('checkbox', { name: new RegExp(escape(o.text.slice(0, 40))) }))
    }
    await user.click(screen.getByRole('button', { name: 'Check: sure' }))
    expect(within(card).getAllByRole('link', { name: `Trap: ${trapById('prompt-only')!.name}` })[0]).toHaveAttribute('href', '/p/traps?focus=prompt-only')
    expect(getState().traps['prompt-only']).toMatchObject({ offered: 1, fell: 1 })
    expect(getState().attempts[q.id].lastPick?.length).toBe(q.selectCount)
  })

  it('ranks calibrated traps and links to a drill', () => {
    seedTraps()
    renderAt('/p/traps')
    const item = screen.getByText(trapById('prompt-only')!.name).closest('li')!
    expect(within(item).getByText(/fell for it 3 of 6 times/)).toBeInTheDocument()
    expect(within(item).getByRole('link', { name: 'Drill this trap' })).toHaveAttribute('href', '/p/practice?trap=prompt-only')
    expect(within(item).getByRole('button', { name: 'Generate a gauntlet' })).toBeDisabled()
  })

  it('shows top traps on the dashboard', () => {
    seedTraps()
    renderAt('/p')
    const panel = screen.getByRole('region', { name: 'Top traps' })
    expect(within(panel).getByRole('link', { name: trapById('prompt-only')!.name })).toHaveAttribute('href', '/p/traps?focus=prompt-only')
  })

  it('runs a gauntlet with the learner key, stores the verified items and drills them', async () => {
    const user = userEvent.setup()
    seedTraps()
    resetClaudeSettings({ apiKey: 'sk-ant-test' })
    const gen = generatedP()
    vi.mocked(tasks.runGauntlet).mockImplementation(async (_exam, target, onStage) => {
      expect(target.trap).toBe('prompt-only')
      onStage('reviewing')
      return { kept: [gen], rejected: [{ stem: 's', reason: 'Reviewer found it ambiguous: two answers work.' }], batch: 'abc12' }
    })
    renderAt('/p/traps')
    await user.click(screen.getByRole('button', { name: 'Generate a gauntlet' }))
    const result = await screen.findByRole('region', { name: 'Gauntlet result' })
    expect(result).toHaveTextContent(/1 new item passed every check; 1 dropped/)
    expect(getState().generated.map((q) => q.id)).toEqual([gen.id])
    await user.click(within(result).getByRole('button', { name: 'Start the gauntlet' }))
    const card = await screen.findByRole('article')
    expect(card).toHaveTextContent(gen.stem.slice(0, 50))
    expect(within(card).getByText('AI-generated')).toBeInTheDocument()
    // Generated items never enter mock exams.
    expect(QUESTIONS.some((q) => q.id === gen.id)).toBe(false)
  })

  it('asks Claude why a wrong pick looked right', async () => {
    const user = userEvent.setup()
    resetClaudeSettings({ apiKey: 'sk-ant-test' })
    vi.mocked(tasks.debriefPick).mockResolvedValue({
      diagnosis: 'You trusted the instruction to hold every time.',
      misconception: 'A firm instruction is as good as a control.',
      trap: 'prompt-only',
      tip: 'Ask what happens on the one time in a hundred it is ignored.',
    })
    const q = QUESTIONS.find((x) => x.type === 'single' && x.options.some((o) => o.trap === 'prompt-only'))!
    renderAt(`/p/practice?skill=${q.skill}`)
    const card = await screen.findByRole('article')
    const shown = QUESTIONS.find((x) => card.textContent?.includes(x.stem.slice(0, 60)))!
    const wrong = shown.options.filter((o) => !o.correct).slice(0, shown.selectCount)
    for (const o of wrong) await user.click(within(card).getByRole(shown.type === 'single' ? 'radio' : 'checkbox', { name: new RegExp(escape(o.text.slice(0, 40))) }))
    await user.click(screen.getByRole('button', { name: 'Check: sure' }))
    await user.click(within(card).getByRole('button', { name: /Why did I pick that/ }))
    await user.type(within(card).getByRole('textbox'), 'It sounded safest.')
    await user.click(within(card).getByRole('button', { name: 'Diagnose my pick' }))
    expect(await within(card).findByText(/A firm instruction is as good as a control/)).toBeInTheDocument()
    expect(vi.mocked(tasks.debriefPick).mock.calls[0][3]).toBe('It sounded safest.')
  })
})

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function generatedP(): Question {
  const pad = (s: string) => s.padEnd(80, ' detail').slice(0, 80)
  return {
    id: 'gp-abc12-1',
    domain: 'd1',
    skill: 'd1.1',
    type: 'single',
    selectCount: 1,
    stem: 'A logistics company runs an agent that can cancel shipments. Twice this month it cancelled a shipment the customer only asked about. Cancellations cannot be undone. What should the architect change first?',
    options: [
      { id: 'A', text: pad('Require a human approval step in code before any cancellation runs'), correct: true, why: 'Irreversible actions need an enforced gate.' },
      { id: 'B', text: pad('Tell the agent in its system prompt to cancel only on explicit request'), correct: false, why: 'A prompt rule can still be ignored.', trap: 'prompt-only' },
      { id: 'C', text: pad('Alert the operations channel whenever a cancellation is executed'), correct: false, why: 'Alerting happens after the damage.', trap: 'after-the-fact' },
      { id: 'D', text: pad('Move the agent to a larger model with better intent detection'), correct: false, why: 'A bigger model still has no enforced gate.', trap: 'bigger-model' },
    ],
    takeaway: 'Gate irreversible actions in code, not in the prompt.',
    difficulty: 2,
    generated: { at: 1, batch: 'abc12', trap: 'prompt-only' },
  }
}
