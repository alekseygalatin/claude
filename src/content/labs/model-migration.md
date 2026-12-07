# Lab: Migrate between model versions with evidence, then write the decision down

**Goal:** run the same eval against a pinned current model and a candidate model with repeated runs, compare quality, latency and cost with uncertainty, check for request-shape breaking changes, and record the go/no-go decision as an ADR with rollback and revisit triggers.

**Skills exercised:** model version migration (d4.7), experimental design for configuration comparison (d4.3), architecture decision records (d6.1).

## Prerequisites

- Completed the **eval-harness** lab (reuses `cases.py` and the policy prompt), or any eval set with deterministic grading
- Python 3.10+, `pip install anthropic`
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
    decision = json.loads(next(b.text for b in r.content if b.type == "text"))["decision"]
    pin, pout = PRICES[model]
    cost = (r.usage.input_tokens * pin + r.usage.output_tokens * pout) / 1e6
    return {"case": case["id"], "ok": decision == case["expected"], "latency": latency,
            "cost": cost, "out_tokens": r.usage.output_tokens}

def evaluate(model: str):
    jobs = [c for c in CASES for _ in range(RUNS)]
    with ThreadPoolExecutor(max_workers=8) as pool:
        return list(pool.map(lambda c: one(model, c), jobs))

def bootstrap_diff(a: list[int], b: list[int], iters: int = 5000, seed: int = 0):
    rng = random.Random(seed)
    diffs = sorted(
        statistics.mean(rng.choices(b, k=len(b))) - statistics.mean(rng.choices(a, k=len(a)))
        for _ in range(iters))
    return diffs[int(0.025 * iters)], diffs[int(0.975 * iters)]

def summary(name, rows):
    lat = sorted(r["latency"] for r in rows)
    print(f"{name:20} acc={statistics.mean(r['ok'] for r in rows):.3f} "
          f"p50={lat[len(lat)//2]:.2f}s p95={lat[int(0.95*len(lat))]:.2f}s "
          f"cost/req=${statistics.mean(r['cost'] for r in rows):.5f} "
          f"out_tok={statistics.mean(r['out_tokens'] for r in rows):.0f}")

if __name__ == "__main__":
    cur, cand = evaluate(CURRENT), evaluate(CANDIDATE)
    summary(CURRENT, cur); summary(CANDIDATE, cand)
    lo, hi = bootstrap_diff([r["ok"] for r in cur], [r["ok"] for r in cand])
    print(f"accuracy diff (candidate - current) 95% CI: [{lo:+.3f}, {hi:+.3f}]")
    # Per-case regressions matter more than the average
    for c in CASES:
        a = statistics.mean(r["ok"] for r in cur if r["case"] == c["id"])
        b = statistics.mean(r["ok"] for r in cand if r["case"] == c["id"])
        if b < a:
            print(f"  REGRESSION {c['id']}: {a:.1f} -> {b:.1f}")
```

### 3. Interpret the numbers

- If the confidence interval for the accuracy difference spans zero, you have **no evidence** of a quality change at this sample size — either add cases/runs or treat it as parity.
- Check per-case regressions: a candidate that is better on average but newly fails a compliance-critical case (e.g. `over-500` escalation) may be a no-go.
- Compare output tokens as well as price: different tokenizers and verbosity change real cost per task.
- Re-tune effort for the candidate rather than assuming the old setting transfers.

### 4. Plan the rollout

Even with a green eval: keep the model ID **pinned** in config (never an alias that moves), shadow or canary a small share of traffic, watch the same metrics in production, and keep a one-line rollback (revert the pinned ID).

### 5. Write the ADR

```markdown
# ADR-014: Migrate refund-decision service from claude-sonnet-5 to claude-sonnet-5-5

## Status
Proposed — 2026-12-07

## Context
- Current: claude-sonnet-5 (pinned). Candidate: claude-sonnet-5-5.
- Eval: 10 policy cases x 5 runs per model, deterministic grading, identical request shape.
- Breaking-change review: request sends no `thinking` or forced `tool_choice`; no code change required.

## Options considered
1. Stay on claude-sonnet-5.
2. Migrate to claude-sonnet-5-5 via 10% canary, then full rollout.
3. Migrate and lower effort to cut cost.

## Decision
<Option and one-paragraph rationale using the numbers below.>

| Metric | Current | Candidate |
|---|---|---|
| Accuracy (mean, 50 trials) | | |
| Accuracy diff 95% CI | | |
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
- [ ] Reported accuracy with a bootstrap confidence interval, per-case regressions, p95 latency and cost per request
- [ ] Planned a pinned-ID canary rollout with a one-line rollback
- [ ] Wrote an ADR with context, options, decision, consequences and revisit triggers
