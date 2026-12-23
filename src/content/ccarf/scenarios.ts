import type { Scenario } from '../types'

/**
 * The six CCAR-F exam scenarios. Titles and primary domains follow the official guide v1.0; the
 * briefs are our own paraphrases. Four scenarios are drawn at random for each real exam.
 */
export const SCENARIOS_F: Scenario[] = [
  {
    id: 's1',
    num: 1,
    title: 'Customer Support Resolution Agent',
    brief:
      'An Agent SDK support agent resolves ambiguous customer requests (returns, billing disputes, account problems). It reaches backend systems through custom MCP tools such as get_customer, lookup_order, process_refund and escalate_to_human. The goal is a high first-contact resolution rate (80%+) while still escalating the cases a human should own.',
    domains: ['f1', 'f2', 'f5'],
  },
  {
    id: 's2',
    num: 2,
    title: 'Code Generation with Claude Code',
    brief:
      'A development team uses Claude Code day to day for generating code, refactoring, debugging and writing documentation. You shape how it fits their workflow: CLAUDE.md configuration, custom slash commands and skills, and deciding when to plan first and when to just make the change.',
    domains: ['f3', 'f5'],
  },
  {
    id: 's3',
    num: 3,
    title: 'Multi-Agent Research System',
    brief:
      'An Agent SDK coordinator delegates research to specialised subagents: web search, document analysis, synthesis and report writing. The system must produce thorough reports where every claim stays traceable to its source.',
    domains: ['f1', 'f2', 'f5'],
  },
  {
    id: 's4',
    num: 4,
    title: 'Developer Productivity with Claude',
    brief:
      'An Agent SDK assistant helps engineers find their way around unfamiliar and legacy codebases, generate boilerplate and automate repetitive chores. It works with the built-in tools (Read, Write, Edit, Bash, Grep, Glob) plus MCP servers.',
    domains: ['f2', 'f3', 'f1'],
  },
  {
    id: 's5',
    num: 5,
    title: 'Claude Code for Continuous Integration',
    brief:
      'Claude Code runs inside a CI/CD pipeline to review pull requests, generate tests and post feedback. The feedback must be actionable and the false-positive rate low enough that developers keep trusting it.',
    domains: ['f3', 'f4'],
  },
  {
    id: 's6',
    num: 6,
    title: 'Structured Data Extraction',
    brief:
      'Claude extracts structured records from unstructured documents, the output is validated against JSON schemas, and the results feed downstream systems. Accuracy must stay high and edge cases must be handled without fabricating data.',
    domains: ['f4', 'f5'],
  },
]

export const scenarioByIdF = (id: string): Scenario | undefined => SCENARIOS_F.find((s) => s.id === id)
