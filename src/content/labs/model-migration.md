# Lab: Migrate between model versions with evidence, then write the decision down

**Goal:** run the same eval against a pinned current model and a candidate model with repeated runs, compare quality, latency and cost with uncertainty, check for request-shape breaking changes, and record the go/no-go decision as an ADR with rollback and revisit triggers.

**Skills exercised:** model version migration (d4.7), experimental design for configuration comparison (d4.3), architecture decision records (d6.1).

**Tested with:** Python 3.12, `anthropic` 2.x. Model IDs, prices and per-model parameter rules change; check the [models overview](https://platform.claude.com/docs/en/about-claude/models/overview) and the candidate's migration notes before you run. **Cost:** 100 short calls (10 cases × 5 runs × 2 models), well under US$1 on Sonnet-class models.

## Prerequisites

- Completed the **eval-harness** lab (reuses `cases.py` and the policy prompt), or any eval set with deterministic grading
- Python 3.10+, `pip install "anthropic>=2,<3"`
- `ANTHROPIC_API_KEY` set
- This lab compares `claude-sonnet-5` (current, pinned) with `claude-sonnet-5-5` (candidate). Substitute the pair you actually run.

## Steps

### 1. Read the migration notes before running anything

Newer models can reject request shapes older ones accepted. For example, Claude Sonnet 5.5 returns a 400 for `thinking: {type: "disabled"}` and for forced `tool_choice` (`any`/`tool`), and its effort levels are recalibrated. List every parameter your production request sends and check it against the migration guide. Keep the request **identical** across models except for `model`.

### 2. A model-parameterised runner that records latency and usage

```python
# migrate_eval.py
import json, statistics, time, random
from concurrent.futures import ThreadPoolExecutor
import anthropic
from cases import CASES
from sut import SCHEMA, VARIANTS   # from the eval-harness lab

client = anthropic.Anthropic()
CURRENT, CANDIDATE = "claude-sonnet-5", "claude-sonnet-5-5"
PRICES = {  # $ per million tokens (input, output) — copy from the pricing page
    "claude-sonnet-5": (2.00, 10.00),
    "claude-sonnet-5-5": (2.00, 10.00),
}
RUNS = 5

def one(model: str, case: dict):
    t0 = time.perf_counter()
    r = client.messages.create(
        model=model,
        max_tokens=2000,
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
        system=VARIANTS["v1"],
        messages=[{"role": "user", "content": f"<request>{case['input']}</request>"}],
    )
    latency = time.perf_counter() - t0
    text = next((b.text for b in r.content if b.type == "text"), None)
    # A refusal or truncation is a wrong answer for grading purposes, not a crash.
    decision = json.loads(text)["decision"] if r.stop_reason == "end_turn" and text else None
    pin, pout = PRICES[model]
    cost = (r.usage.input_tokens * pin + r.usage.output_tokens * pout) / 1e6
    return {"case": case["id"], "ok": decision == case["expected"], "latency": latency,
            "cost": cost, "out_tokens": r.usage.output_tokens}

def evaluate(model: str):
    jobs = [c for c in CASES for _ in range(RUNS)]
    with ThreadPoolExecutor(max_workers=8) as pool:
        return list(pool.map(lambda c: one(model, c), jobs))

def case_acc(rows, case_id):
    return statistics.mean(r["ok"] for r in rows if r["case"] == case_id)

def paired_case_bootstrap(cur, cand, iters: int = 5000, seed: int = 0):
    """95% CI for the accuracy difference, resampling CASES, not individual trials.

    The 5 runs of one case are strongly correlated (a case a model gets wrong, it tends to get wrong
    every time), so the 50 trials are NOT 50 independent observations: the unit is the case, effective
    n is about 10. Both models saw the same cases, so we pair them: one difference per case."""
    ids = [c["id"] for c in CASES]
    d = {cid: case_acc(cand, cid) - case_acc(cur, cid) for cid in ids}
    rng = random.Random(seed)
    diffs = sorted(statistics.mean(d[c] for c in rng.choices(ids, k=len(ids))) for _ in range(iters))
    return statistics.mean(d.values()), diffs[int(0.025 * iters)], diffs[int(0.975 * iters)]

def summary(name, rows):
    lat = sorted(r["latency"] for r in rows)
    print(f"{name:20} acc={statistics.mean(r['ok'] for r in rows):.3f} "
          f"p50={lat[len(lat)//2]:.2f}s p95={lat[int(0.95*len(lat))]:.2f}s "
          f"cost/req=${statistics.mean(r['cost'] for r in rows):.5f} "
          f"out_tok={statistics.mean(r['out_tokens'] for r in rows):.0f}")

if __name__ == "__main__":
    cur, cand = evaluate(CURRENT), evaluate(CANDIDATE)
    summary(CURRENT, cur); summary(CANDIDATE, cand)
    diff, lo, hi = paired_case_bootstrap(cur, cand)
    print(f"accuracy diff (candidate - current) {diff:+.3f}, paired case-level 95% CI: [{lo:+.3f}, {hi:+.3f}]")
    # Per-case regressions matter more than the average
    for c in CASES:
        a, b = case_acc(cur, c["id"]), case_acc(cand, c["id"])
        if b < a:
            print(f"  REGRESSION {c['id']}: {a:.1f} -> {b:.1f}")
```

### 3. Interpret the numbers

- If the confidence interval for the accuracy difference spans zero, you have **no evidence** of a quality change at this sample size. That is not proof of parity: with about 10 effective observations the interval is wide. Add *cases* (more runs of the same cases add little), or decide whether the whole interval is acceptable — for example, "a drop of more than 5 points is ruled out" (a non-inferiority argument).
- Why not bootstrap the 50 trials directly? Suppose the current model fails one case on all 5 runs and the candidate passes everything. Treating the 50 trials as independent gives a CI that excludes zero; resampling the 10 cases gives one that includes it. The trial-level interval is too narrow because it counts one stubborn case five times.
- The p95 latency here was measured with 8 requests in flight and SDK retries enabled, so it includes client-side queueing and any backoff. Compare the two models under the same load, and measure production-like latency separately.
- Check per-case regressions: a candidate that is better on average but newly fails a compliance-critical case (e.g. `over-500` escalation) may be a no-go.
- Compare output tokens as well as price: different tokenizers and verbosity change real cost per task.
- Re-tune effort for the candidate rather than assuming the old setting transfers.

### 4. Plan the rollout

Even with a green eval: keep the model ID **pinned** in config (from Claude 4.6 on, every model ID is a pinned snapshot; older models also had aliases that moved, and a gateway alias your own platform team repoints moves too), shadow or canary a small share of traffic, watch the same metrics in production, and keep a one-line rollback (revert the pinned ID).

### 5. Write the ADR

```markdown
# ADR-014: Migrate refund-decision service from claude-sonnet-5 to claude-sonnet-5-5

## Status
Proposed — 2026-12-07

## Context
- Current: claude-sonnet-5 (pinned). Candidate: claude-sonnet-5-5.
- Eval: 10 policy cases × 5 runs per model (effective n ≈ 10 cases), deterministic grading, identical request shape and load.
- Breaking-change review: request sends no `thinking` or forced `tool_choice`; no code change required.

## Options considered
1. Stay on claude-sonnet-5.
2. Migrate to claude-sonnet-5-5 via 10% canary, then full rollout.
3. Migrate and lower effort to cut cost.

## Decision
<Option and one-paragraph rationale using the numbers below.>

| Metric | Current | Candidate |
|---|---|---|
| Accuracy (mean over 10 cases × 5 runs) | | |
| Accuracy diff, paired case-level 95% CI | | |
| p95 latency | | |
| Cost per request | | |
| Per-case regressions | | |

## Consequences
- Rollback: revert MODEL_ID in config; no data migration.
- Monitoring: decision mix (approve/deny/escalate), escalation rate, p95 latency, cost/day.

## Revisit triggers
- Escalation rate moves more than 2 points from baseline for 3 days.
- Any compliance-critical eval case fails in the nightly run.
- Current model's retirement date is announced.
```

## What to observe

- A single run of each model can easily show a "difference" that disappears over repeated runs.
- Average accuracy can hide a per-case regression on the case that matters most.
- Latency and output-token profiles can change as much as quality does.
- The ADR captures the evidence, the rollback path and the conditions that would reopen the decision, so the next migration starts from data rather than memory.

## Checklist

- [ ] Reviewed the candidate model's migration notes and confirmed the request shape is valid for both models
- [ ] Ran the same eval with repeated runs on both models with an identical request apart from `model`
- [ ] Reported accuracy with a paired, case-level bootstrap confidence interval (not one that treats repeated runs as independent), per-case regressions, p95 latency under stated load, and cost per request
- [ ] Planned a pinned-ID canary rollout with a one-line rollback
- [ ] Wrote an ADR with context, options, decision, consequences and revisit triggers
