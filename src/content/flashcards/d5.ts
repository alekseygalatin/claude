import type { Flashcard } from '../types'

export const flashcards: Flashcard[] = [
  // d5.1 Guardrail Placement
  {
    id: 'd5-f001',
    domain: 'd5',
    skill: 'd5.1',
    front: 'What are the three guardrail layers, and what does each catch?',
    back: 'Input screening catches harmful requests before the model runs. Output validation catches bad content before it is shown, published or parsed. Action-level controls (tool allow-lists, permission checks, hooks, scoped credentials, limits in tool handlers) catch harmful side effects before they execute.',
  },
  {
    id: 'd5-f002',
    domain: 'd5',
    skill: 'd5.1',
    front: 'Rule of thumb: where should a guardrail go?',
    back: 'At the layer where the harm would occur. Harmful actions are blocked in the tool or permission layer, harmful publications at the publish boundary, and policies about whether the model may respond at all are enforced at input screening.',
  },
  {
    id: 'd5-f003',
    domain: 'd5',
    skill: 'd5.1',
    front: 'Why does "add it to the system prompt" lose to a code or permission control on the exam?',
    back: 'Prompt rules are probabilistic and can be overridden by persistent users or injected content. When the consequence matters, enforce the rule in code, config or permissions (deny rules, hooks, validation, credentials) so it holds whatever the model decides.',
  },
  {
    id: 'd5-f004',
    domain: 'd5',
    skill: 'd5.1',
    front: 'In Claude Code, how do you block a dangerous command so that developers cannot loosen the block?',
    back: 'Put deny permission rules, and optionally a PreToolUse hook that blocks matching calls, in managed settings. Managed settings take precedence over user and project settings, and the hook stops the call before it executes.',
  },
  {
    id: 'd5-f005',
    domain: 'd5',
    skill: 'd5.1',
    front: 'When is an LLM-as-judge output check NOT the right guardrail?',
    back: 'When the rule is deterministic, for example a numeric band, a recipient allow-list or a schema. A code check is cheaper, faster and guaranteed. Keep LLM judges for fuzzy policies where no deterministic rule exists.',
  },

  // d5.2 Risk Assessment and Ranking
  {
    id: 'd5-f006',
    domain: 'd5',
    skill: 'd5.2',
    front: 'What is the risk-severity formula the exam expects?',
    back: 'Likelihood × impact, with impact scaled up for irreversibility and blast radius. Fix the highest-severity risk that is demonstrably likely first.',
  },
  {
    id: 'd5-f007',
    domain: 'd5',
    skill: 'd5.2',
    front: 'Inherent risk vs. residual risk: which drives priority?',
    back: 'Residual risk, meaning what remains after existing enforced controls. A severe risk already covered by an enforced human check can rank below a moderate risk guarded only by a prompt.',
  },
  {
    id: 'd5-f008',
    domain: 'd5',
    skill: 'd5.2',
    front: 'What is the most direct way to reduce the worst-case severity of an agent compromise?',
    back: 'Shrink its blast radius by scoping credentials and tools to the minimum the task needs, so a successful attack can reach little. Logging and token rotation do not change what the agent can do.',
  },
  {
    id: 'd5-f009',
    domain: 'd5',
    skill: 'd5.2',
    front: 'What counts as credible evidence of likelihood?',
    back: 'System-specific evidence: adversarial and red-team evals, eval failure rates, shadow-mode pilots on real traffic, and production traces. Opinion surveys, generic benchmarks and other systems\' failure rates do not count.',
  },
  {
    id: 'd5-f010',
    domain: 'd5',
    skill: 'd5.2',
    front: 'Trap: should risks be ranked by how quickly they can be fixed?',
    back: 'No. Effort affects scheduling, not severity. Ranking by ease fixes trivial risks while severe, likely ones stay open.',
  },

  // d5.3 Human-in-the-Loop Checkpoints
  {
    id: 'd5-f011',
    domain: 'd5',
    skill: 'd5.3',
    front: 'Which actions should require human approval?',
    back: 'Irreversible or high-impact actions: payments and transfers, deletions, changes to credentials or bank details, external communications such as emails, public posts and messages to counterparties, and production changes. Low-risk reads and reversible drafts should run without approval.',
  },
  {
    id: 'd5-f012',
    domain: 'd5',
    skill: 'd5.3',
    front: 'What are the signs of approval fatigue, and how do you fix it?',
    back: 'Signs are near-100% approval rates and approval times of a few seconds. Fix it by tiering approvals to risk (auto-run low-risk, reversible steps) and making each remaining approval show the exact parameters, evidence and anomalies. Adding approvers or countdown timers does not help.',
  },
  {
    id: 'd5-f013',
    domain: 'd5',
    skill: 'd5.3',
    front: 'Where must a human checkpoint sit relative to an irreversible action?',
    back: 'Before it. Review after publication or payment is detective and cannot undo the harm.',
  },
  {
    id: 'd5-f014',
    domain: 'd5',
    skill: 'd5.3',
    front: 'How should confidence- or threshold-based escalation be designed?',
    back: 'Escalate on verifiable criteria (value caps, rule hits, missing data) and calibrate thresholds against a labeled eval set so the error rate is measured. Do not trust uncalibrated self-reported model confidence.',
  },
  {
    id: 'd5-f015',
    domain: 'd5',
    skill: 'd5.3',
    front: 'Why is "the agent asks the user in chat before acting" not a real checkpoint?',
    back: 'It is model behavior, not an enforced pause, and it can be skipped or manipulated. Use the runtime\'s permission layer, such as an ask or always-ask policy on the tool or an approval queue in the tool handler.',
  },

  // d5.4 Architectural Controls for Compliance Obligations
  {
    id: 'd5-f016',
    domain: 'd5',
    skill: 'd5.4',
    front: 'How do you satisfy a data-residency obligation for model inference?',
    back: 'Choose a deployment platform and region or endpoint that processes inference in the required geography, then pin it in configuration and document it. App-server location, encryption and prompt notices do not control where processing happens.',
  },
  {
    id: 'd5-f017',
    domain: 'd5',
    skill: 'd5.4',
    front: 'Does a zero-data-retention (ZDR) arrangement cover every feature automatically?',
    back: 'No. Eligibility is feature by feature, and features that must store state (for example stateful sessions) are generally not eligible. Verify each feature in the design against the ZDR documentation.',
  },
  {
    id: 'd5-f018',
    domain: 'd5',
    skill: 'd5.4',
    front: 'PII or PHI must not leave your environment. Redact before or after the model call?',
    back: 'Before. Detect and redact or tokenize in your pipeline before the request, and re-hydrate in code if needed. Output masking, prompt instructions and TLS all let the data leave.',
  },
  {
    id: 'd5-f019',
    domain: 'd5',
    skill: 'd5.4',
    front: 'What does a complete audit trail for an agent capture?',
    back: 'Prompts, tool calls with parameters and results, the model identifier or version, responses, and approval events with the authenticated approver identity and timestamp. These are linked by a correlation ID and kept in append-only storage for the required retention period.',
  },
  {
    id: 'd5-f020',
    domain: 'd5',
    skill: 'd5.4',
    front: 'Name the tenant-isolation leak points in a multi-tenant Claude app.',
    back: 'Shared retrieval indexes, response caches keyed without tenant, shared tool credentials, and tool scope taken from model-supplied IDs. Fix them with per-tenant indexes or enforced filters, tenant-keyed caches, per-tenant credentials, and scope derived from authentication.',
  },

  // d5.5 Bias Source Identification and Mitigation
  {
    id: 'd5-f021',
    domain: 'd5',
    skill: 'd5.5',
    front: 'List the five places a measured bias can come from.',
    back: 'Input data or features, the retrieval corpus, few-shot examples, prompt wording, and the evaluation set itself (skewed coverage or biased gold labels). The model\'s reaction to irrelevant cues such as names is a sixth thing to test.',
  },
  {
    id: 'd5-f022',
    domain: 'd5',
    skill: 'd5.5',
    front: 'Why are disaggregated evals required for bias work?',
    back: 'Aggregate scores hide poor performance on smaller groups. Slice results by group, with enough cases per slice, to detect a disparity and to confirm that a fix closes it.',
  },
  {
    id: 'd5-f023',
    domain: 'd5',
    skill: 'd5.5',
    front: 'What is a counterfactual (paired) bias test?',
    back: 'Pairs of inputs that are identical except for one identity cue, such as a name, pronoun or dialect. A systematic difference in output isolates the effect of that cue.',
  },
  {
    id: 'd5-f024',
    domain: 'd5',
    skill: 'd5.5',
    front: 'Trap: "Add \'be unbiased\' to the prompt" or "apply a score offset". Why are these wrong?',
    back: 'They treat symptoms without removing the source. Instructions fight biased examples, corpora or cues still present in context, and offsets mask the mechanism. Fix the source, then re-measure.',
  },
  {
    id: 'd5-f025',
    domain: 'd5',
    skill: 'd5.5',
    front: 'When would you NOT change the prompt or model after seeing a group disparity?',
    back: 'When review shows the gold labels are wrong for that group. Re-annotate the eval set first, because tuning against biased labels teaches the system the bias.',
  },

  // d5.6 Prompt Injection Surface and Controls
  {
    id: 'd5-f026',
    domain: 'd5',
    skill: 'd5.6',
    front: 'Name the indirect prompt-injection entry points.',
    back: 'Retrieved documents, web pages, emails and attachments, tool results, MCP server responses and tool descriptions, third-party Skills and plugins, and PR or issue text in CI. Anything not written by the operator is untrusted.',
  },
  {
    id: 'd5-f027',
    domain: 'd5',
    skill: 'd5.6',
    front: 'What are the core controls against prompt injection?',
    back: 'Treat tool output as data, apply least privilege to tools and credentials, separate privileged and quarantined contexts, require human approval for sensitive actions, allow-list egress, vet and pin third-party MCP servers and Skills, and filter output before rendering or acting.',
  },
  {
    id: 'd5-f028',
    domain: 'd5',
    skill: 'd5.6',
    front: 'What is the privileged/quarantined (dual-context) pattern?',
    back: 'A tool-less quarantined step reads untrusted content and emits schema-validated data. A privileged step with tools never sees the raw content and acts only on that data, and code checks business rules before any action.',
  },
  {
    id: 'd5-f029',
    domain: 'd5',
    skill: 'd5.6',
    front: 'How can injected content exfiltrate data without any tool call, and what is the fix?',
    back: 'Through rendered Markdown images or links whose URLs encode data, which the browser fetches automatically. Sanitize output before rendering and allow-list the image and link domains.',
  },
  {
    id: 'd5-f030',
    domain: 'd5',
    skill: 'd5.6',
    front: 'Why are third-party MCP servers and Skills a supply-chain risk, and what is the control?',
    back: 'Their tool descriptions, instructions and bundled scripts are trusted context or code, and updates can add malicious content. Vet them, pin reviewed versions, enforce an allow-list centrally (for example through managed settings), and re-review before updating.',
  },
]
