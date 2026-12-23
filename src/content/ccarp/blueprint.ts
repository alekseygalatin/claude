import type { Domain, DomainId, Skill, SkillId } from '../types'

/**
 * CCAR-P blueprint per Exam Guide v1.1 (effective 7 Dec 2026), as reported consistently by
 * several third-party sources. Item counts, timing, scoring and the multiple-choice-only format are
 * confirmed on the official Partner Academy certification FAQ. Skill numbering here is contiguous and our own; the official
 * guide may number them differently.
 */
export const EXAM = {
  code: 'CCAR-P',
  name: 'Claude Certified Architect – Professional',
  guideVersion: 'v1.1 (effective 7 Dec 2026)',
  totalItems: 70,
  scoredItems: 60,
  unscoredItems: 10,
  minutes: 120,
  passScaled: 720,
  scaleMin: 100,
  scaleMax: 1000,
} as const

const d = (
  id: DomainId,
  num: number,
  name: string,
  short: string,
  weight: number,
  summary: string,
  skills: [string, string][],
): Domain => ({
  id,
  num,
  name,
  short,
  weight,
  summary,
  skills: skills.map(([skillName, skillSummary], i) => ({
    id: `${id}.${i + 1}` as SkillId,
    domain: id,
    name: skillName,
    summary: skillSummary,
  })),
})

export const DOMAINS: Domain[] = [
  d('d1', 1, 'Solution Design and Architecture', 'Design & Architecture', 18,
    'Turning business problems into Claude architectures: what Claude does vs. people, which pattern (single call, workflow, agent, multi-agent), and where it runs.',
    [
      ['Task Delegation Between Claude and Humans', 'Decide which steps Claude owns, which people own, and where hand-offs and escalations happen, based on risk, reversibility and judgment required.'],
      ['End-to-End Architecture Evaluation', 'Assess a full architecture (inputs, retrieval, model calls, tools, outputs, feedback loops) for fitness, gaps and failure points.'],
      ['Architectural Pattern Selection', 'Choose the simplest pattern that meets the need: single call, prompt chain, routing, parallelization, evaluator-optimizer, or an autonomous agent.'],
      ['Orchestrator and Subagent Decomposition', 'Decide when multi-agent orchestration pays off, how to split work, isolate context, and pass compact structured results back.'],
      ['Value-Based Architectural Decisions', 'Tie design choices to measurable business value (cost, time saved, quality, risk) and avoid over-engineering.'],
      ['Deployment Surface and Agent Runtime Selection', 'Pick where Claude runs (Claude API, Amazon Bedrock, Google Vertex AI, Microsoft Foundry) and which runtime (Messages API loop, Agent SDK, Managed Agents, Claude Code) under residency, procurement and feature constraints.'],
    ]),
  d('d2', 2, 'Claude Models, Prompting, and Context Engineering', 'Models, Prompting & Context', 13,
    'Choosing model tiers, writing and debugging system prompts, picking prompting techniques, and engineering what goes into the context window and cache.',
    [
      ['Model Tier Selection', 'Match Haiku / Sonnet / Opus-class models to task difficulty, latency and cost; route or cascade across tiers.'],
      ['System Prompt Diagnosis and Revision', 'Find why a system prompt produces wrong behavior (conflicts, vagueness, missing context, buried instructions) and fix it.'],
      ['Prompting Technique Selection', 'Choose few-shot examples, XML structure, role, chain-of-thought / extended thinking, prefill, structured outputs, or prompt chaining for the failure at hand.'],
      ['Context Composition and Token Economics', 'Decide what goes into context, in what order, and at what token cost; avoid context bloat and lost-in-the-middle effects.'],
      ['Cache Breakpoints and Reusable Packaging', 'Place prompt-cache breakpoints on stable prefixes, pick TTLs, and package reusable instructions as Skills.'],
      ['Reasoning Effort and Context Lifecycle', 'Tune reasoning effort / thinking budgets and manage long-running context with context editing, the memory tool, and compaction.'],
    ]),
  d('d3', 3, 'Integration', 'Integration', 21,
    'Connecting Claude to tools, data and other systems securely, observably and reliably at production scale.',
    [
      ['Least-Privilege Tool Configuration', 'Expose only the tools and scopes a role needs; split read vs. write; avoid tool bloat.'],
      ['Authentication and Authorization Posture', 'Ensure the agent acts with the right identity (user-delegated vs. service), scoped tokens, secrets handling, and per-tenant authorization.'],
      ['Relieving the Binding Performance Constraint', 'Identify whether latency, throughput, rate limits, accuracy or cost is the real bottleneck and fix that one first.'],
      ['Instrumentation and Monitoring Gaps', 'Add tracing, token/cost metrics, tool-call logs and quality signals so production issues can be detected and diagnosed.'],
      ['Retrieval Architecture Selection', 'Choose between long context, RAG (vector, hybrid, reranking, contextual retrieval), agentic search, or structured queries.'],
      ['Connection Mechanism Selection', 'Choose MCP servers, direct API tools, CLI tools, or agent-to-agent protocols for each integration.'],
      ['Progressive Discovery vs. Monolithic Context Loading', 'Load tool definitions, docs and Skills on demand (tool search, Skills metadata) rather than stuffing everything up front.'],
      ['Production Reliability Controls', 'Handle rate limits and overload with backoff and jitter, make side-effecting tools idempotent, add timeouts, circuit breakers and fallback routing.'],
    ]),
  d('d4', 4, 'Evaluation, Testing, and Optimization', 'Evaluation & Optimization', 17,
    'Proving a Claude system works and keeps working: eval design, experiments, diagnosis from traces, cost/latency tuning, judges and migrations.',
    [
      ['Evaluation Coverage Gaps', 'Spot what an eval suite does not test: edge cases, adversarial inputs, tool failures, multi-turn, distribution shift.'],
      ['Deriving Evaluations from Business Processes', 'Turn business rules, SOPs and success criteria into concrete, gradeable test cases and metrics.'],
      ['Experimental Design for Configuration Comparison', 'Compare prompts, models or settings fairly: same dataset, enough samples, repeated runs for run-to-run variance, significance.'],
      ['Root-Cause Isolation from Logs and Traces', 'Use traces to separate retrieval failures, prompt failures, tool errors and model limitations before changing anything.'],
      ['Cost and Latency Optimization', 'Use caching, batching, model routing, output limits, streaming and parallelism to hit cost and latency targets without losing quality.'],
      ['LLM-as-Judge Design and Bias', 'Design rubric-based judges and control position, verbosity and self-preference bias and judge drift; calibrate against humans.'],
      ['Model Version Migration', 'Migrate to new model versions safely: regression evals, prompt adjustments, shadow/canary rollout, pinned versions and rollback.'],
    ]),
  d('d5', 5, 'Governance, Safety, and Risk Management', 'Governance & Safety', 16,
    'Placing guardrails and human checkpoints, ranking risks, meeting compliance obligations with architecture, and defending against bias and prompt injection.',
    [
      ['Guardrail Placement', 'Put input, output and action guardrails where they actually prevent harm; prefer enforced (code/permission) controls over prompt-only rules.'],
      ['Risk Assessment and Ranking', 'Rank risks by likelihood x impact x reversibility and address the highest-severity, most-likely risk first.'],
      ['Human-in-the-Loop Checkpoints', 'Place approvals where actions are irreversible or high-impact, without approval fatigue on low-risk steps.'],
      ['Architectural Controls for Compliance Obligations', 'Meet obligations with controls: data residency, retention / zero data retention, PII redaction, audit logging, tenant isolation, access control.'],
      ['Bias Source Identification and Mitigation', 'Trace measured bias to its source (data, retrieval, prompt, examples, evaluation) and mitigate there.'],
      ['Prompt Injection Surface and Controls', 'Map injection entry points (retrieved docs, tool results, MCP responses, third-party Skills, email/web) and limit blast radius.'],
    ]),
  d('d6', 6, 'Stakeholder Communication and Lifecycle Management', 'Stakeholders & Lifecycle', 7,
    'Recording decisions, refusing commitments a probabilistic system cannot keep, and handing systems over to operations completely.',
    [
      ['Architecture Decision Records', 'Write ADRs that capture context, options, decision, consequences and revisit triggers.'],
      ['Unsupportable Commitments in Requirements and SLAs', 'Recognise and reframe promises a probabilistic system cannot guarantee (e.g. "100% accurate", fixed latency regardless of load).'],
      ['Operational Handoff Completeness', 'Ensure handoff includes runbooks, eval suites, monitoring/alerts, ownership, prompt/version control and escalation paths.'],
    ]),
  d('d7', 7, 'Developer Productivity and Operational Enablement', 'Developer Productivity', 8,
    'Rolling out Claude Code and the Agent SDK to teams safely: packaging, configuration, permissions and accountability for generated code.',
    [
      ['Packaging and Distributing Claude Code Workflows', 'Share workflows via plugins, marketplaces, Skills, slash commands, subagents, hooks, and managed settings.'],
      ['Agent SDK and Claude Code Configuration', 'Configure settings hierarchy, permission modes and rules, CLAUDE.md, hooks, MCP servers and headless/CI usage.'],
      ['Accountability for AI-Generated Code', 'Keep humans accountable: review gates, tests/CI, attribution, provenance, and ownership of AI-authored changes.'],
    ]),
]

export const ALL_SKILLS: Skill[] = DOMAINS.flatMap((dm) => dm.skills)

export const domainById = (id: DomainId): Domain => {
  const found = DOMAINS.find((dm) => dm.id === id)
  if (!found) throw new Error(`Unknown domain ${id}`)
  return found
}

export const skillById = (id: SkillId): Skill | undefined => ALL_SKILLS.find((s) => s.id === id)

export const OFFICIAL_RESOURCES = [
  { title: 'Claude Developer Platform docs', url: 'https://platform.claude.com/docs/en/home' },
  { title: 'Claude Code docs', url: 'https://code.claude.com/docs/en/overview' },
  { title: 'Model Context Protocol', url: 'https://modelcontextprotocol.io/' },
  { title: 'Anthropic Academy (free courses)', url: 'https://anthropic.skilljar.com/' },
  { title: 'Building effective agents (Anthropic engineering)', url: 'https://www.anthropic.com/research/building-effective-agents' },
  { title: 'Effective context engineering for AI agents', url: 'https://www.anthropic.com/research/effective-context-engineering-for-ai-agents' },
  { title: 'Claude Partner Network / certification portal', url: 'https://anthropic-partners.skilljar.com/' },
  { title: 'Official certification FAQ (format, scoring, fees)', url: 'https://anthropic-partners.skilljar.com/page/faq-certifications' },
  { title: 'Official certification policies (retakes, validity)', url: 'https://anthropic-partners.skilljar.com/page/policies-certifications' },
]
