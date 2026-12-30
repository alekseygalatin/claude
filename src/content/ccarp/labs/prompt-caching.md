# Lab: Prompt caching for a long system prompt

**Goal:** cache a long, stable system prompt, read the cache fields from `usage`, prove you get cache hits, break the cache on purpose, and compute the real cost saving.

**Skills exercised:** cache breakpoints on stable prefixes (d2.5), context token economics (d2.4), cost optimisation (d4.5).

## Prerequisites

- Python 3.10+ and `pip install "anthropic>=2,<3"` (tested with `anthropic` 2.x)
- `ANTHROPIC_API_KEY` set (or an `ant auth login` profile)
- About 10 minutes of wall-clock time. **Cost:** each call sends a prefix of a few thousand tokens; the full lab with 50 questions is roughly US$0.10–0.50 on Opus 5.5

> Model IDs and prices change. This lab uses `claude-opus-5-5`; check the current model list and pricing page before you compute final numbers.

## Steps

### 1. Build a long, *stable* system prompt

Caching is a prefix match: any byte change before the breakpoint invalidates the cache. The prefix must also exceed the model's minimum cacheable length (model-dependent), or it silently won't cache. Generate a policy handbook of a few thousand tokens:

```python
# handbook.py
SECTIONS = [
    ("Returns", "Items may be returned within 30 days with a receipt. Opened software is non-returnable."),
    ("Shipping", "Standard shipping is 3-5 business days. Express is next business day if ordered before 2pm."),
    ("Warranty", "Electronics carry a 12-month limited warranty covering manufacturing defects only."),
    ("Price match", "We match verified competitor prices within 14 days of purchase, excluding marketplaces."),
]

def build_handbook(repeat: int = 40) -> str:
    # Deterministic content: no timestamps, no random IDs, stable ordering.
    lines = ["You are Acme Retail's support assistant. Answer ONLY from the handbook below.", ""]
    for i in range(repeat):
        for title, body in SECTIONS:
            lines.append(f"## {title} (clause {i + 1})\n{body}\n")
    return "\n".join(lines)
```

### 2. Make the cached request and read `usage`

```python
# cache_lab.py
import time
import anthropic
from handbook import build_handbook

client = anthropic.Anthropic()
MODEL = "claude-opus-5-5"
HANDBOOK = build_handbook()

def ask(question: str, system_text: str = HANDBOOK):
    t0 = time.perf_counter()
    resp = client.messages.create(
        model=MODEL,
        max_tokens=2000,
        output_config={"effort": "low"},  # short factual answers; keeps the lab cheap
        system=[{
            "type": "text",
            "text": system_text,
            "cache_control": {"type": "ephemeral"},  # breakpoint at end of the stable prefix
        }],
        messages=[{"role": "user", "content": question}],  # volatile part AFTER the breakpoint
    )
    latency = time.perf_counter() - t0
    u = resp.usage
    print(f"{question[:40]:40} | in={u.input_tokens:6} write={u.cache_creation_input_tokens:6} "
          f"read={u.cache_read_input_tokens:6} out={u.output_tokens:5} | {latency:.2f}s")
    return u, latency

if __name__ == "__main__":
    n = client.messages.count_tokens(model=MODEL, system=HANDBOOK,
                                     messages=[{"role": "user", "content": "hi"}]).input_tokens
    print(f"Prefix size ~{n} tokens\n")
    questions = [
        "Can I return opened software?",
        "How long does standard shipping take?",
        "Do you price match Amazon marketplace sellers?",
        "What does the warranty cover?",
        "Can I get express shipping at 4pm?",
    ]
    results = [ask(q) for q in questions]
```

Run it: `python cache_lab.py`.

### 3. Break the cache deliberately

Add a timestamp to the *top* of the system prompt (a classic silent invalidator) and run two more requests:

```python
from datetime import datetime
for q in ["Can I return opened software?", "What does the warranty cover?"]:
    ask(q, system_text=f"Current time: {datetime.now().isoformat()}\n" + HANDBOOK)
```

Then move the timestamp into the user message instead and confirm hits come back.

### 4. Compute the savings

Add this to `cache_lab.py` **above** the `if __name__ == "__main__":` block, then add `report(results)` as the last line inside that block, so it runs on the results from step 2:

```python
# Fill in from the current pricing page ($ per million tokens). These are Claude Opus 5.5 prices.
PRICE = {"input": 4.00, "output": 20.00, "cache_write_5m": 5.00, "cache_write_1h": 8.00, "cache_read": 0.20}

def cost(u) -> float:
    return (u.input_tokens * PRICE["input"]
            + u.cache_creation_input_tokens * PRICE["cache_write_5m"]
            + u.cache_read_input_tokens * PRICE["cache_read"]
            + u.output_tokens * PRICE["output"]) / 1_000_000

def cost_uncached(u) -> float:
    all_in = u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens
    return (all_in * PRICE["input"] + u.output_tokens * PRICE["output"]) / 1_000_000

def report(results):
    actual = sum(cost(u) for u, _ in results)
    baseline = sum(cost_uncached(u) for u, _ in results)
    print(f"cached=${actual:.4f} uncached=${baseline:.4f} saving={(1 - actual / baseline):.0%}")
```

Extend the loop to 50 questions and re-run the calculation. Then compute the break-even: how many requests within the TTL does a 5-minute cache need before it beats no caching? Repeat with `"ttl": "1h"` (higher write multiplier) and compare.

## What to observe

- On a cold run, request 1 shows `cache_creation_input_tokens` ≈ prefix size and `cache_read_input_tokens = 0`; requests 2..n show the reverse. If you re-run the script within 5 minutes, request 1 is already a **hit**, because the entry from the previous run is still warm (and each hit refreshes the timer). Wait more than 5 minutes, or change one byte of the handbook, to see the write again.
- The latency printed here is **total request latency** for a non-streaming call, which includes generating the answer. It usually drops on hits for long prefixes. To measure time to first token, call `client.messages.stream(...)` and time the first text event instead.
- The timestamp at the top produces a fresh cache **write on every call** — you pay the write premium with no reads. Moving volatile content after the breakpoint fixes it.
- The saving grows with the number of reuses within the TTL; with very few reuses, caching can cost slightly more than not caching.
- If `cache_creation_input_tokens` and `cache_read_input_tokens` are both 0 on every call, your prefix is below the model's minimum cacheable length (512 tokens on Opus 5.5).

## Checklist

- [ ] Measured the prefix size with `count_tokens` and confirmed it is above the cache minimum
- [ ] Observed one cache write followed by cache reads in `usage`
- [ ] Broke the cache with a volatile value in the prefix and then fixed it by moving it after the breakpoint
- [ ] Computed cached vs. uncached cost and the percentage saving
- [ ] Calculated the break-even number of requests for the 5-minute and 1-hour TTLs
