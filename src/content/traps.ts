/**
 * Trap taxonomy: the recurring wrong-answer patterns in both exams. Every distractor in the bank is
 * tagged with the one trap it primarily embodies (`Option.trap`), so the app can show a learner which
 * patterns they fall for, not just which questions they missed.
 */
export const TRAP_IDS = [
  'prompt-only',
  'after-the-fact',
  'misplaced-human',
  'bigger-model',
  'over-engineering',
  'wrong-root-cause',
  'self-assessment',
  'hidden-failure',
  'over-privilege',
  'wrong-scope',
  'latency-mismatch',
  'blind-retry',
  'context-overload',
  'fabrication',
  'unmeasured',
  'overpromise',
  'ignores-constraint',
  'wrong-fact',
] as const

export type TrapId = (typeof TRAP_IDS)[number]

export interface Trap {
  id: TrapId
  name: string
  /** What the wrong answer does. */
  summary: string
  /** How to spot it among the options. */
  tell: string
  /** What usually beats it. */
  antidote: string
}

export const TRAPS: Trap[] = [
  {
    id: 'prompt-only',
    name: 'Prompt-only enforcement',
    summary: 'Relies on instructions, examples or wording to guarantee something that must always happen.',
    tell: '"Add to the system prompt that it must…", "remind the model…", "emphasise in CLAUDE.md…" when the stem says the rule is mandatory, financial, safety-critical or failing some of the time.',
    antidote: 'Enforce in code or configuration: hooks, prerequisite gates, removed tools, permissions, schema validation. Prompts are right only when occasional misses are acceptable.',
  },
  {
    id: 'after-the-fact',
    name: 'Detect instead of prevent',
    summary: 'Adds logging, alerts, dashboards or audits when the problem needs to be prevented.',
    tell: '"Log every…", "alert the team when…", "review weekly…" in a question that asks to reduce or stop a harm.',
    antidote: 'A preventive control at the point of action. Monitoring complements it but does not replace it.',
  },
  {
    id: 'misplaced-human',
    name: 'Human gate in the wrong place',
    summary: 'Uses human confirmation as the main control, adds approvals to low-risk steps, leaves irreversible ones unguarded, or pushes the system\'s work onto the user.',
    tell: '"Ask the user to confirm…" when the user may be the attacker; approvals on every step; full automation of an irreversible, high-impact action; asking the customer to rephrase, split tickets or paste what the system could fetch.',
    antidote: 'Humans approve irreversible or high-impact actions with full context; low-risk, reversible steps run automatically.',
  },
  {
    id: 'bigger-model',
    name: 'Bigger model or bigger context',
    summary: 'Treats a larger model, longer context window or more tokens as the fix when capability is not the bottleneck.',
    tell: '"Switch to a more capable model", "use the 1M-token context", "raise max_tokens" for a problem caused by prompts, retrieval, tools or attention dilution.',
    antidote: 'Find the actual bottleneck first (prompt, retrieval, decomposition, tooling); upgrade the model only when evidence shows capability is the limit.',
  },
  {
    id: 'over-engineering',
    name: 'Over-engineering the first step',
    summary: 'Builds heavy infrastructure (a classifier, routing layer, new service, multi-agent system) before trying the proportionate fix.',
    tell: '"Train a separate model…", "build a routing layer…", "split into five agents…" when the stem asks for the first or most effective step and a simpler lever exists.',
    antidote: 'The simplest change that addresses the root cause: better tool descriptions, explicit criteria, few-shot examples, a single agent or fixed workflow.',
  },
  {
    id: 'wrong-root-cause',
    name: 'Fixing the wrong component',
    summary: 'Changes something that is working, or acts before diagnosing where the failure actually is.',
    tell: 'Options that adjust a downstream component the stem shows behaving correctly, or that change things without looking at the logs or traces.',
    antidote: 'Read the evidence in the stem and fix the component it implicates; when the evidence is missing, diagnose first.',
  },
  {
    id: 'self-assessment',
    name: 'Trusting self-assessment',
    summary: 'Uses the model\'s self-reported confidence, customer sentiment, or the generator reviewing its own work as the decision signal.',
    tell: '"Route when confidence is below 7/10", "escalate on negative sentiment", "ask the same session to double-check its code".',
    antidote: 'Explicit criteria, calibrated signals checked against labelled data, and an independent reviewer instance.',
  },
  {
    id: 'hidden-failure',
    name: 'Hiding or overreacting to failure',
    summary: 'Returns generic errors, reports failures as empty successes, suppresses a warning signal (e.g. lowering an eval bar) instead of fixing it, or aborts the whole workflow over one recoverable failure.',
    tell: '"Return \'operation failed\'", "return an empty result", "throw to the top-level handler and stop".',
    antidote: 'Structured errors (category, retryable, what was tried, partial results) so the caller can recover; keep going with partial results and annotate the gaps.',
  },
  {
    id: 'over-privilege',
    name: 'Too much access',
    summary: 'Gives an agent more tools, permissions or credential scope than its role needs.',
    tell: '"Give every agent all tools", "use the admin token", "allow all Bash commands" to make something work or save round trips.',
    antidote: 'Least privilege: role-specific tools, narrow cross-role tools for frequent needs, scoped credentials.',
  },
  {
    id: 'wrong-scope',
    name: 'Right mechanism, wrong place',
    summary: 'Puts configuration or logic at the wrong scope or layer: user scope for team needs, the wrong file, the wrong component.',
    tell: '~/.claude/ for something the whole team needs, a directory CLAUDE.md for files spread across the repo, always-loaded instructions for an occasional workflow; an output filter where access or input should be restricted.',
    antidote: 'Match the scope to who needs it and when: project scope for shared config, path-scoped rules for conventions by file type, skills for on-demand workflows.',
  },
  {
    id: 'latency-mismatch',
    name: 'Ignoring the latency or throughput need',
    summary: 'Picks an API mode or pattern that does not fit how fast, how often or how much work must happen.',
    tell: 'Batch processing for a blocking check, synchronous calls for a huge overnight job, sequential calls where parallel ones are independent.',
    antidote: 'Synchronous for blocking work, batches for latency-tolerant bulk work, parallelism for independent subtasks.',
  },
  {
    id: 'blind-retry',
    name: 'Retrying what cannot succeed',
    summary: 'Retries when the information is absent or the error is permanent, or retries without backoff, limits or idempotency.',
    tell: '"Retry up to N times" for a missing field or a policy violation; immediate retries on overload; retrying side-effecting calls without idempotency.',
    antidote: 'Retry only transient or format errors, with the specific error fed back, backoff and idempotency; route permanent failures elsewhere.',
  },
  {
    id: 'context-overload',
    name: 'Stuffing or losing context',
    summary: 'Puts everything into context, lets verbose tool output pile up, or relies on lossy summaries and buried facts.',
    tell: '"Include the full history and all documents", "summarise older turns" for exact amounts and dates, critical findings placed mid-input.',
    antidote: 'Curate context: trim tool output, keep exact facts in a persistent block, delegate verbose exploration, put key findings first.',
  },
  {
    id: 'fabrication',
    name: 'Forcing an answer the data does not support',
    summary: 'Designs prompts or schemas that push the model to invent, pick, or flatten information instead of reporting what is there.',
    tell: 'Required fields for data that may be absent, "choose the most likely value" between conflicting sources, merging findings without their sources.',
    antidote: 'Nullable fields, "unclear" or "other" values, conflicts kept with attribution, claim-source mappings preserved end to end.',
  },
  {
    id: 'unmeasured',
    name: 'Deciding without evidence',
    summary: 'Acts on anecdotes, a few runs, aggregate metrics or untested assumptions instead of measurement.',
    tell: '"It looked better on five examples", "97% overall, so automate", "the new model is newer, so switch".',
    antidote: 'Evals sized to the decision, repeated runs, accuracy broken down by segment, and a comparison against the current baseline.',
  },
  {
    id: 'overpromise',
    name: 'Promising what a probabilistic system cannot',
    summary: 'Accepts or writes commitments like 100% accuracy, zero hallucinations or fixed latency regardless of load.',
    tell: 'Absolute guarantees in an SLA, requirement or stakeholder answer.',
    antidote: 'Measurable targets with confidence levels, fallbacks and human review for the residual risk.',
  },
  {
    id: 'ignores-constraint',
    name: 'Missing the binding constraint',
    summary: 'A sound option in general that breaks the specific constraint the stem states (residency, budget, deadline, compliance, team skills).',
    tell: 'The option you would pick if you skipped the constraint sentence in the stem.',
    antidote: 'Underline the constraint first, then eliminate every option that violates it, however good it is otherwise.',
  },
  {
    id: 'wrong-fact',
    name: 'Misremembered product fact',
    summary: 'Relies on a flag, file, field or behaviour that does not exist or works differently.',
    tell: 'Plausible-sounding names such as an environment variable, a CLI flag or a config file you cannot place in the docs.',
    antidote: 'Know the documented mechanisms (CLI flags, config locations, API parameters, hook names) precisely.',
  },
]

export const trapById = (id: string | undefined): Trap | undefined => TRAPS.find((t) => t.id === id)
export const isTrapId = (id: unknown): id is TrapId => typeof id === 'string' && (TRAP_IDS as readonly string[]).includes(id)
