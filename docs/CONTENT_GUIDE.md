# Content authoring guide

All study content lives in `src/content/`. The blueprint (domains, weights, 39 skills, skill ids) is in
`src/content/blueprint.ts` and is the single source of truth for coverage. Types are in `src/content/types.ts`.

Validate your work with:

```bash
npx vitest run src/content -t "d3"     # one domain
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

## Questions — `src/content/questions/dN.ts`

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
      { id: 'A', text: '...', correct: false, why: '...' },
      { id: 'B', text: '...', correct: true,  why: '...' },
      { id: 'C', text: '...', correct: false, why: '...' },
      { id: 'D', text: '...', correct: false, why: '...' },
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

## Lessons — `src/content/lessons/<skillId>.md` (e.g. `d3.1.md`)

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

## Flashcards — `src/content/flashcards/dN.ts`

```ts
{ id: 'd3-f001', domain: 'd3', skill: 'd3.1', front: 'Question or cue', back: 'Concise answer (1–3 sentences)' }
```

At least 4 per skill: decision rules, definitions, key facts, and "when would you NOT use X".

## Labs — `src/content/labs/<id>.md` + metadata in `src/content/labs/index.ts`

Each lab: goal, prerequisites (with pinned major versions, a "tested with" line and a rough cost estimate), numbered steps with code snippets, "What to observe", and a final `## Checklist`
section of `- [ ] ` items (≥4) that the site renders as persistent checkboxes.
