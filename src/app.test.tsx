import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from './App'
import { EXAMS } from './content/index'
import { getState as getExamState, resetStore } from './lib/store'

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
