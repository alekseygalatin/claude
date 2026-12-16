# Lab: Message Batches vs. synchronous calls — cost and latency

**Goal:** classify the same set of support tickets twice — once with synchronous Messages API calls and once with the Message Batches API — then compare cost, wall-clock latency and operational behaviour, and decide which workloads belong on which path.

**Skills exercised:** cost and latency optimisation (d4.5), relieving the binding performance constraint (d3.3).

**Tested with:** Python 3.12, `anthropic` 2.x, Claude Opus 5.5. Model IDs and prices change; copy current values from the [pricing page](https://platform.claude.com/docs/en/about-claude/pricing). **Cost:** 120 short classification calls (60 sync + 60 batch), roughly US$0.10–0.30.

## Prerequisites

- Python 3.10+, `pip install "anthropic>=2,<3"`
- `ANTHROPIC_API_KEY` set
- Patience: a batch usually finishes well within an hour, but requests not processed within 24 hours expire (and aren't billed); results stay available for 29 days. One batch holds at most 100,000 requests or 256 MB

## Steps

### 1. Prepare a workload

```python
# tickets.py
import random

TEMPLATES = [
    ("I was charged twice for order {n}", "billing"),
    ("The app crashes when I open settings on version 4.{n}", "bug"),
    ("How do I export my data to CSV? (account {n})", "how_to"),
    ("Please delete my account and all personal data, ref {n}", "privacy"),
    ("Your courier left package {n} in the rain, it is ruined", "shipping"),
]

def make_tickets(n: int = 60, seed: int = 7):
    rng = random.Random(seed)
    out = []
    for i in range(n):
        text, label = rng.choice(TEMPLATES)
        out.append({"id": f"t{i:03}", "text": text.format(n=rng.randint(100, 999)), "label": label})
    return out
```

### 2. Shared request parameters

```python
# common.py
import json

MODEL = "claude-opus-5-5"
LABELS = ["billing", "bug", "how_to", "privacy", "shipping"]
SYSTEM = "Classify the support ticket into exactly one category."
# An enum in a structured output makes every answer one of the five labels: no "Billing." vs "billing".
SCHEMA = {
    "type": "object",
    "properties": {"label": {"type": "string", "enum": LABELS}},
    "required": ["label"],
    "additionalProperties": False,
}

def params(ticket_text: str) -> dict:
    return {
        "model": MODEL,
        "max_tokens": 1000,
        "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
        "system": SYSTEM,
        "messages": [{"role": "user", "content": ticket_text}],
    }

def label_of(msg) -> str:
    """The label, or a marker for refusals and truncations (graded as wrong)."""
    text = next((b.text for b in msg.content if b.type == "text"), None)
    if msg.stop_reason != "end_turn" or text is None:
        return f"no_answer:{msg.stop_reason}"
    return json.loads(text)["label"]

# $ per million tokens — copy current values from the pricing page.
PRICE_IN, PRICE_OUT = 4.00, 20.00
BATCH_DISCOUNT = 0.5

def cost(input_tokens: int, output_tokens: int, batch: bool = False) -> float:
    c = (input_tokens * PRICE_IN + output_tokens * PRICE_OUT) / 1_000_000
    return c * BATCH_DISCOUNT if batch else c
```

### 3. Synchronous run (with bounded concurrency)

```python
# sync_run.py
import time
from concurrent.futures import ThreadPoolExecutor
import anthropic
from common import params, cost, label_of
from tickets import make_tickets

client = anthropic.Anthropic()  # retries 429/5xx with backoff by default

def classify(t):
    t0 = time.perf_counter()
    r = client.messages.create(**params(t["text"]))
    label = label_of(r)
    return t["id"], label, r.usage.input_tokens, r.usage.output_tokens, time.perf_counter() - t0

if __name__ == "__main__":
    tickets = make_tickets()
    start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=8) as pool:
        rows = list(pool.map(classify, tickets))
    wall = time.perf_counter() - start
    acc = sum(1 for (tid, lab, *_), t in zip(rows, tickets) if lab == t["label"]) / len(tickets)
    tin, tout = sum(r[2] for r in rows), sum(r[3] for r in rows)
    lat = sorted(r[4] for r in rows)
    print(f"SYNC  wall={wall:.1f}s p50={lat[len(lat)//2]:.2f}s p95={lat[int(len(lat)*0.95)]:.2f}s "
          f"acc={acc:.2%} cost=${cost(tin, tout):.4f}")
```

### 4. Batch run

```python
# batch_run.py
import time
import anthropic
from anthropic.types.message_create_params import MessageCreateParamsNonStreaming
from anthropic.types.messages.batch_create_params import Request
from common import params, cost, label_of
from tickets import make_tickets

client = anthropic.Anthropic()

if __name__ == "__main__":
    tickets = {t["id"]: t for t in make_tickets()}
    submitted = time.perf_counter()
    batch = client.messages.batches.create(requests=[
        Request(custom_id=tid, params=MessageCreateParamsNonStreaming(**params(t["text"])))
        for tid, t in tickets.items()
    ])
    print("batch id:", batch.id)

    while (batch := client.messages.batches.retrieve(batch.id)).processing_status != "ended":
        print(f"  {batch.processing_status}: {batch.request_counts.processing} processing")
        time.sleep(30)
    wall = time.perf_counter() - submitted

    tin = tout = correct = 0
    failed = []
    for res in client.messages.batches.results(batch.id):      # results arrive in ANY order
        if res.result.type != "succeeded":
            failed.append((res.custom_id, res.result.type))    # errored / canceled / expired
            continue
        msg = res.result.message
        label = label_of(msg)
        correct += label == tickets[res.custom_id]["label"]    # key by custom_id, never by position
        tin += msg.usage.input_tokens
        tout += msg.usage.output_tokens
    print(f"BATCH wall={wall/60:.1f} min acc={correct/len(tickets):.2%} "
          f"cost=${cost(tin, tout, batch=True):.4f} failed={failed}")
```

### 5. Compare and decide

Fill in:

| | Synchronous | Batch |
|---|---|---|
| Wall-clock for 60 tickets | | |
| Per-request latency | p50 / p95 | n/a (async) |
| Cost | | |
| Accuracy | | |
| Failure handling | client retries | per-item `errored`/`expired` results to resubmit |

Then classify these workloads as *sync* or *batch* and justify each: live chat routing; nightly re-tagging of 2M historical tickets (how many batches does that take at 100,000 requests per batch?); an eval suite run before each release; a fraud check that blocks checkout.

## What to observe

- Same model and prompt → statistically indistinguishable accuracy (with 60 tickets, a difference of a ticket or two is noise); the batch saves 50% on tokens but gives up interactive latency.
- Batch results are unordered and can partially fail; your code must key by `custom_id` and resubmit only failed items.
- Synchronous throughput is bounded by rate limits and concurrency; batches move that scheduling to the provider.
- Prompt caching can stack with batching when requests share a long prefix.
- The binding constraint decides: anything a user or a transaction is waiting on stays synchronous.

## Checklist

- [ ] Ran the same workload synchronously with bounded concurrency and recorded p50/p95 latency and cost
- [ ] Submitted a Message Batch, polled until `ended`, and read results keyed by `custom_id`
- [ ] Handled non-succeeded results without assuming result order
- [ ] Constrained labels with an enum in a structured output and graded refusals or truncations as failures
- [ ] Compared cost, wall-clock time and accuracy in a table
- [ ] Classified four example workloads as sync or batch with a justification
