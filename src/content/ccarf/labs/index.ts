import type { LabMeta } from '../../types'

export const LABS: LabMeta[] = [
  {
    id: 'support-agent-escalation',
    title: 'A multi-tool support agent with enforced escalation',
    summary:
      'Write a stop_reason-driven loop by hand, measure how tool descriptions change selection, return structured errors, then move the tools into an Agent SDK MCP server where PreToolUse hooks enforce verification and a refund limit that redirects to a structured human handoff.',
    skills: ['f1.1', 'f1.4', 'f1.5', 'f2.1', 'f2.2', 'f5.2'],
    minutes: 70,
  },
  {
    id: 'claude-code-team-config',
    title: 'Configure Claude Code for a team repository',
    summary:
      'Set up CLAUDE.md with imports, path-scoped rules, a forked skill (and what allowed-tools really does), shared and personal MCP servers with env-var expansion, a log of which instructions load, and plan mode vs direct execution on three task sizes.',
    skills: ['f3.1', 'f3.2', 'f3.3', 'f3.4', 'f2.4'],
    minutes: 60,
  },
  {
    id: 'extraction-pipeline',
    title: 'A structured extraction pipeline with retries, batches and review routing',
    summary:
      'Extract warranty claims with a strict tool schema, compare tool_choice settings, retry only fixable validation errors, add few-shot examples, run a 100-document Message Batch with custom_id failure handling and SLA arithmetic, and route by calibrated field confidence.',
    skills: ['f4.3', 'f4.4', 'f4.5', 'f4.2', 'f5.5'],
    minutes: 70,
  },
  {
    id: 'research-coordinator',
    title: 'A research coordinator with subagents, provenance and partial failure',
    summary:
      'Build an Agent SDK coordinator with three scoped subagents, verify explicit context passing, compare parallel and sequential spawning, keep claim-source mappings with dates, and follow a simulated timeout through structured errors to coverage annotations and a report that keeps conflicting figures.',
    skills: ['f1.2', 'f1.3', 'f5.3', 'f5.6', 'f2.3'],
    minutes: 60,
  },
  {
    id: 'claude-code-ci-review',
    title: 'Claude Code as a CI reviewer with structured findings',
    summary:
      'Run claude -p with --json-schema for inline PR comments, take review criteria from CLAUDE.md, split per-file and integration passes, re-review without duplicates, measure the false-positive rate against seeded issues, and compare self-review with an independent instance.',
    skills: ['f3.6', 'f4.1', 'f4.6', 'f1.6'],
    minutes: 65,
  },
  {
    id: 'context-and-sessions',
    title: 'Keep context useful in long conversations and long explorations',
    summary:
      'Measure what progressive summarisation loses against a case-facts block, trim verbose tool results with a PostToolUse hook or in the tool, then explore a real repository with a scratchpad, subagents, /compact, named sessions, --resume, --fork-session and a fresh start from a summary.',
    skills: ['f5.1', 'f5.4', 'f1.7', 'f2.5'],
    minutes: 60,
  },
]
