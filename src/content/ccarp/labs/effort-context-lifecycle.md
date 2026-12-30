# Lab: Effort, model tier and the context lifecycle

**Goal:** measure what reasoning effort buys on a fixed eval, decide whether a cheaper model at higher effort beats a stronger model at lower effort, then run a long tool loop three ways (no context management, tool-result clearing, compaction) and compare tokens, cost and whether the agent still gets the answer right.

**Skills exercised:** reasoning effort and context lifecycle (d2.6), model tier selection (d2.1), context composition and token economics (d2.4).

**Tested with:** Python 3.12, `anthropic` 2.x, Claude Haiku 5.5 and Claude Sonnet 5.5, API version 2026-10-21. Context editing (`context-management-2025-06-27`) and threshold compaction (`compact-2026-01-12`) are **beta** features: check the [effort](https://platform.claude.com/docs/en/build-with-claude/effort), [context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing) and [compaction](https://platform.claude.com/docs/en/build-with-claude/compaction-threshold) pages before you run, because beta headers, parameters and model support change. Model IDs and prices change too; copy current values from the [pricing page](https://platform.claude.com/docs/en/about-claude/pricing).

## Prerequisites

- Python 3.10+, `pip install "anthropic>=2,<3"`
- `ANTHROPIC_API_KEY` set
- **Cost:** part 1 is 180 short calls (12 problems × 5 configurations × 3 runs), roughly US$0.50–1.50, most of it on Sonnet. Part 2 is three agent runs on Haiku 5.5 whose context grows to about 70K tokens, a few cents each. Expect under US$2 in total.

## Part 1: effort and tier on a fixed eval

### 1. A fixed eval with answers computed in code

Order-total word problems need several dependent steps (subtotal, conditional discount, tax, conditional shipping), so reasoning effort can matter. The answers are computed in code, so grading is exact.

```python
# problems.py — a fixed eval with exact answers computed in code
import random
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
ITEMS = [("desk lamp", "34.50"), ("office chair", "189.00"), ("monitor arm", "72.25"), ("keyboard", "58.90"),
         ("webcam", "44.75"), ("headset", "96.40"), ("desk mat", "19.99"), ("USB hub", "27.30")]

def cents(x: Decimal) -> Decimal:
    return x.quantize(CENT, rounding=ROUND_HALF_UP)

def make_problem(seed: int) -> dict:
    rng = random.Random(seed)
    lines = [(name, Decimal(price), rng.randint(1, 6)) for name, price in rng.sample(ITEMS, rng.randint(3, 5))]
    threshold = rng.choice([300, 400, 500])
    discount = rng.choice([5, 8, 10, 12])
    tax = Decimal(rng.choice(["6", "7.5", "8.25"]))
    free_ship_over = rng.choice([250, 350])
    ship = Decimal("14.95")
    subtotal = sum(p * q for _, p, q in lines)
    disc = cents(subtotal * discount / 100) if subtotal > threshold else Decimal(0)
    after = subtotal - disc
    shipping = Decimal(0) if after > free_ship_over else ship
    total = after + cents(after * tax / 100) + shipping
    order = "; ".join(f"{q} x {n} at ${p}" for n, p, q in lines)
    text = (f"Order: {order}. If the subtotal is over ${threshold}, take {discount}% off the subtotal "
            f"(round the discount to cents, half up). Sales tax of {tax}% applies to the discounted subtotal "
            f"(round the tax to cents, half up). Shipping is ${ship} unless the discounted subtotal is over "
            f"${free_ship_over}, in which case it is free; shipping is not taxed. "
            f"What is the order total in dollars?")
    return {"id": f"p{seed:02}", "text": text, "answer": float(total)}

PROBLEMS = [make_problem(s) for s in range(12)]
```

### 2. Sweep effort on two tiers

`output_config.effort` sets how much the model thinks (`low`, `medium`, `high`, and on some models `xhigh` and `max`). Thinking tokens are billed as output tokens and count toward `max_tokens`, so leave room for them.

```python
# sweep.py
import json, statistics, time
from concurrent.futures import ThreadPoolExecutor
import anthropic
from problems import PROBLEMS

client = anthropic.Anthropic()
PRICES = {  # $ per million tokens (input, output). Copy current values from the pricing page.
    "claude-haiku-5-5": (0.10, 0.50),
    "claude-sonnet-5-5": (2.00, 10.00),
}
CONFIGS = [("claude-haiku-5-5", "low"), ("claude-haiku-5-5", "medium"), ("claude-haiku-5-5", "high"),
           ("claude-sonnet-5-5", "low"), ("claude-sonnet-5-5", "medium")]
RUNS = 3
SCHEMA = {"type": "object", "properties": {"total": {"type": "number"}},
          "required": ["total"], "additionalProperties": False}

def solve(model: str, effort: str, problem: dict) -> dict:
    t0 = time.perf_counter()
    r = client.messages.create(
        model=model,
        max_tokens=16000,                                  # room for thinking plus the answer
        output_config={"effort": effort, "format": {"type": "json_schema", "schema": SCHEMA}},
        messages=[{"role": "user", "content": problem["text"]}],
    )
    text = next((b.text for b in r.content if b.type == "text"), None)
    total = json.loads(text)["total"] if r.stop_reason == "end_turn" and text else None
    pin, pout = PRICES[model]
    return {"id": problem["id"], "ok": total is not None and abs(total - problem["answer"]) < 0.005,
            "out": r.usage.output_tokens, "latency": time.perf_counter() - t0,
            "cost": (r.usage.input_tokens * pin + r.usage.output_tokens * pout) / 1e6}

if __name__ == "__main__":
    print(f"{'model':18} {'effort':7} {'acc':>5} {'out_tok':>8} {'p50 s':>6} {'$/correct':>10}")
    for model, effort in CONFIGS:
        jobs = [p for p in PROBLEMS for _ in range(RUNS)]
        with ThreadPoolExecutor(max_workers=6) as pool:
            rows = list(pool.map(lambda p: solve(model, effort, p), jobs))
        acc = statistics.mean(r["ok"] for r in rows)
        correct = sum(r["ok"] for r in rows)
        per_correct = sum(r["cost"] for r in rows) / correct if correct else float("inf")
        print(f"{model:18} {effort:7} {acc:5.2f} {statistics.mean(r['out'] for r in rows):8.0f} "
              f"{statistics.median(r['latency'] for r in rows):6.1f} {per_correct:10.5f}")
```

### 3. Decide

Fill in a table from your output and answer three questions:

1. Where does accuracy stop improving as effort rises on each model? Beyond that point you pay more output tokens and latency for nothing.
2. Is the cheapest configuration that clears your bar (say 95% here) a small model at higher effort or a bigger model at lower effort? Compare **cost per correct answer** and p50 latency, not price per token.
3. With only 12 problems × 3 runs, how big a difference would you trust? (A gap of one or two problems is noise. Add problems before drawing fine distinctions.)

## Part 2: the context lifecycle in a long tool loop

### 4. A long loop that fills the context

The agent reads 12 service logs, one tool call each, and must report the single ERROR code in each. Every log is about 5–6K tokens, so by the end the conversation holds roughly 70K tokens of tool results the agent no longer needs.

```python
# logs.py — 12 synthetic service logs, each with exactly one ERROR code hidden among ~200 lines
import random

SERVICES = ["api", "billing", "search", "auth", "cart", "email", "images", "orders", "payments", "profile",
            "reports", "shipping"]

def make_log(service: str, seed: int) -> tuple[str, str]:
    rng = random.Random(seed)
    code = f"E{rng.randint(1000, 9999)}"
    bad = rng.randint(20, 180)
    lines = []
    for i in range(200):
        ts = f"2026-11-{rng.randint(1, 28):02}T{rng.randint(0, 23):02}:{rng.randint(0, 59):02}:{rng.randint(0, 59):02}Z"
        if i == bad:
            lines.append(f"{ts} ERROR service={service} code={code} msg=\"upstream returned malformed payload\"")
        else:
            lines.append(f"{ts} INFO service={service} req={rng.getrandbits(48):012x} "
                         f"latency_ms={rng.randint(5, 900)} status={rng.choice([200, 200, 200, 201, 204, 304])}")
    return "\n".join(lines), code

LOGS = {s: make_log(s, i) for i, s in enumerate(SERVICES)}   # name -> (text, expected error code)
```

```python
# loop.py
import sys
import anthropic
from logs import LOGS

client = anthropic.Anthropic()
MODEL = "claude-haiku-5-5"
PRICE_IN, PRICE_OUT = 0.10, 0.50          # $/MTok for prompts up to 100K tokens; check the pricing page

TOOL = {"name": "read_log", "description": "Return the full log for one service.",
        "input_schema": {"type": "object", "properties": {"service": {"type": "string", "enum": list(LOGS)}},
                         "required": ["service"], "additionalProperties": False}}
TASK = ("Read the log of every one of these services, one at a time, in this order: " + ", ".join(LOGS) +
        ". Each log contains exactly one ERROR line. After reading each log, write one line "
        "'<service>: <code>' in your reply before reading the next. When you have read all of them, "
        "finish with a final list of all 12 '<service>: <code>' lines.")

MODES = {
    "none": dict(betas=[], context_management=None),
    "clear_tool_uses": dict(
        betas=["context-management-2025-06-27"],
        context_management={"edits": [{
            "type": "clear_tool_uses_20250919",
            "trigger": {"type": "input_tokens", "value": 20000},   # start clearing above 20K input tokens
            "keep": {"type": "tool_uses", "value": 2},              # keep the 2 most recent tool results
            "clear_at_least": {"type": "input_tokens", "value": 5000},
        }]}),
    "compaction": dict(
        betas=["compact-2026-01-12"],
        context_management={"edits": [{
            "type": "compact_20260112",
            "trigger": {"type": "input_tokens", "value": 50000},   # 50,000 is the minimum allowed
        }]}),
}

def billed(usage):
    """With compaction, the summarisation step is billed too: sum usage.iterations when present."""
    its = getattr(usage, "iterations", None)
    if its:
        return sum(i.input_tokens for i in its), sum(i.output_tokens for i in its)
    return usage.input_tokens, usage.output_tokens

def run(mode: str):
    cfg = MODES[mode]
    messages = [{"role": "user", "content": TASK}]
    tin = tout = peak = cleared = 0
    for turn in range(30):
        # max_tokens also caps the compaction summary; a low cap can truncate it without an error.
        kwargs = dict(model=MODEL, max_tokens=16000, output_config={"effort": "low"},
                      tools=[TOOL], messages=messages)
        if cfg["context_management"]:
            kwargs.update(betas=cfg["betas"], context_management=cfg["context_management"])
        r = client.beta.messages.create(**kwargs)
        i, o = billed(r.usage)
        tin, tout, peak = tin + i, tout + o, max(peak, r.usage.input_tokens)
        for edit in (getattr(getattr(r, "context_management", None), "applied_edits", None) or []):
            cleared += getattr(edit, "cleared_input_tokens", 0) or 0
        if any(b.type == "compaction" for b in r.content):
            print(f"  turn {turn}: compaction block returned")
        messages.append({"role": "assistant", "content": r.content})   # includes any compaction block
        if r.stop_reason != "tool_use":
            break
        messages.append({"role": "user", "content": [
            {"type": "tool_result", "tool_use_id": b.id, "content": LOGS[b.input["service"]][0]}
            for b in r.content if b.type == "tool_use"]})
    final = next((b.text for b in reversed(r.content) if b.type == "text"), "")
    found = sum(f"{s}: {code}" in final for s, (_, code) in LOGS.items())
    cost = (tin * PRICE_IN + tout * PRICE_OUT) / 1e6
    print(f"{mode:16} turns={turn + 1:2} peak_input={peak:6} billed_in={tin:7} cleared~{cleared:6} "
          f"correct={found}/12 cost=${cost:.4f}")

if __name__ == "__main__":
    for mode in sys.argv[1:] or MODES:
        run(mode)
```

Run `python loop.py` (or `python loop.py clear_tool_uses` for one mode). Run each mode at least twice; agent runs vary.

### 5. Break it on purpose

Remove the sentence "After reading each log, write one line '<service>: <code>' in your reply before reading the next" from `TASK` and run `clear_tool_uses` again. Now the only copy of each early code lives in a tool result, and clearing deletes it. Watch `correct` drop: the model either re-reads logs (more turns, more tokens) or guesses. Context editing is safe when what the agent still needs is somewhere other than the cleared results: in its own notes, in a memory store, or no longer needed at all.

## What to observe

- Effort trades output tokens and latency for accuracy, and the curve flattens. Past that point, more effort only costs more. Run the sweep for each model rather than carrying a setting over from another one.
- A smaller model at higher effort can be the cheapest way to clear a bar, or not; only cost per correct answer on your own eval tells you.
- Without context management, every turn re-sends every earlier log: billed input grows roughly quadratically with the number of turns, and the peak input approaches 70K tokens.
- Tool-result clearing keeps the peak low by removing old tool results on the server. It also invalidates the prompt cache from the point where it clears, which is why `clear_at_least` exists.
- Compaction replaces older turns with a summary once the trigger is reached. The summary step is billed too (sum `usage.iterations`), and anything the summary leaves out is gone.
- Both techniques are only as safe as where the needed facts live. Writing results down as you go is what makes clearing safe.

## Checklist

- [ ] Built a fixed eval with answers computed in code and graded it exactly
- [ ] Swept effort on two model tiers and reported accuracy, output tokens, latency and cost per correct answer
- [ ] Chose a tier and effort for a stated accuracy bar and justified it with the numbers
- [ ] Ran the same long tool loop with no context management, with tool-result clearing and with compaction, and compared peak input, billed tokens, cost and correctness
- [ ] Showed that clearing tool results breaks the task when the agent hasn't written down what it needs, and explained why
