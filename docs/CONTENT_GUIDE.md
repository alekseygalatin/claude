# Content authoring guide

The site covers two exams. Each has its own folder: CCAR-P (Professional) in `src/content/ccarp/` and
CCAR-F (Foundations) in `src/content/ccarf/`. The folder's `blueprint.ts` (domains, weights, skills, skill ids)
is the single source of truth for coverage, and its `index.ts` assembles the exam's `ExamConfig`. Shared types
are in `src/content/types.ts`, and the registry is `src/content/exams.ts`. Ids are unique across exams: CCAR-P
uses `d1`…`d7` / `d3.1` / `d3-001`, CCAR-F uses `f1`…`f5` / `f1.1` / `f1-001`.

Everything below applies to both exams. The **CCAR-F** section at the end adds rules for that exam.

Validate your work with:

```bash
npx vitest run src/content -t "d3"     # one domain (CCAR-F: -t "f1")
npx vitest run src/content             # everything
npx tsc -p tsconfig.app.json --noEmit  # type-check
```

## What the exam rewards (write every item to test this)

CCAR-P is a **judgment** exam for senior architects. Every item is a business scenario with a concrete
**binding constraint** (data residency, budget, latency SLO, PHI/PII, irreversibility, blast radius, team skills,
procurement, audit). The correct answer is the option that satisfies the binding constraint with the
**simplest, most enforceable** design. Recurring principles:

- Enforce in code/config/permissions, not prompt instructions, when the consequence matters (hooks, tool
  allow-lists, scoped credentials, schema-validated outputs).
- Preventive controls beat detective controls (logging) and compensating controls (confirmation prompts) when the
  question asks to *reduce* risk.
- Least privilege: remove capabilities a role does not need rather than guarding them.
- Simplest pattern that works: a single call or a fixed workflow before an autonomous agent; one agent before
  multi-agent.
- Diagnose before fixing: use traces/evals to locate the failure (retrieval vs. prompt vs. tool vs. model) before
  switching models or adding complexity.
- "Use a bigger model" or "raise max_tokens / context window" is usually a distractor unless capability is
  demonstrably the bottleneck.
- Measure: decisions are justified with evals, A/B with enough samples and repeated runs, cost/latency metrics.
- Humans approve irreversible / high-impact actions; avoid approval fatigue on low-risk ones.
- Probabilistic systems cannot promise 100% accuracy; reframe SLAs into measurable targets with fallbacks.

## Questions — `src/content/<exam>/questions/dN.ts` (CCAR-F: `fN.ts`)

```ts
import type { Question } from '../types'

export const questions: Question[] = [
  {
    id: 'd3-001',              // domain prefix + 3-digit sequence, unique
    domain: 'd3',
    skill: 'd3.1',             // must be a skill of this domain (see blueprint.ts)
    type: 'single',            // 'single' → 4 options, exactly 1 correct
    selectCount: 1,
    stem: 'A regional insurer is ... Which change BEST ...?',
    options: [
      { id: 'A', text: '...', correct: false, why: '...', trap: 'after-the-fact' },
      { id: 'B', text: '...', correct: true,  why: '...' },
      { id: 'C', text: '...', correct: false, why: '...', trap: 'over-privilege' },
      { id: 'D', text: '...', correct: false, why: '...', trap: 'prompt-only' },
    ],
    takeaway: 'Least privilege removes unneeded capabilities; logging and confirmations only compensate.',
    difficulty: 2,             // 1 = recall/apply, 2 = analyze, 3 = evaluate trade-offs under competing constraints
    refs: ['https://docs.claude.com/en/docs/agents-and-tools/tool-use/overview'],
  },
]
```

Rules (the content tests enforce the mechanical ones):

1. **Scenario stems**: 60–150 words; a named (fictional) organization, the current design, what's going wrong or
   what's needed, and at least one explicit constraint. End with a clear ask: "Which approach BEST…", "What should
   the architect do FIRST?", "Which TWO changes…".
2. **Single** = 4 options (A–D), exactly one correct. The real exam is scenario-based multiple choice only, and
   mock exams draw only single items. **Multi** items (practice-only) = 5 options (A–E), stem contains
   `(Choose TWO.)` (or THREE), `selectCount` matches the number of correct options. About 25% of items are multi.
3. **Options are shuffled at display time**: never write "all/none of the above", never refer to another option by
   letter in `text` or `why`.
4. **Distractors must be plausible** — each should embody a real trap (detective-instead-of-preventive, prompt-only
   rule, bigger model, over-engineering, premature optimization, wrong layer, ignoring the binding constraint).
   **Tag every distractor** with `trap: '<id>'`, the one trap from `src/content/traps.ts` it primarily embodies
   (use its `why` as the evidence; never tag a correct option). The tags drive Trap Radar, which tells learners
   which reasoning pattern they keep falling for, so pick the most specific fitting trap.
   **No cues** (the content tests enforce the measurable ones):
   - Each correct option is 0.8–1.2× the mean distractor length. Across a domain the key must not be predictably the
     longest, the second-longest or the shortest, and in multi items the keys must not be the k longest.
   - Spread the key across positions A–D and vary multi key pairs (options are shuffled, but exports are not).
   - Don't put absolutes ("always", "never", "forever") only in distractors, or best-practice vocabulary (eval,
     trace, scoped, validate) only in keys. Give distractors the same vocabulary used at the wrong time or layer.
   - Don't echo stem wording only in the key, and don't name the principle being tested ("enforce…") in the key.
   - No strawmen: every distractor is something a competent but hurried architect might pick.
   - Include counter-items where the usual trap is right (a bigger model after traces rule out retrieval and
     prompt; a prompt fix for a low-stakes issue; a detective control for a low-impact reversible action), so no
     option type can be eliminated on sight.
5. **Every option has a `why`** (1–3 sentences) explaining why it is right or wrong *for this scenario*.
6. `takeaway`: one sentence stating the principle tested.
7. **Accuracy**: scope claims to the models they apply to ("Claude 4.6 and later"), never "current models". Product facts (API parameters, cache rules, model tiers, Claude Code settings/hooks/permission
   modes, MCP, Agent SDK, Bedrock/Vertex/Foundry) must match current official docs. When unsure of a specific number
   or name, test the principle instead. Never invent features.
8. `refs`: only official URLs you are confident exist, using canonical (non-redirecting) paths:
   platform.claude.com/docs/en/…, code.claude.com/docs/en/…, modelcontextprotocol.io/specification/latest/…,
   anthropic.com/engineering, anthropic.com/news. Omit rather than guess.
9. **Original content only.** Do not copy questions from third-party prep sites.
10. Spread items evenly across the domain's skills, vary difficulty (≈30% 1, 45% 2, 25% 3), vary industries.

## Lessons — `src/content/<exam>/lessons/<skillId>.md` (e.g. `ccarp/lessons/d3.1.md`)

600–1,000 words of dense, exam-focused notes using this structure:

```md
# <Skill name>

> **What the exam tests:** one or two sentences.

## Key concepts
## Decision rules
(a table: situation → choose → why)
## Exam traps
(bullets: the tempting wrong answer and why it's wrong)
## Worked scenario
(short scenario + reasoning to the answer; must NOT reuse a bank question's scenario, numbers or decision)
## Check yourself
(3 short recall prompts, answers in <details><summary>Answer</summary>…</details>; don't mirror bank questions)
## Official references
(links)
```

## Flashcards — `src/content/<exam>/flashcards/dN.ts`

```ts
{ id: 'd3-f001', domain: 'd3', skill: 'd3.1', front: 'Question or cue', back: 'Concise answer (1–3 sentences)' }
```

At least 4 per skill: decision rules, definitions, key facts, and "when would you NOT use X".

## Labs — `src/content/<exam>/labs/<id>.md` + metadata in `src/content/<exam>/labs/index.ts`

Each lab: goal, prerequisites (with pinned major versions, a "tested with" line and a rough cost estimate), numbered steps with code snippets, "What to observe", and a final `## Checklist`
section of `- [ ] ` items (≥4) that the site renders as persistent checkboxes.

---

# CCAR-F (Foundations): additional rules

**Source of truth:** the official *CCAR-F Exam Guide v1.0 (July 2026)*. Its extracted text is in
[`docs/ccarf-exam-guide-notes.md`](ccarf-exam-guide-notes.md). Read the whole section for your domain:
task statements, the "Knowledge of" and "Skills in" bullets, the scenario descriptions, the technologies
appendix, and the in-scope and out-of-scope lists.

## How CCAR-F differs from CCAR-P

- 60 items. Both **multiple-choice and multiple-response** items count, and each item says how many answers
  to select. Mocks include multi items, so they must be exam-quality.
- Every item belongs to one of **6 scenarios**, and 4 are drawn per exam. The scenario brief is shown with the
  item, so the stem should not restate it. The stem adds the specific situation: what the logs show, what
  happened, the constraint, and the ask.
- The exam tests **practitioner judgment about Claude Code, the Agent SDK, the Claude API and MCP**, not
  enterprise governance. The recurring decision patterns in the guide's samples:
  - Code (hooks, prerequisite gates) enforces anything that must always happen; prompts can't guarantee it.
  - Find the root cause from the evidence given (for example, the coordinator's decomposition was too
    narrow), and don't blame the downstream components that worked.
  - The proportionate first step usually wins: better tool descriptions, explicit criteria plus few-shot
    examples. Over-engineering loses: a routing classifier, a separate ML model, consolidating tools.
  - Self-reported confidence and sentiment are poor escalation signals.
  - Return structured error context, never a generic status. Don't silently return an empty success, and
    don't fail the whole workflow.
  - Give each agent the least tools it needs, with narrow cross-role tools for frequent needs.
  - Shared configuration goes in project scope; user scope is personal.
  - Batches suit latency-tolerant work only.
  - Attention dilution needs multi-pass review; a bigger context window doesn't fix it.
  - Use an independent reviewer instance rather than self-review.
  - Use nullable fields so the model doesn't fabricate values to fill required ones.
  - Retry with the specific error; retrying is useless when the source lacks the information.

## Item rules (enforced by `content.test.ts` where measurable)

1. `scenario: 's1'…'s6'` is required, and the item's domain must be one of that scenario's primary domains:

   | Scenario | Title | Primary domains |
   |---|---|---|
   | s1 | Customer Support Resolution Agent | f1, f2, f5 |
   | s2 | Code Generation with Claude Code | f3, f5 |
   | s3 | Multi-Agent Research System | f1, f2, f5 |
   | s4 | Developer Productivity with Claude | f1, f2, f3 |
   | s5 | Claude Code for Continuous Integration | f3, f4 |
   | s6 | Structured Data Extraction | f4, f5 |

   Target allocation: f1 → s1 ≈20, s3 ≈24, s4 ≈12. f2 → s1 ≈14, s3 ≈10, s4 ≈16. f3 → s2 ≈18, s4 ≈8, s5 ≈16.
   f4 → s5 ≈20, s6 ≈22. f5 → s1 ≈6, s2 ≈14, s3 ≈6, s6 ≈10. Every scenario needs at least 30 items in total.
2. `objectives: number[]` is required. The numbers are indexes into the skill's `objectives` in
   `ccarf/blueprint.ts`. Tag only what the item really tests. **Every objective of every skill must be tested
   by at least one question.**
3. Minimum questions per skill: f1 and f2 ≥ 8, f3 and f4 ≥ 7, f5 ≥ 6. Domain totals: f1 56, f2 40, f3 42,
   f4 42, f5 36. At least 20% (aim for about 25%) multi-response, with `(Choose TWO.)` or `(Choose THREE.)`.
   Each difficulty level (1/2/3) must be at least 15% of a domain's items (aim for about 30/45/25).
4. Stems are 50–130 words, written in the second person ("Your agent…", "Your team…"), usually with concrete
   evidence: log lines, percentages, error output, a config snippet. End with a clear ask ("What is the most
   effective first step?", "Which change BEST…", "Where should…"). Pure recall is fine only for facts the guide
   explicitly tests (`-p`, `.mcp.json` vs `~/.claude.json`, `tool_choice` values, Grep vs Glob). Even then,
   frame it as a situation.
5. **Originality.** Never reuse the situation, numbers or decision of the guide's 12 sample questions. The
   tests ban distinctive phrases from them. Do not copy from third-party prep sites. Use our own tool names
   and organisations beyond the scenario's canonical tools (`get_customer`, `lookup_order`, `process_refund`,
   `escalate_to_human` in s1 may be used).
6. Refs: only canonical official URLs (platform.claude.com/docs/en/…, code.claude.com/docs/en/…,
   modelcontextprotocol.io/…, www.anthropic.com/engineering|research|news/…). The tests reject other
   hosts. Agent SDK pages now live at `https://code.claude.com/docs/en/agent-sdk/<page>`.
7. Flashcards: at least 5 per skill, tagged with `objectives`, and at least one "when would you NOT use X" card
   per skill.
8. Lessons (`ccarf/lessons/fN.M.md`, 700–1,100 words) follow the lesson template, with an extra
   `## How it shows up in the scenarios` section before `## Check yourself`. That section names which of the 6
   scenarios exercise the skill and what the typical item looks like. Cover every objective of the skill. The
   worked scenario must not reuse a bank item or an official sample.

## Facts checked against current docs (2026-12-23); keep content consistent with these

Where the guide's wording and the current product differ, **teach the guide's concept, add the current name
or nuance, and never let an item's key depend on the difference.**

| Topic | Current docs | How to handle |
|---|---|---|
| Subagent tool | Called **`Agent`** now; `Task` still works as an alias. SDK examples list `"Agent"` in `allowedTools`. | Write "the Task (Agent) tool". Don't make a key hinge on which name is required in allowedTools. |
| Subagent context | Each subagent starts a fresh conversation (unless it is a fork). It does not get the parent's history; pass everything in the prompt. Subagents can nest. Several can run concurrently. | Guide-aligned. |
| AgentDefinition | `description`, `prompt` (required), `tools`, `disallowedTools`, `model`, `skills`, `mcpServers`, `maxTurns`, … | Guide-aligned. |
| Sessions | CLI `--resume` / `-r` takes a session **ID or name**. `--name`/`-n` and `/rename` name sessions. `--continue` / `-c` resumes the most recent. `--fork-session` (with resume or continue) creates a new session ID. SDK: `resume`, `forkSession` (TS) / `fork_session` (Python). | Guide-aligned. |
| Hooks | `PreToolUse` can return `permissionDecision: "deny"` with a reason, which blocks the call. `PostToolUse` can replace the result with `updatedToolOutput` (built-in and MCP tools) or append `additionalContext`. | Use these names in lessons and labs. |
| Custom commands | Commands have been **merged into skills**. `.claude/commands/*.md` still works (older format). Personal skills are in `~/.claude/skills/`. `~/.claude/commands/` is not documented any more. | Put team-shared items in `.claude/commands/` or `.claude/skills/`. For personal items prefer `~/.claude/skills/`, and don't build a key on `~/.claude/commands/`. |
| Skill frontmatter | `context: fork` runs the skill in a forked subagent. `agent` picks the subagent type. `argument-hint` shows hint text for arguments. `disable-model-invocation`. **`allowed-tools` pre-approves the listed tools (no permission prompt); it does not remove other tools. `disallowed-tools` removes tools.** | Never claim `allowed-tools` blocks other tools. |
| CLAUDE.md | Managed policy, user `~/.claude/CLAUDE.md`, project `./CLAUDE.md` or `./.claude/CLAUDE.md`, personal `./CLAUDE.local.md` (gitignored). Subdirectory CLAUDE.md files load when Claude works with files in that directory. `@path` imports nest at most 4 hops deep. `.claude/rules/*.md` take an optional `paths:` frontmatter of globs. `/memory` opens and edits the loaded memory files. | Guide-aligned. |
| CLI | `-p`/`--print` non-interactive. `--output-format text|json|stream-json`. `--json-schema '<schema>'` returns validated JSON in `structured_output` (print mode only). `--allowedTools`, `--max-turns`, `--permission-mode plan`. `/compact [instructions]`. | Guide-aligned. |
| Tool availability | Glob and Grep are not in Claude Code's default tool set on macOS, Linux and WSL. Agent SDK subagents run in the background by default. Launching a subagent is not itself a permission prompt. `MAX_MCP_OUTPUT_TOKENS` caps MCP tool output. | Don't build a key on these details. |
| Plan mode / Explore | Plan mode is entered with `--permission-mode plan`, the Shift+Tab mode cycle, or `/plan`. Built-in **Explore** subagent: fast codebase search and analysis; has no Edit or Write tools. | Guide-aligned. |
| MCP config | Scopes: local (the default, private to you in this project), project (`.mcp.json`, shared, approved on first use), user (`~/.claude.json`, all your projects). `.mcp.json` supports `${VAR}` and `${VAR:-default}`. Tools from all connected servers are available together. | The guide simplifies to project vs user; that's fine. |
| `tool_choice` | `auto`, `any`, `tool` (named), `none`. Forced choices (`any` or `tool`) error with manual extended thinking. **Some newer models reject `any` and `tool` outright** (400): Opus 5.5/5.6, Sonnet 5.5/5.6, Fable 5.1/5.2 and Mythos 5.1/5.2. Fable 5 and Mythos 5 still accept them. | Teach the guide's semantics. Never imply forced tool choice works on every model; scope it ("on models that support forced tool choice") or test the concept. |
| Structured output | Tool use with a JSON schema is the guide's method. The API now also has **structured outputs**: JSON outputs (`output_config.format`) and **strict tool use**, which guarantees tool inputs validate. Semantic errors still need validation. | Keys follow the guide (schema via tool use; validate semantics in code). Lessons mention strict tool use and structured outputs as the current mechanisms. |
| Batches | 50% of standard prices. Most batches finish in under 1 hour, and results are available once all requests finish or after 24 hours. No latency SLA. `custom_id` matches 1–64 `[a-zA-Z0-9_-]`. Max 100,000 requests or 256 MB. Results are kept 29 days and are not guaranteed to be in order. | Guide-aligned. |
| stop_reason | `end_turn`, `tool_use`, `max_tokens`, `stop_sequence`, `pause_turn`, `refusal`, `model_context_window_exceeded` (+ newer ones). | Lessons may mention that loops must also handle `max_tokens`, `pause_turn` and `refusal`. Keys about loop control follow the guide. |
| MCP errors / resources | Tool execution errors come back in the result with `isError: true`; protocol errors are JSON-RPC errors. Resources are application-driven and identified by URI. | Guide-aligned. |

Out of scope for CCAR-F items (from the guide): fine-tuning, auth/billing/account management, hosting MCP
servers, model internals, RLHF/CAI, embeddings and vector DB internals, computer use, vision, streaming/SSE,
rate limits and pricing calculations, OAuth/key rotation, cloud-provider configuration, benchmarking, prompt
caching details, and tokenization.
