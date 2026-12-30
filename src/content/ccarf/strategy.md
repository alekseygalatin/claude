# CCAR-F exam strategy

Claude Certified Architect – Foundations (CCAR-F) tests **judgment in a production setting**. Each item puts you inside a system built with the Claude API, the Agent SDK, Claude Code or MCP, shows evidence of a problem, and asks what an architect should do. Most items turn on one fact in the stem; this page is about finding it quickly.

## The exam at a glance (exam guide v1.0, effective July 2026)

| | |
|---|---|
| Items | 60, each tied to a scenario |
| Item types | Multiple choice and multiple response. Each item says how many options to select. |
| Structure | 4 scenarios, drawn at random from a published bank of 6 |
| Time | 120 minutes: **2 minutes per item**. If the items split evenly across the four scenarios, that's about **30 minutes per scenario** (the guide doesn't give a per-scenario count). |
| Passing score | 720 on a scaled range of 100–1,000. Criterion-referenced, so you're measured against a fixed standard, not other candidates. 720 is not "72%". |
| Score report | Pass/fail, scaled score, and percent correct per domain. The domain percentages are for feedback only; pass/fail comes from the total scaled score. |
| Fee | US$125 per attempt (partner-tier discounts show at checkout) |
| Delivery | Pearson VUE, online proctored or at a test centre. Closed book: no notes, second monitor or other people. |
| Rescheduling | Up to 24 hours before the appointment; later changes or a no-show forfeit the fee |
| Retakes | Wait 14 days after a first failure, 30 after a second, 90 after a third. At most 4 attempts in a rolling 12 months. |
| Validity | 12 months. On-time renewal is a free, non-proctored assessment on the Partner Academy. If the credential lapses, you retake the full exam at the full fee. |

### Where the points are

| Domain | Weight | ≈ items of 60 |
|---|---|---|
| F1 Agentic Architecture & Orchestration | **27%** | 16 |
| F3 Claude Code Configuration & Workflows | 20% | 12 |
| F4 Prompt Engineering & Structured Output | 20% | 12 |
| F2 Tool Design & MCP Integration | 18% | 11 |
| F5 Context Management & Reliability | 15% | 9 |

The six scenarios are a customer support resolution agent, code generation with Claude Code, a multi-agent research system, developer productivity with Claude, Claude Code for continuous integration, and structured data extraction. You get four, so prepare for all six; each draws on two or three domains.

## How to read a scenario item

Read every stem in the same three passes.

1. **Evidence.** What has been observed: logs, a metric, a failure rate, a symptom? The evidence tells you the *root cause*. A stem that says the model *sometimes* skips a step points to a prompt-only control in a place where a guarantee is needed. A stem where a subagent *lacks information the coordinator had* points to context passing, not to the subagent's prompt.
2. **Constraint.** What can't change, or what matters most? Watch for "must never", "regulatory", "developers are waiting", "overnight is fine", "without adding latency", "minimal change", "the team shares this repository". The constraint usually rules out two options straight away.
3. **The ask.** Read the final question twice; the same scenario can ask very different things:
   - **"First step" / "first thing to do"**: the cheapest action that confirms or fixes the root cause, often a measurement or a targeted change. Not the full redesign.
   - **"Most effective"**: the option that fixes the cause with the right *strength* of control, even if it costs more effort.
   - **"Root cause" / "most likely explanation"**: diagnosis only. Ignore options that are fixes.
   - **"Best approach given…"**: the constraint decides it.

A good distractor is a real technique that solves a *different* problem from the one the evidence shows.

## Decision principles

Learn the right-hand column too: the same distractors keep coming back.

| Situation in the stem | Answer pattern | Typical distractors |
|---|---|---|
| A business rule *must* hold every time (identity check before refund, amount limit, ordering of tool calls) | Enforce it in code: a `PreToolUse` hook, a gate in the tool, or a programmatic prerequisite | Stronger system-prompt wording, few-shot examples, a "self-check" step |
| The model picks the wrong one of two similar tools | Rewrite the tool descriptions: purpose, inputs, when to use it, how it differs from the neighbour; rename or split overlapping tools | Adding a routing classifier first, few-shot only, fewer tools in total |
| Escalation is too frequent or too rare | Explicit escalation criteria with examples in the prompt; honour a customer's explicit request for a human immediately | Sentiment scores, model self-rated confidence, escalating on any negative word |
| A tool fails | Structured error: category (transient, validation, permission, business), whether it's retryable, what was tried, any partial results | Empty result presented as success, generic "operation failed", retrying everything |
| A subagent misses facts the coordinator had | Pass the facts explicitly in the subagent prompt, in a structured form with sources | Assuming subagents inherit the parent's history, giving the subagent more tools |
| Independent research subtasks | Spawn subagents in parallel (several Task/Agent calls in one response); scope each one's tools | Sequential spawning "for safety", one agent doing everything, giving every agent every tool |
| Output must be parseable JSON | Schema-enforced output: strict tool use or JSON outputs; validate the semantics in code, then retry with the specific error | "Respond only in JSON" in the prompt, regex repair of the text |
| Validation keeps failing on a field | Retry only when the information exists in the source; make the field nullable when it can be absent | Retrying until it passes, which invites fabrication |
| Many documents, no one waiting | Message Batches API: 50% cost, up to 24 hours, match results by `custom_id`, resubmit only the failures | Batches for blocking pre-merge checks; assuming results arrive in order |
| Team-wide Claude Code behaviour | Project `CLAUDE.md`, `.claude/rules` with `paths`, `.claude/skills`, `.mcp.json` in version control; credentials from environment variables | User-level `~/.claude` files, a personal `CLAUDE.local.md`, secrets committed in `.mcp.json` |
| Large, unfamiliar or ambiguous change | Plan mode or an Explore subagent first, then implement | Direct execution on a multi-file change; plan mode for a one-line fix |
| Review in CI | `claude -p` with `--output-format json --json-schema`; explicit criteria; per-file passes plus a cross-file pass; an independent reviewer | Self-review by the same session, "be conservative", one huge pass over every file |
| Long conversation loses exact facts | A persistent case-facts block outside the summarised history; trim verbose tool output | Bigger context window, summarising more often |
| Large exploration of a codebase | Scratchpad file, subagents for verbose discovery, `/compact`, a fresh session with a summary when results are stale | Reading every file into the main context, resuming a session whose files changed without saying what changed |
| Confidence routing for human review | Calibrate field-level confidence against a labelled sample; check accuracy per document type, not just overall | Trusting a single overall accuracy figure, the model's self-reported confidence without calibration |

Two general rules sit behind the table. First, **match the strength of the control to the cost of failure**: prompts shape behaviour, code guarantees it. Second, **fix the cause the evidence shows**: if the stem shows a description problem, a better model, more tools or a bigger context window is a distractor.

## Multiple-response items

Each multiple-response item tells you how many options to choose ("Choose TWO"). The guide doesn't describe partial credit, so **assume all-or-nothing**: one wrong pick loses the whole item.

- **Judge each option on its own**: is it true, and does it address this stem's evidence? Mark each yes, no or unsure before comparing.
- **Use the stated count.** If you have three "yes" options for a "Choose TWO", one of them fails the constraint or answers a different problem. Look for that one. If you have only one, re-read the "no" options for one that is a valid second control (for example, a hook *and* a clearer tool description).
- **Watch for overlap.** Two options describing the same fix rarely both belong; the pair is usually one fix plus one complementary step.
- **Select exactly the stated count.** Check it before moving on.

## Pacing

- **2 minutes per item.** If the scenarios have roughly equal item counts, check the clock at the end of each one: about 30, 60 and 90 minutes. Otherwise pace by item number: item 15 at 30 minutes, 30 at 60, 45 at 90.
- **Read the scenario intro carefully once.** Its tools, models and targets apply to every item in that scenario.
- **Flag and move on** after about 2.5 minutes on one item. Choose your best answer before you flag it, so nothing is blank if you run out of time. The guide mentions no penalty for wrong answers, so answer every item.
- **Leave 10–15 minutes** at the end for flagged items. When you come back, re-read the ask, not the options: most changed answers come from noticing "first" or "most effective" the second time.

## A four-week study plan

About 6–8 hours a week. Use the site's **Study**, **Practice** (which can filter by exam scenario), **Labs**, **Review** (spaced flashcards and missed questions) and **Mock exam** pages.

| Week | Focus | What to do |
|---|---|---|
| 1 | F1 and F2 (45% of the exam) | Read the Study lessons for every F1 and F2 skill. Do the *support agent escalation* and *research coordinator* labs. Practise the customer support and multi-agent research scenarios. Add every missed question to Review. |
| 2 | F3 and F4 | Study the F3 and F4 lessons. Do the *Claude Code team config*, *extraction pipeline* and *CI review* labs. Practise the code generation, developer productivity, CI and data extraction scenarios. |
| 3 | F5, then weak spots | Study F5 and do the *context and sessions* lab. Take your **first mock exam**, then read its per-domain results like a score report: re-study the lowest domain and drill its scenarios. Do flashcards daily. |
| 4 | Exam conditions | **Two more mocks**, timed to 120 minutes, with flagging. After each, write one line per missed item: which word in the stem you missed, or which principle you applied wrongly. Re-read the decision table above. Rest the day before. |

Aim for steady per-domain mock scores of 80% or more on questions you haven't seen before; repeats overstate readiness.

## Terminology you'll see vs current product names

> **The exam guide predates some product changes.** Expect its terms in the stems and answer with the concept.
>
> - **Task tool → Agent tool.** The guide says subagents are spawned with the "Task tool" and that a coordinator's `allowedTools` must include "Task". Current Claude Code and the Agent SDK call it the **Agent** tool; "Task" still works as an alias. Don't confuse it with the `TaskCreate`/`TaskGet` task-list tools. Subagents still start with a fresh context, without the parent's history.
> - **Slash commands → skills.** The guide treats `.claude/commands/` (project) and `~/.claude/commands/` (personal) as their own feature. Custom commands have since been merged into skills: command files still work, and `.claude/skills/<name>/SKILL.md` is the current format with the same frontmatter plus supporting files.
> - **`allowed-tools` in skill frontmatter.** The guide describes it as *restricting* tool access during a skill. In current Claude Code it **pre-approves** the listed tools (no permission prompt) and does not remove other tools; `disallowed-tools` is the field that restricts. If an item asks how to limit a skill to read-only tools, the guide's intended answer is `allowed-tools`; in practice you'd add `disallowed-tools` or run the skill in a forked, scoped subagent.
> - **Structured output.** The guide teaches "tool use with a JSON schema" and `tool_choice` (`auto`, `any`, or a forced tool). That's still valid. The API now also has **strict tool use** (`strict: true`) and **JSON outputs** (`output_config.format`), which constrain output to the schema. Some current models (for example Opus 5.5/5.6 and Sonnet 5.5/5.6) return a 400 error for `tool_choice` `any` or a forced tool; there, keep `auto`, use strict tools and check that the response contains a `tool_use` block, or use JSON outputs when you only need a fixed JSON shape. In Claude Code, `--json-schema` puts the result in a `structured_output` field.

## Official resources

- The **CCAR-F exam guide** (PDF) and registration on the [Anthropic Partner Academy](https://anthropic-partners.skilljar.com/), plus the [certification FAQ](https://anthropic-partners.skilljar.com/page/faq-certifications)
- Claude Code: [overview](https://code.claude.com/docs/en/overview), [memory and CLAUDE.md](https://code.claude.com/docs/en/memory), [skills](https://code.claude.com/docs/en/skills), [subagents](https://code.claude.com/docs/en/sub-agents), [hooks](https://code.claude.com/docs/en/hooks), [MCP](https://code.claude.com/docs/en/mcp), [running non-interactively](https://code.claude.com/docs/en/headless), [CLI reference](https://code.claude.com/docs/en/cli-reference)
- [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview)
- Claude API: [tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview), [structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs), [batch processing](https://platform.claude.com/docs/en/build-with-claude/batch-processing)
- Anthropic engineering: [Building effective agents](https://www.anthropic.com/research/building-effective-agents), [Writing effective tools for agents](https://www.anthropic.com/research/writing-tools-for-agents), [How we built our multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system)

Everything on this page is original study material. It is not affiliated with Anthropic and contains no real exam items.
