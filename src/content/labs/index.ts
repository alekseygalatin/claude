import type { SkillId } from '../types'

export interface LabMeta {
  id: string
  title: string
  summary: string
  skills: SkillId[]
  minutes: number
}

export const LABS: LabMeta[] = [
  {
    id: 'prompt-caching',
    title: 'Prompt caching for a long system prompt',
    summary:
      'Cache a long, stable system prompt, read cache write/read fields from usage, break the cache with a volatile prefix, and compute savings and break-even.',
    skills: ['d2.5', 'd2.4', 'd4.5'],
    minutes: 30,
  },
  {
    id: 'structured-extraction',
    title: 'Schema-enforced extraction with a validation-retry loop',
    summary:
      'Extract invoices with structured outputs, enforce business rules in code, feed validation errors back with bounded retries, and escalate inconsistent documents.',
    skills: ['d2.3', 'd5.1', 'd3.8'],
    minutes: 40,
  },
  {
    id: 'mcp-server',
    title: 'Build an MCP server and apply least privilege',
    summary:
      'Write an MCP server with read and write tools, connect it to Claude Code at project scope, then restrict it with permission rules and a read-only deployment.',
    skills: ['d3.6', 'd3.1', 'd7.2'],
    minutes: 45,
  },
  {
    id: 'claude-code-guardrails',
    title: 'Claude Code guardrails: rules, hooks and permission modes',
    summary:
      'Configure allow/ask/deny rules, a blocking PreToolUse hook for destructive commands, and compare behaviour across permission modes.',
    skills: ['d7.2', 'd5.1', 'd3.1'],
    minutes: 40,
  },
  {
    id: 'plugin-packaging',
    title: 'Package a workflow as a plugin and install it from a marketplace',
    summary:
      'Bundle a slash-command skill, a model-invoked skill and a hook into a plugin, publish it in a local marketplace, install it by name, and plan team and managed rollout.',
    skills: ['d7.1'],
    minutes: 45,
  },
  {
    id: 'agent-sdk-orchestrator',
    title: 'Orchestrator and subagents with the Claude Agent SDK',
    summary:
      'Build an orchestrator that delegates to two read-only subagents, observe context isolation via parent_tool_use_id, and compare main-loop tokens and cost with a single agent.',
    skills: ['d1.4', 'd7.2', 'd2.4'],
    minutes: 50,
  },
  {
    id: 'eval-harness',
    title: 'Eval harness: code grading, LLM judge, position bias and variance',
    summary:
      'Derive test cases from a refund policy, grade decisions in code over repeated runs, judge explanations pairwise with order swaps, and calibrate the judge against human labels.',
    skills: ['d4.2', 'd4.3', 'd4.6'],
    minutes: 60,
  },
  {
    id: 'batch-processing',
    title: 'Message Batches vs. synchronous calls',
    summary:
      'Run the same classification workload synchronously and as a Message Batch, then compare cost, latency, failure handling and fit for different workloads.',
    skills: ['d4.5', 'd3.3'],
    minutes: 40,
  },
  {
    id: 'prompt-injection-redteam',
    title: 'Red-team a RAG assistant for prompt injection',
    summary:
      'Plant an indirect injection in retrieved documents, measure attack rates over repeated runs, and add data framing, an approval gate and least-privilege redesign.',
    skills: ['d5.6', 'd5.3', 'd3.1'],
    minutes: 50,
  },
  {
    id: 'model-migration',
    title: 'Model version migration with evidence and an ADR',
    summary:
      'Run one eval on a pinned current model and a candidate with repeated runs, compare accuracy with confidence intervals, latency and cost, and record the decision as an ADR.',
    skills: ['d4.7', 'd4.3', 'd6.1'],
    minutes: 50,
  },
]
