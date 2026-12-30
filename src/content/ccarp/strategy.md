# Exam strategy

CCAR-P is a **judgment exam**. It rarely asks you to recall an API parameter. Instead it puts you in a
customer engagement and asks what a senior architect should do. Each item hinges on a **binding constraint**,
and there are only a handful of patterns to recognise.

## The exam at a glance (guide v1.1, from 7 Dec 2026)

> **Where these facts come from.** Item count, format, time, passing score, score report, delivery, the closed-book rule, fee, retake waits, validity and the absence of a formal prerequisite are confirmed on the official Anthropic Partner Academy certification FAQ and policies pages. The domain weights, the 39 skills, the v1.1 changes and the recommended background come from third-party summaries of exam guide v1.1, which agree with each other; check them against the official exam guide on the Partner Academy.

| | |
|---|---|
| Items | 70 (60 scored + 10 unscored trial items you cannot identify) |
| Time | 120 minutes, about **1 min 43 s per item** |
| Item types | Scenario-based **multiple choice only** (official FAQ). This site also has some "Choose TWO" items for practice; they are excluded from mock exams. |
| Passing score | 720 on a 100–1,000 scaled score. This is not "72%": scaled scoring equates results across exam forms of slightly different difficulty. |
| Score report | Pass/fail, scaled score, and % correct in each exam section |
| Delivery | Pearson VUE, online proctored or test centre. Closed book, no AI tools. |
| Fee / validity | US$175 · valid 12 months · free open-book online renewal assessment |
| Retakes | Waits of 14 / 30 / 90 days after successive failures. Max 4 attempts in a rolling 12 months. |
| Recommended background | Third-party summaries report 3+ yrs of systems architecture and 6+ months of hands-on production work with Claude. Officially there is no formal prerequisite; Architect – Foundations (CCAR-F) is the natural place to start but not required. |

### Domain weights: where the points are

| Domain | Weight | ≈ items of 60 scored |
|---|---|---|
| D3 Integration | **21%** | 12 |
| D1 Solution Design and Architecture | 18% | 11 |
| D4 Evaluation, Testing, and Optimization | 17% | 10 |
| D5 Governance, Safety, and Risk Management | 16% | 10 |
| D2 Claude Models, Prompting, and Context Engineering | 13% | 8 |
| D7 Developer Productivity and Operational Enablement | 8% | 5 |
| D6 Stakeholder Communication and Lifecycle Management | 7% | 4 |

D3 + D1 + D4 + D5 make up **72%** of the exam, so spend your time there first.

### What changed in v1.1 (if you studied from older material)

As reported by the third-party summaries:

- 63 → **70 items** (10 unscored), same 120 minutes, so pacing is tighter.
- Stakeholder & Lifecycle dropped from 14% → **7%**. Integration rose to 21% and Governance to 16%.
- Content is now named explicitly: deployment surfaces (**Claude API, Amazon Bedrock, Google Vertex AI, Microsoft Foundry**), agent runtimes (**Agent SDK, Managed Agents**), the context lifecycle (**context editing, memory tool, compaction**, reasoning effort), production reliability (**rate limits, backoff, idempotency, fallback**), **model version migration**, **LLM-as-judge bias**, **prompt injection** through tools, MCP, and third-party Skills, and Claude Code at scale (**plugins, marketplaces, managed settings, permission modes**).
- Named regulations (GDPR/HIPAA/FedRAMP) are gone. Compliance is now tested through **controls**: residency, retention, redaction, audit logging, and tenant isolation.

## How to read a scenario (30-second method)

1. **Read the last sentence first.** Is it asking for the BEST, the FIRST step, the MOST cost-effective, or TWO changes? "FIRST" questions usually want diagnosis or measurement before any change.
2. **Underline the binding constraint.** Look for *must*, *cannot*, *regulated*, *within the EU*, *irreversible*, *under 2 s*, *budget*, *no new infrastructure*, *small team*. The right answer satisfies it. Distractors often solve a different problem well.
3. **Name the failure layer** before you look at the options: retrieval, prompt, tool, model, orchestration, permissions, or process?
4. **Eliminate the distractors you recognise** (see below), then choose between the remaining two by asking: *which is simpler, enforced, and measurable?*
5. **Judge each option on its own merits** (true or false against the scenario) before comparing them. On this site's practice-only "Choose TWO" items, also check that you picked exactly the number asked for.

## Distractor patterns to recognise

| Pattern | What it looks like | Why it's usually wrong |
|---|---|---|
| **Bigger model** | "Upgrade to the most capable model" | Doesn't fix retrieval, permission, or prompt defects, and adds cost and latency. It's right only when traces show the task really is beyond the current tier. |
| **More context / tokens** | "Increase max_tokens / context window" | Doesn't fix missing or irrelevant context. Can make lost-in-the-middle worse. Right only for truncation (`stop_reason: max_tokens`). |
| **Prompt-only control** | "Add an instruction telling Claude never to…" | Advisory, not enforced. When the consequence matters, use permissions, hooks, tool removal, schema validation, or code. |
| **Detective instead of preventive** | "Log all calls and review weekly" | Logging is necessary but doesn't *reduce* the risk the question asks about. |
| **Compensating instead of removing** | "Keep the tool but require confirmation" | If the role never needs the capability, least privilege says to remove it. |
| **Over-engineering** | Multi-agent, fine-tuning, a custom platform | Choose the simplest pattern that meets the requirement. Agents and multi-agent systems cost more tokens and are harder to evaluate. |
| **Fix before diagnosing** | Change the model or prompt right after a failure report | Look at traces and evals first, and isolate the root cause. |
| **Unsupportable promise** | "Guarantee 100% accuracy / zero hallucinations" | Probabilistic systems need measurable targets, fallbacks, and human review instead. |
| **Single-run comparison** | "Ran each prompt once, B scored higher, ship B" | Run-to-run variance. Use repeated runs on a frozen dataset. |
| **Approve everything** | Human approval on every tool call | Causes approval fatigue. Put checkpoints only on irreversible or high-impact actions. |
| **Solving the wrong constraint** | A great latency fix when the constraint is data residency | Re-read the constraint. |

## Principles that answer most questions

- **Enforce, don't request.** Use deterministic controls (permissions, allow-lists, hooks, scoped credentials, schema validation) for anything with real consequences.
- **Least privilege** for tools, data, credentials, and agents. Split read from write. Act as the end user where possible.
- **Simplest architecture that works.** Go from a single call, to a workflow, to an agent, to multi-agent only when the need is proven.
- **Measure, then change.** Use evals derived from the business process, repeated runs, and traces. Change one variable at a time.
- **Design for failure.** Use retries with backoff and jitter, idempotency keys, timeouts, fallbacks, and graceful degradation with escalation.
- **Context is a budget.** Load progressively (tool search, Skills), cache stable prefixes, and clear or compact stale context.
- **Treat untrusted content as untrusted.** Retrieved documents, tool results, MCP responses, and third-party Skills can carry injected instructions, so limit what the agent can do after reading them.
- **People own outcomes.** Humans approve irreversible actions and are accountable for merged AI-generated code. Record decisions in ADRs.

## Time management

- Budget **about 94 s per item** (110 minutes for 70 items), which leaves 10 minutes for flagged items. At the 60-minute mark you should be around item 38.
- If you're stuck after about 90 seconds, **pick your best guess, flag it, and move on**. Blank answers score zero, so always answer.
- On review, change an answer when you can name the clue you missed. Research on answer-changing finds that reasoned changes go from wrong to right more often than the reverse, so don't cling to a first instinct you can no longer defend.
- You won't know which 10 items are unscored, so treat every item as if it counts.

## 4-week study plan (≈1–1.5 h/day)

| Week | Focus | Daily routine |
|---|---|---|
| **0 (day 1)** | Diagnostic | Take a *Quick check* mock exam cold. Note your weakest domains. Set your exam date on the dashboard. |
| **1** | D3 Integration · D1 Design | Read 2 lessons → drill each skill → 10 min Review queue. Labs: *MCP server*, *Agent SDK orchestrator*. |
| **2** | D4 Evaluation · D5 Governance | Same routine. Labs: *Eval harness*, *Prompt-injection red team*. Half mock exam at the weekend. |
| **3** | D2 Models & Context · D7 Dev Productivity · D6 Lifecycle | Same routine. Labs: *Prompt caching*, *Claude Code guardrails*, *Plugin packaging*. Full mock exam at the weekend. |
| **4** | Consolidation | *Mixed* practice (interleaved) on missed items only. Two full mock exams under exam conditions. Reread lessons for any domain below 75%. Book the exam when you score **800+ twice in a row**. |

> **Mock scores overstate readiness once you've practised the same questions.** The mock exam prefers questions you haven't answered yet, but by week 4 you will have seen most of the bank. Treat a mock score on familiar items as an upper bound, and weight your first-attempt accuracy in practice more heavily.

### Why this method works

- **Retrieval practice.** Testing yourself beats rereading. Every lesson is followed by a drill.
- **Spaced repetition.** Missed and unsure items come back at growing intervals until you know them.
- **Interleaving.** Mixed practice makes you identify *which* domain and principle applies, which is exactly what scenario items demand.
- **Elaboration.** Read the explanation for *every* option, including the ones you didn't choose. The "why it's wrong" is where the exam's distractor patterns live.
- **Confidence calibration.** If you got it right but weren't sure, you don't know it yet. Mark it *not sure*.

## Official resources

- [Anthropic Academy](https://anthropic.skilljar.com/) (free): *Building with the Claude API*, *Introduction to Model Context Protocol*, *MCP: Advanced Topics*, *Claude Code in Action*, *Introduction to Agent Skills*, *Introduction to Subagents*, and the courses on Claude with Amazon Bedrock and Google Vertex AI.
- [Claude Developer Platform docs](https://platform.claude.com/docs/en/home): tool use, prompt caching, extended thinking, context management, batches, and the platforms.
- [Claude Code docs](https://code.claude.com/docs/en/overview): settings, permissions, hooks, plugins, and the Agent SDK.
- [Building effective agents](https://www.anthropic.com/research/building-effective-agents) and [Effective context engineering for AI agents](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents).
- The official **exam guide** (with sample questions) on the [Claude Partner Network academy](https://anthropic-partners.skilljar.com/). Registration requires a partner-organisation account.
