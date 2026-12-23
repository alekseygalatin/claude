import type { Domain, DomainId, Skill, SkillId } from '../types'

/**
 * CCAR-F blueprint from the official Exam Guide v1.0 (effective July 2026). Domain names, weights and
 * task statements are the guide's. Each skill is one task statement. `objectives` are our short
 * paraphrases of that task statement's "Knowledge of" and "Skills in" bullets; questions and
 * flashcards tag the objectives they test, and the content tests require every objective to be covered.
 */
export const EXAM_F = {
  code: 'CCAR-F',
  name: 'Claude Certified Architect – Foundations',
  guideVersion: 'v1.0 (effective July 2026)',
  totalItems: 60,
  scoredItems: 60,
  unscoredItems: 0,
  minutes: 120,
  passScaled: 720,
  scaleMin: 100,
  scaleMax: 1000,
} as const

type SkillSpec = { name: string; summary: string; objectives: string[] }

const d = (id: DomainId, num: number, name: string, short: string, weight: number, summary: string, skills: SkillSpec[]): Domain => ({
  id,
  num,
  name,
  short,
  weight,
  summary,
  skills: skills.map((s, i): Skill => ({ id: `${id}.${i + 1}` as SkillId, domain: id, ...s })),
})

export const DOMAINS_F: Domain[] = [
  d('f1', 1, 'Agentic Architecture & Orchestration', 'Agentic Architecture', 27,
    'Agentic loops driven by stop_reason, coordinator–subagent systems, explicit context passing, programmatic enforcement with hooks, task decomposition, and session resumption and forking.',
    [
      {
        name: 'Design and implement agentic loops for autonomous task execution',
        summary: 'Drive the loop from stop_reason: run requested tools while it is "tool_use", append results to history, stop on "end_turn".',
        objectives: [
          'Loop lifecycle: send the request, inspect stop_reason, execute the requested tools, return the results, repeat',
          'Continue while stop_reason is "tool_use" and finish when it is "end_turn"',
          'Append tool results to the conversation history so the next iteration can reason about them',
          'Model-driven tool selection versus pre-configured decision trees or fixed tool sequences',
          'Anti-pattern: parsing natural-language signals in the reply to decide when the loop ends',
          'Anti-pattern: an arbitrary iteration cap as the primary stopping mechanism (a cap is only a safety net)',
          'Anti-pattern: treating the presence of assistant text as the completion signal',
        ],
      },
      {
        name: 'Orchestrate multi-agent systems with coordinator-subagent patterns',
        summary: 'Hub-and-spoke coordination: the coordinator decomposes, delegates, routes all communication, aggregates and refines.',
        objectives: [
          'Hub-and-spoke: the coordinator owns all inter-subagent communication, error handling and information routing',
          'Subagents run with isolated context and do not inherit the coordinator’s conversation history',
          'The coordinator decomposes, delegates and aggregates, and picks which subagents to invoke from the query’s needs instead of always running the full pipeline',
          'Overly narrow decomposition by the coordinator leaves parts of a broad topic uncovered',
          'Partition scope across subagents (distinct subtopics or source types) to minimise duplicated work',
          'Iterative refinement: the coordinator checks synthesis for gaps, re-delegates targeted queries and re-runs synthesis until coverage is sufficient',
          'Route every subagent exchange through the coordinator for observability, consistent error handling and controlled information flow',
        ],
      },
      {
        name: 'Configure subagent invocation, context passing, and spawning',
        summary: 'Spawn subagents with the Task tool, pass everything they need in the prompt, run them in parallel, and brief them with goals.',
        objectives: [
          'Subagents are spawned through the Task tool (called Agent in current releases, with Task kept as an alias), which the coordinator must be allowed to use',
          'A subagent gets only what its prompt gives it: no automatic inheritance of parent context and no shared memory between invocations',
          'AgentDefinition sets each subagent type’s description, system prompt and tool restrictions',
          'Put complete findings from earlier agents directly into the next subagent’s prompt (e.g. search results and analyses for synthesis)',
          'Pass context in structured formats that separate content from metadata (source URL, document name, page) to keep attribution',
          'Spawn parallel subagents by emitting several Task calls in one coordinator response rather than across turns',
          'Coordinator prompts state research goals and quality criteria rather than step-by-step procedures, so subagents can adapt',
        ],
      },
      {
        name: 'Implement multi-step workflows with enforcement and handoff patterns',
        summary: 'Enforce required ordering in code, split multi-concern requests, and hand off to humans with a structured summary.',
        objectives: [
          'Programmatic enforcement (hooks, prerequisite gates) versus prompt guidance for workflow ordering',
          'Prompt instructions keep a non-zero failure rate, so deterministic requirements (identity verification before money moves) need code',
          'Block downstream tool calls until prerequisite steps have completed (e.g. no refund until a verified customer ID exists)',
          'Split a multi-concern request into distinct items, investigate them in parallel with shared context, then synthesise one resolution',
          'Escalation handoffs carry a structured summary (customer ID, root cause, amounts, recommended action) because the human cannot see the transcript',
        ],
      },
      {
        name: 'Apply Agent SDK hooks for tool call interception and data normalization',
        summary: 'Use PostToolUse hooks to normalise tool results and pre-call hooks to block policy-violating calls.',
        objectives: [
          'PostToolUse hooks transform tool results before the model processes them',
          'Normalise heterogeneous formats from different MCP tools (Unix timestamps, ISO 8601, numeric status codes) in a hook',
          'Hooks that intercept outgoing tool calls enforce compliance rules (e.g. block refunds above a threshold)',
          'Redirect a blocked action to an alternative workflow such as human escalation',
          'Hooks give deterministic guarantees while prompts give probabilistic compliance; pick hooks when a rule must always hold',
        ],
      },
      {
        name: 'Design task decomposition strategies for complex workflows',
        summary: 'Choose a fixed prompt chain for predictable work and adaptive decomposition for open-ended investigation.',
        objectives: [
          'Fixed sequential pipelines (prompt chaining) versus dynamic decomposition driven by intermediate findings',
          'Prompt chaining fits predictable multi-aspect reviews (analyse each file, then a cross-file pass)',
          'Split large code reviews into per-file local passes plus a separate cross-file integration pass to avoid attention dilution',
          'Adaptive investigation plans generate subtasks from what each step discovers',
          'Open-ended tasks: map the structure, find high-impact areas, then follow a prioritised plan that adapts as dependencies surface',
        ],
      },
      {
        name: 'Manage session state, resumption, and forking',
        summary: 'Resume named sessions when context is still valid, fork to explore alternatives, and start fresh with a summary when it is stale.',
        objectives: [
          'Resume a specific earlier conversation by name with --resume <session-name>',
          'fork_session creates independent branches from a shared analysis baseline to compare divergent approaches',
          'When resuming after code changes, tell the agent which files changed so it re-analyses only those',
          'A new session seeded with a structured summary is more reliable than resuming with stale tool results',
          'Resume when prior context is mostly valid; start fresh with an injected summary when prior tool results are stale',
        ],
      },
    ]),
  d('f2', 2, 'Tool Design & MCP Integration', 'Tool Design & MCP', 18,
    'Tool descriptions and boundaries, structured MCP errors, distributing tools across agents and tool_choice, MCP server configuration in Claude Code, and the built-in tools.',
    [
      {
        name: 'Design effective tool interfaces with clear descriptions and boundaries',
        summary: 'Write descriptions that separate similar tools, and rename or split tools whose purposes overlap.',
        objectives: [
          'Tool descriptions are the main signal for tool selection; minimal descriptions make selection among similar tools unreliable',
          'Good descriptions state input formats, example queries, edge cases and when to use the tool instead of a similar one',
          'Overlapping or ambiguous descriptions cause misrouting; rename tools and rewrite descriptions to remove the overlap',
          'Split a generic tool into purpose-specific tools with defined input and output contracts',
          'Keyword-sensitive system prompt wording can create tool associations that override good descriptions; review the prompt for them',
        ],
      },
      {
        name: 'Implement structured error responses for MCP tools',
        summary: 'Return isError with a category, a retryable flag and a readable message so the agent can recover sensibly.',
        objectives: [
          'MCP tools report failures to the agent with the isError flag',
          'Error categories: transient (timeout, unavailable), validation (bad input), business rule (policy) and permission',
          'A uniform "Operation failed" response stops the agent from choosing the right recovery',
          'Structured metadata (errorCategory, isRetryable, human-readable description) prevents wasted retries',
          'Business-rule violations return retryable: false plus a customer-friendly explanation the agent can relay',
          'Subagents recover locally from transient failures and propagate only what they cannot resolve, with partial results and what was tried',
          'An access failure is different from a valid empty result (a successful query with no matches)',
        ],
      },
      {
        name: 'Distribute tools appropriately across agents and configure tool choice',
        summary: 'Give each agent only its role’s tools, add narrow cross-role tools where needed, and use tool_choice deliberately.',
        objectives: [
          'Too many tools on one agent (e.g. 18 instead of 4–5) degrade tool-selection reliability',
          'Agents holding tools outside their specialisation misuse them, so restrict each subagent to role-relevant tools',
          'Give a scoped cross-role tool for a high-frequency need while complex cases still go through the coordinator',
          'Replace a generic tool with a constrained one (e.g. fetch_url → load_document that validates document URLs)',
          'tool_choice options: "auto", "any" and a forced tool ({"type": "tool", "name": …})',
          'Force a specific tool to make it run first, then handle later steps in follow-up turns',
          'tool_choice "any" guarantees a tool call instead of a conversational reply',
        ],
      },
      {
        name: 'Integrate MCP servers into Claude Code and agent workflows',
        summary: 'Scope servers correctly, keep secrets in environment variables, expose catalogs as resources, and prefer existing servers.',
        objectives: [
          'Project scope (.mcp.json, shared through version control) versus user scope (~/.claude.json, personal or experimental)',
          'Environment variable expansion in .mcp.json (e.g. ${GITHUB_TOKEN}) keeps credentials out of the repository',
          'Tools from every configured MCP server are discovered at connection time and available at the same time',
          'MCP resources expose content catalogs (issue summaries, documentation trees, database schemas) and cut exploratory tool calls',
          'Detailed MCP tool descriptions stop the agent preferring built-in tools such as Grep over a more capable MCP tool',
          'Use an existing community MCP server for standard integrations and build custom servers only for team-specific workflows',
        ],
      },
      {
        name: 'Select and apply built-in tools (Read, Write, Edit, Bash, Grep, Glob) effectively',
        summary: 'Grep for content, Glob for paths, Edit for unique anchors, Read+Write as fallback, and explore incrementally.',
        objectives: [
          'Grep searches file contents (function names, error messages, import statements)',
          'Glob finds files by path or name pattern (e.g. **/*.test.tsx)',
          'Read and Write handle whole files; Edit makes targeted changes anchored on unique text',
          'When Edit fails because the anchor text is not unique, fall back to Read followed by Write',
          'Build understanding incrementally: Grep for entry points, then Read along imports, instead of reading every file up front',
          'Trace usage through wrapper modules by listing all exported names first, then searching for each name',
        ],
      },
    ]),
  d('f3', 3, 'Claude Code Configuration & Workflows', 'Claude Code Config', 20,
    'CLAUDE.md hierarchy and modular rules, slash commands and skills, path-scoped rules, plan mode versus direct execution, iterative refinement, and Claude Code in CI/CD.',
    [
      {
        name: 'Configure CLAUDE.md files with appropriate hierarchy, scoping, and modular organization',
        summary: 'Put shared instructions at project level, keep personal ones at user level, and modularise with @import and .claude/rules/.',
        objectives: [
          'Hierarchy: user (~/.claude/CLAUDE.md), project (CLAUDE.md or .claude/CLAUDE.md) and subdirectory CLAUDE.md files',
          'User-level instructions apply only to that user and are not shared through version control, which explains teammates missing instructions',
          '@import pulls specific standards files into each package’s CLAUDE.md to keep it modular',
          '.claude/rules/ holds focused topic files (testing.md, api-conventions.md) instead of one monolithic CLAUDE.md',
          '/memory shows which memory files are loaded, to diagnose inconsistent behaviour across sessions',
        ],
      },
      {
        name: 'Create and configure custom slash commands and skills',
        summary: 'Share commands and skills through the repo, isolate noisy skills with context: fork, and use frontmatter deliberately.',
        objectives: [
          'Project commands and skills in .claude/ are shared through version control; personal ones live under ~/.claude/ and are not',
          'Skills live in .claude/skills/<name>/SKILL.md with frontmatter configuration',
          'context: fork runs a skill in an isolated subagent so verbose or exploratory output stays out of the main conversation',
          'allowed-tools frontmatter names the tools a skill may use without prompting while it runs (disallowed-tools removes tools)',
          'argument-hint frontmatter tells developers which arguments to pass when they invoke the skill',
          'Personal variants go in ~/.claude/skills/ under a different name so teammates are not affected',
          'Skills are loaded on demand for task-specific workflows; CLAUDE.md is always loaded for universal standards',
        ],
      },
      {
        name: 'Apply path-specific rules for conditional convention loading',
        summary: 'Use paths: globs in .claude/rules/ so conventions load only for matching files, wherever they live.',
        objectives: [
          '.claude/rules/ files with a YAML frontmatter paths field of glob patterns activate conditionally',
          'Path-scoped rules load only when working with matching files, which saves context and tokens',
          'Glob patterns apply conventions by file type regardless of directory (e.g. **/*.test.tsx)',
          'Prefer path-scoped rules over subdirectory CLAUDE.md files when the files are spread across the codebase',
        ],
      },
      {
        name: 'Determine when to use plan mode vs direct execution',
        summary: 'Plan for large, multi-approach, architectural work; execute directly for small, clear changes; use Explore for noisy discovery.',
        objectives: [
          'Plan mode suits large-scale, multi-file changes with several valid approaches or architectural decisions',
          'Direct execution suits simple, well-scoped changes (e.g. a one-function fix with a clear stack trace)',
          'Plan mode allows safe exploration and design before any change is made, which prevents costly rework',
          'The Explore subagent isolates verbose discovery and returns a summary, protecting the main context window',
          'Combine them: plan mode to investigate and design, then direct execution to implement the plan',
        ],
      },
      {
        name: 'Apply iterative refinement techniques for progressive improvement',
        summary: 'Use concrete examples, tests first, the interview pattern, and batch interacting fixes into one message.',
        objectives: [
          'Give 2–3 concrete input/output examples when prose descriptions are interpreted inconsistently',
          'Test-driven iteration: write tests for behaviour, edge cases and performance first, then iterate by sharing failures',
          'Interview pattern: have Claude ask questions that surface considerations (e.g. cache invalidation, failure modes) before implementing',
          'Fix edge cases with specific test cases that give example input and expected output (e.g. nulls in a migration script)',
          'Send interacting issues together in one detailed message; fix independent issues one at a time',
        ],
      },
      {
        name: 'Integrate Claude Code into CI/CD pipelines',
        summary: 'Run with -p, emit schema-checked JSON, feed project context through CLAUDE.md, and review with an independent instance.',
        objectives: [
          '-p (--print) runs Claude Code non-interactively so pipeline jobs do not hang waiting for input',
          '--output-format json with --json-schema produces machine-parseable findings (e.g. for inline PR comments)',
          'CLAUDE.md supplies project context (testing standards, fixtures, review criteria) to CI-invoked runs',
          'An independent review instance catches more than the session that generated the code',
          'On re-review after new commits, include the earlier findings and report only new or still-unaddressed issues',
          'Provide existing test files and documented test criteria and fixtures so generated tests are valuable and not duplicates',
        ],
      },
    ]),
  d('f4', 4, 'Prompt Engineering & Structured Output', 'Prompts & Structured Output', 20,
    'Explicit criteria to cut false positives, few-shot examples, schema-enforced output with tool use, validation and retry loops, batch processing, and multi-pass review.',
    [
      {
        name: 'Design prompts with explicit criteria to improve precision and reduce false positives',
        summary: 'Replace vague guidance with categorical criteria and concrete severity definitions; protect developer trust.',
        objectives: [
          'Explicit criteria beat vague instructions (e.g. "flag only when the comment contradicts the code" vs "check comments are accurate")',
          '"Be conservative" or "only report high-confidence findings" does not improve precision the way categorical criteria do',
          'A category with many false positives erodes developer trust in the accurate categories too',
          'Define what to report (bugs, security) and what to skip (minor style, local conventions)',
          'Temporarily disable high false-positive categories while their prompts are improved',
          'Define each severity level with concrete code examples for consistent classification',
        ],
      },
      {
        name: 'Apply few-shot prompting to improve output consistency and quality',
        summary: 'Use 2–4 targeted examples to fix inconsistent format, ambiguous cases, false positives and empty extractions.',
        objectives: [
          'Few-shot examples are the most effective fix when detailed instructions still give inconsistent, unactionable output',
          'Use 2–4 targeted examples of ambiguous cases that show why one action beats plausible alternatives',
          'Examples let the model generalise judgement to new patterns rather than only matching listed cases',
          'Examples demonstrate the exact output format wanted (location, issue, severity, suggested fix)',
          'Examples that contrast acceptable patterns with genuine issues reduce false positives',
          'Examples of varied document structures reduce hallucination and empty or null extraction of required fields',
        ],
      },
      {
        name: 'Enforce structured output using tool use and JSON schemas',
        summary: 'Extract through a tool with a JSON schema, choose tool_choice correctly, and design schemas that do not force fabrication.',
        objectives: [
          'Tool use with a JSON schema is the most reliable way to get schema-compliant output without JSON syntax errors',
          'tool_choice "auto" may return text, "any" must call some tool, a forced tool must call that named tool',
          'Strict schemas eliminate syntax errors but not semantic errors (totals that do not sum, values in the wrong field)',
          'Make fields optional or nullable when the source may lack the information, so the model does not fabricate values',
          'Use enum values such as "unclear" for ambiguous cases and "other" plus a detail string for extensible categories',
          'Use "any" when several extraction schemas exist and the document type is unknown; force a tool to run a specific extraction first',
          'Put format normalisation rules in the prompt alongside the strict schema',
        ],
      },
      {
        name: 'Implement validation, retry, and feedback loops for extraction quality',
        summary: 'Retry with the specific validation error, know when retrying cannot help, and add fields that make errors visible.',
        objectives: [
          'Retry with error feedback: send the original document, the failed extraction and the specific validation errors',
          'Retries fix format and structure errors but cannot help when the information is absent from the source',
          'Semantic validation errors (values do not sum, wrong field) differ from schema syntax errors, which tool use removes',
          'A detected_pattern field on findings lets the team analyse which constructs developers dismiss',
          'Self-correction fields such as calculated_total next to stated_total, and a conflict_detected boolean, expose inconsistencies',
        ],
      },
      {
        name: 'Design efficient batch processing strategies',
        summary: 'Use the Message Batches API for latency-tolerant work, correlate by custom_id, and plan submissions around the SLA.',
        objectives: [
          'Message Batches API: 50% lower cost, results within 24 hours, no latency guarantee',
          'Batch suits non-blocking, latency-tolerant work (overnight reports, weekly audits); blocking checks such as pre-merge stay synchronous',
          'A batch request cannot run multi-turn tool calling (tools cannot execute mid-request)',
          'custom_id correlates requests with results; resubmit only failed items, changed where needed (e.g. chunk oversized documents)',
          'Work out submission frequency from the SLA (e.g. submit every 4 hours to meet a 30-hour SLA with 24-hour processing)',
          'Refine the prompt on a sample set before batch-processing a large volume',
        ],
      },
      {
        name: 'Design multi-instance and multi-pass review architectures',
        summary: 'Review with an independent instance, split big reviews into per-file and integration passes, and route by confidence.',
        objectives: [
          'Self-review is weak because the model keeps its generation reasoning and rarely questions its own decisions',
          'An independent instance without the generator’s context catches subtle issues better than self-review instructions or extended thinking',
          'Per-file local passes plus cross-file integration passes avoid attention dilution and contradictory findings',
          'Verification passes where the model reports confidence per finding enable calibrated review routing',
        ],
      },
    ]),
  d('f5', 5, 'Context Management & Reliability', 'Context & Reliability', 15,
    'Preserving critical facts in long interactions, escalation and ambiguity handling, error propagation, context in large codebase exploration, human review with calibrated confidence, and provenance.',
    [
      {
        name: 'Manage conversation context to preserve critical information across long interactions',
        summary: 'Keep exact facts outside summaries, trim tool output, order inputs for position effects, and pass structured data between agents.',
        objectives: [
          'Progressive summarisation blurs numbers, dates and customer-stated expectations; keep a persistent "case facts" block outside the summarised history',
          'Lost in the middle: put a key-findings summary first and organise details under explicit section headers',
          'Tool results pile up tokens out of proportion to their relevance; trim them to the relevant fields before they accumulate',
          'Send the complete conversation history with each request to keep the conversation coherent',
          'In multi-issue sessions, persist structured issue data (order IDs, amounts, statuses) in a separate context layer',
          'Upstream agents return structured data (key facts, citations, dates, source locations) instead of verbose reasoning when downstream context is tight',
        ],
      },
      {
        name: 'Design effective escalation and ambiguity resolution patterns',
        summary: 'Escalate on explicit requests, policy gaps and lack of progress; ask for identifiers instead of guessing.',
        objectives: [
          'Valid escalation triggers: the customer asks for a human, a policy exception or gap, or the agent cannot make progress',
          'Honour an explicit request for a human immediately, without first investigating',
          'For frustration alone, acknowledge it and offer to resolve when the issue is within capability; escalate if the customer repeats the request',
          'Sentiment and self-reported confidence are unreliable proxies for case complexity',
          'Escalate when policy is ambiguous or silent on the specific request (e.g. a competitor price match when policy covers only own-site prices)',
          'When a lookup returns several matches, ask for another identifier instead of picking one by heuristic',
          'Write explicit escalation criteria with few-shot examples into the system prompt',
        ],
      },
      {
        name: 'Implement error propagation strategies across multi-agent systems',
        summary: 'Propagate structured, partial-result-bearing errors; never hide failures or kill the whole workflow for one.',
        objectives: [
          'Structured error context (failure type, attempted query, partial results, alternatives) lets the coordinator recover intelligently',
          'Report access failures differently from valid empty results',
          'Generic statuses hide context, and both silent suppression and terminating the whole workflow on one failure are anti-patterns',
          'Subagents recover locally from transient failures and propagate only what they cannot resolve, with what was attempted and partial results',
          'Synthesis output carries coverage annotations: which findings are well supported and which areas have gaps from unavailable sources',
        ],
      },
      {
        name: 'Manage context effectively in large codebase exploration',
        summary: 'Fight context degradation with subagents, scratchpad files, phase summaries, manifests and /compact.',
        objectives: [
          'Context degradation in long sessions: inconsistent answers and "typical patterns" instead of the specific classes found earlier',
          'Scratchpad files persist key findings across context boundaries for later questions',
          'Subagents investigate specific questions and isolate verbose output while the main agent keeps the high-level picture',
          'Summarise one exploration phase before spawning the next phase’s subagents, and inject that summary',
          'Crash recovery: each agent exports state to a known location and the coordinator loads a manifest on resume',
          'Use /compact to reduce context when long exploration fills it with verbose discovery output',
        ],
      },
      {
        name: 'Design human review workflows and confidence calibration',
        summary: 'Segment accuracy, sample high-confidence output, calibrate field-level confidence, and route the rest to people.',
        objectives: [
          'An aggregate accuracy figure (e.g. 97%) can hide poor performance on specific document types or fields',
          'Validate accuracy by document type and field before reducing human review',
          'Stratified random sampling of high-confidence extractions measures ongoing error rates and catches new error patterns',
          'Field-level confidence scores are calibrated on a labelled validation set to set review thresholds',
          'Route low-confidence extractions and ambiguous or contradictory documents to human review, prioritising limited reviewer capacity',
        ],
      },
      {
        name: 'Preserve information provenance and handle uncertainty in multi-source synthesis',
        summary: 'Carry claim-source mappings and dates through synthesis, annotate conflicts, and separate settled from contested findings.',
        objectives: [
          'Attribution is lost when summarisation compresses findings without keeping claim-source mappings',
          'Subagents output structured claim-source mappings (URL, document name, excerpt) that synthesis must preserve and merge',
          'Keep conflicting statistics from credible sources, annotated with attribution, and let the coordinator reconcile them rather than picking one',
          'Require publication or collection dates so temporal differences are not mistaken for contradictions',
          'Reports separate well-established from contested findings and keep the sources’ characterisations and methodology',
          'Render content by type: financial data as tables, news as prose, technical findings as structured lists',
        ],
      },
    ]),
]

export const ALL_SKILLS_F: Skill[] = DOMAINS_F.flatMap((dm) => dm.skills)

export const OFFICIAL_RESOURCES_F = [
  { title: 'CCAR-F exam guide v1.0 (PDF, Partner Academy)', url: 'https://everpath-course-content.s3-accelerate.amazonaws.com/instructor/6nizmqk8tpzpfjvt6qmmav7rh/public/1783542750/Claude+Certified+Architect+%E2%80%93+Foundations+Exam+Guide.pdf' },
  { title: 'Claude Partner Network / certification portal', url: 'https://anthropic-partners.skilljar.com/' },
  { title: 'Official certification FAQ', url: 'https://anthropic-partners.skilljar.com/page/faq-certifications' },
  { title: 'Claude Developer Platform docs', url: 'https://platform.claude.com/docs/en/home' },
  { title: 'Claude Code docs', url: 'https://code.claude.com/docs/en/overview' },
  { title: 'Claude Agent SDK overview', url: 'https://platform.claude.com/docs/en/agent-sdk/overview' },
  { title: 'Model Context Protocol', url: 'https://modelcontextprotocol.io/' },
  { title: 'Anthropic Academy (free courses)', url: 'https://anthropic.skilljar.com/' },
  { title: 'Building effective agents (Anthropic engineering)', url: 'https://www.anthropic.com/research/building-effective-agents' },
  { title: 'Writing effective tools for agents', url: 'https://www.anthropic.com/engineering/writing-tools-for-agents' },
  { title: 'How we built our multi-agent research system', url: 'https://www.anthropic.com/engineering/multi-agent-research-system' },
]
