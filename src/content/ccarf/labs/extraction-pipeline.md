# Lab: A structured extraction pipeline with retries, batches and review routing

**Goal:** extract warranty claims from messy documents into a JSON schema using tool use, then make the pipeline production-shaped. You compare `tool_choice` settings, validate semantics in code and retry only the errors a retry can fix, add few-shot examples for varied formats, process 100 documents with the Message Batches API (including failures by `custom_id` and SLA arithmetic), and route low-confidence fields to human review after checking accuracy by document type and field.

**Skills exercised:** structured output via tool use (f4.3), validation and retry (f4.4), batch processing (f4.5), few-shot prompting (f4.2), human review and confidence calibration (f5.5).

**Tested with:** Python 3.12, `anthropic` 2.x, `pydantic` 2.x, `claude-haiku-5-5`. The lab uses Haiku 5.5 because it accepts forced `tool_choice`. **Claude Opus 5.5/5.6, Sonnet 5.5/5.6 and Fable 5.1/5.2 return a 400 error for `tool_choice` `any` or `tool`**; on those models keep `auto`, set `strict: true` and check that the response contains a `tool_use` block (step 3 shows how). **Cost:** about 250 short requests, half of them at the 50% batch discount: well under US$1 with Haiku. Check the [pricing page](https://platform.claude.com/docs/en/about-claude/pricing) for current rates.

## Prerequisites

- `pip install "anthropic>=2,<3" "pydantic>=2,<3"` and `ANTHROPIC_API_KEY` set
- Patience for step 7: most batches finish within an hour, but the API only promises results within 24 hours

## Steps

### 1. Generate labelled documents in three formats

The generator writes the same kind of claim three ways (a customer email, a service-centre form, a technician's notes) and keeps the ground truth. Some documents leave out the serial number or the purchase date, some state a total that doesn't add up, and some have an unusual cause.

```python
# docs.py
import random

MODELS = ["DW-200", "DW-310", "DW-45", "DW-90"]
PARTS = [("door seal", 18.50), ("drain pump", 64.00), ("control board", 142.00),
         ("heating element", 55.25), ("hinge kit", 12.75)]
CAUSES = [("manufacturing_defect", "the drain pump stopped working after three weeks of normal use",
           "approx half a litre on the floor per cycle"),
          ("shipping_damage", "the side panel was dented when we unboxed it", "dent roughly two fingers wide"),
          ("installation_error", "the installer left the drain hose kinked behind the unit", "hose bent maybe 90 deg"),
          ("other", "mice chewed through the power cable in the garage", "cable bitten through a hand's width from plug")]
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October"]


def make(i: int, rng: random.Random) -> dict:
    fmt = ("email", "form", "notes")[i % 3]
    model = rng.choice(MODELS)
    serial = f"SN{rng.randint(100000, 999999)}" if rng.random() > 0.25 else None
    y, m, d = 2026, rng.randint(1, 10), rng.randint(1, 28)
    pdate = f"{y}-{m:02d}-{d:02d}" if rng.random() > 0.15 else None
    ctype, story, informal = rng.choice(CAUSES)
    picked = rng.sample(PARTS, rng.randint(1, 3))
    parts = [{"part": p, "quantity": rng.randint(1, 2), "unit_price": u} for p, u in picked]
    labour = rng.choice([45.0, 60.0, 90.0])
    calc = round(sum(p["quantity"] * p["unit_price"] for p in parts) + labour, 2)
    stated = round(calc + 10, 2) if rng.random() < 0.12 else calc         # a typo in some stated totals

    if fmt == "email":
        when = f"on {d} {MONTHS[m - 1]} {y}" if pdate else "a while ago (the receipt is attached, I can't remember the date)"
        sn = f"The sticker says serial {serial}." if serial else "I can't find a serial number anywhere."
        bits = ", ".join(f"{p['quantity']} x {p['part']} at ${p['unit_price']:.2f}" for p in parts)
        text = (f"Hello, I bought your {model} dishwasher {when}. {sn} Unfortunately {story}. "
                f"The repair shop quoted {bits}, plus ${labour:.0f} labour, ${stated:.2f} altogether. Can you cover it?")
    elif fmt == "form":
        rows = "\n".join(f"| {p['part']} | {p['quantity']} | {p['unit_price']:.2f} |" for p in parts)
        text = (f"WARRANTY CLAIM FORM\nModel: {model}\nSerial no.: {serial or '-'}\n"
                f"Date of purchase (DD/MM/YYYY): {f'{d:02d}/{m:02d}/{y}' if pdate else 'see attached receipt'}\n"
                f"Fault reported: {story}\n\n| Part | Qty | Unit price |\n|---|---|---|\n{rows}\n"
                f"Labour: {labour:.2f}\nTOTAL CLAIMED: {stated:.2f}")
    else:
        used = "; ".join(f"{p['quantity']}x {p['part']} @{p['unit_price']}" for p in parts)
        text = (f"tech notes - unit {model.lower()}, s/n {serial or 'unreadable'}. cust bought it "
                f"{f'{MONTHS[m - 1][:3]} {d} {y}' if pdate else '?? (receipt not with unit)'}. "
                f"{story}; {informal}. parts used: {used}. "
                f"labour {labour:.0f}. invoiced {stated}.")
    truth = {"claim_type": ctype, "product_model": model, "serial_number": serial, "purchase_date": pdate,
             "stated_total": stated, "calculated_total": calc, "conflict_detected": stated != calc}
    return {"id": f"claim-{i:03d}", "format": fmt, "text": text, "truth": truth}


def corpus(n: int = 100, seed: int = 11) -> list[dict]:
    rng = random.Random(seed)
    return [make(i, rng) for i in range(n)]
```

### 2. The extraction tool and its schema

Every property is required, and properties the source may lack allow `null`. That gives the model a legal way to say "not in the document" instead of inventing a value. `claim_type` has `other` plus a detail string for causes you didn't list, and `unclear` for documents that don't say. `strict: true` makes the tool input follow the schema exactly.

```python
# schema.py
NULLABLE_STR = {"type": ["string", "null"]}
CONFIDENCE_FIELDS = ["claim_type", "product_model", "serial_number", "purchase_date", "stated_total"]

CLAIM_TOOL = {
    "name": "record_warranty_claim",
    "description": "Records one warranty claim extracted from a document. Use null for any value the "
                   "document does not state. Never guess a serial number, date or amount.",
    "strict": True,
    "input_schema": {
        "type": "object",
        "additionalProperties": False,
        "required": ["claim_type", "claim_type_detail", "product_model", "serial_number", "purchase_date",
                     "failure_description", "parts", "labour_cost", "stated_total", "calculated_total",
                     "conflict_detected", "field_confidence"],
        "properties": {
            "claim_type": {"type": "string", "enum": ["manufacturing_defect", "shipping_damage",
                           "installation_error", "wear_and_tear", "other", "unclear"]},
            "claim_type_detail": {"type": ["string", "null"],
                                  "description": "Required when claim_type is other: the cause in a few words."},
            "product_model": NULLABLE_STR,
            "serial_number": NULLABLE_STR,
            "purchase_date": {"type": ["string", "null"], "description": "YYYY-MM-DD, or null if not stated."},
            "failure_description": {"type": "string", "description": "The fault in the document's own words."},
            "parts": {"type": "array", "items": {
                "type": "object", "additionalProperties": False,
                "required": ["part", "quantity", "unit_price"],
                "properties": {"part": {"type": "string"}, "quantity": {"type": "integer"},
                               "unit_price": {"type": "number"}}}},
            "labour_cost": {"type": ["number", "null"]},
            "stated_total": {"type": ["number", "null"], "description": "The total exactly as the document states it."},
            "calculated_total": {"type": ["number", "null"],
                                 "description": "Sum of quantity x unit_price over parts, plus labour_cost."},
            "conflict_detected": {"type": "boolean",
                                  "description": "True when stated_total and calculated_total differ."},
            "field_confidence": {
                "type": "object", "additionalProperties": False, "required": CONFIDENCE_FIELDS,
                "properties": {f: {"type": "number", "description": "0.0 to 1.0"} for f in CONFIDENCE_FIELDS}},
        },
    },
}

SYSTEM = """You extract warranty claims for Kestrel Appliances.
Normalise dates to YYYY-MM-DD. Forms write dates as DD/MM/YYYY. Notes may abbreviate months.
Write product models in upper case, for example DW-45.
Copy money amounts as numbers without currency symbols.
If a value is not in the document, return null. "See attached receipt" means the value is NOT in this document.
For field_confidence, give your confidence that each value is correct, from 0.0 to 1.0."""
```

### 3. Compare `tool_choice` settings

```python
# choice.py
import anthropic
from schema import CLAIM_TOOL, SYSTEM

client = anthropic.Anthropic()
INVOICE_TOOL = {"name": "record_service_invoice", "strict": True,
                "description": "Records a repair shop's invoice that is not itself a warranty claim.",
                "input_schema": {"type": "object", "additionalProperties": False,
                                 "required": ["shop_name", "invoice_total"],
                                 "properties": {"shop_name": {"type": "string"}, "invoice_total": {"type": "number"}}}}
METADATA_TOOL = {"name": "extract_metadata", "strict": True,
                 "description": "Classifies a document before any field extraction.",
                 "input_schema": {"type": "object", "additionalProperties": False,
                                  "required": ["doc_kind", "language"],
                                  "properties": {"doc_kind": {"type": "string", "enum": ["claim", "invoice", "other"]},
                                                 "language": {"type": "string"}}}}
NEWSLETTER = "Kestrel news: spring sale on all DW-90 dishwashers! Visit a store near you."
INVOICE = "Brightfix Repairs Ltd. Invoice 2231. Replaced drain pump on DW-45. Total due: 154.00"


def ask(doc, tools, tool_choice, model="claude-haiku-5-5"):
    r = client.messages.create(model=model, max_tokens=1500, system=SYSTEM, tools=tools,
                               tool_choice=tool_choice, messages=[{"role": "user", "content": doc}])
    calls = [b.name for b in r.content if b.type == "tool_use"]
    return r.stop_reason, calls or "(text only)"

# auto: the model may answer in text when the document isn't a claim
print("auto ", ask(NEWSLETTER, [CLAIM_TOOL], {"type": "auto"}))
# any: must call a tool, but picks which schema fits an unknown document type
print("any  ", ask(INVOICE, [CLAIM_TOOL, INVOICE_TOOL], {"type": "any"}))
# forced: extract_metadata must run first; enrichment happens in a follow-up turn
print("tool ", ask(INVOICE, [METADATA_TOOL, CLAIM_TOOL, INVOICE_TOOL], {"type": "tool", "name": "extract_metadata"}))
# on a model that rejects forced tool choice you get a 400; there, use auto + strict and check for tool_use
try:
    print("opus ", ask(INVOICE, [CLAIM_TOOL, INVOICE_TOOL], {"type": "any"}, model="claude-opus-5-6"))
except anthropic.BadRequestError as e:
    print("opus  400:", e.message[:120])

# The follow-up turn after a forced extract_metadata call: return its result, then force the matching tool
tools = [METADATA_TOOL, CLAIM_TOOL, INVOICE_TOOL]
msgs = [{"role": "user", "content": INVOICE}]
r1 = client.messages.create(model="claude-haiku-5-5", max_tokens=1500, system=SYSTEM, tools=tools,
                            tool_choice={"type": "tool", "name": "extract_metadata"}, messages=msgs)
meta = next(b for b in r1.content if b.type == "tool_use")
nxt = {"claim": "record_warranty_claim", "invoice": "record_service_invoice"}.get(meta.input["doc_kind"])
if nxt:
    msgs += [{"role": "assistant", "content": r1.content},
             {"role": "user", "content": [{"type": "tool_result", "tool_use_id": meta.id, "content": "ok"}]}]
    r2 = client.messages.create(model="claude-haiku-5-5", max_tokens=1500, system=SYSTEM, tools=tools,
                                tool_choice={"type": "tool", "name": nxt}, messages=msgs)
    print("step 2", [(b.name, b.input) for b in r2.content if b.type == "tool_use"])
```

Write down what each setting guarantees. `auto` lets the model reply in text. `any` guarantees a tool call but not which tool. A named tool guarantees that tool, which is how you make `extract_metadata` run before enrichment, with the enrichment call in the next turn.

### 4. Validate semantics in code, and retry only what a retry can fix

Strict tool use guarantees the input matches the schema. It can't guarantee that the parts add up, that the date is real, or that `other` has a detail. Those checks live in code.

```python
# validate.py
from dataclasses import dataclass
from datetime import date
from typing import Literal, Optional
from pydantic import BaseModel, ValidationError


class Part(BaseModel):
    part: str
    quantity: int
    unit_price: float


class Claim(BaseModel):
    claim_type: Literal["manufacturing_defect", "shipping_damage", "installation_error", "wear_and_tear", "other", "unclear"]
    claim_type_detail: Optional[str]
    product_model: Optional[str]
    serial_number: Optional[str]
    purchase_date: Optional[date]          # rejects "03/04/2026" and impossible dates
    failure_description: str
    parts: list[Part]
    labour_cost: Optional[float]
    stated_total: Optional[float]
    calculated_total: Optional[float]
    conflict_detected: bool
    field_confidence: dict[str, float]


@dataclass
class Issue:
    field: str
    message: str
    retryable: bool       # False: the information isn't in the document, so a retry can't produce it


def check(raw: dict) -> list[Issue]:
    try:
        c = Claim.model_validate(raw)
    except ValidationError as e:
        return [Issue(".".join(map(str, err["loc"])), err["msg"], True) for err in e.errors()]
    issues = []
    if c.claim_type == "other" and not c.claim_type_detail:
        issues.append(Issue("claim_type_detail", "claim_type is other, so give the cause in claim_type_detail.", True))
    if c.purchase_date and c.purchase_date > date(2026, 12, 31):
        issues.append(Issue("purchase_date", f"{c.purchase_date} is in the future; re-read the date format.", True))
    expected = round(sum(p.quantity * p.unit_price for p in c.parts) + (c.labour_cost or 0), 2)
    if c.calculated_total is None or abs(c.calculated_total - expected) > 0.01:
        issues.append(Issue("calculated_total", f"parts and labour sum to {expected:.2f}, not {c.calculated_total}.", True))
    if c.stated_total is not None:
        differs = abs(c.stated_total - expected) > 0.01
        if differs != c.conflict_detected:
            issues.append(Issue("conflict_detected", f"should be {str(differs).lower()} for these totals.", True))
    if c.purchase_date is None:
        issues.append(Issue("purchase_date", "not in the document; warranty eligibility needs the receipt.", False))
    return issues
```

```python
# extract.py
import json
import anthropic
from schema import CLAIM_TOOL, SYSTEM
from validate import check

client = anthropic.Anthropic()
FORCE = {"type": "tool", "name": "record_warranty_claim"}


def extract(doc_text: str, system: str = SYSTEM, max_retries: int = 2) -> dict:
    messages = [{"role": "user", "content": f"<document>\n{doc_text}\n</document>"}]
    for attempt in range(max_retries + 1):
        r = client.messages.create(model="claude-haiku-5-5", max_tokens=2000, system=system,
                                   tools=[CLAIM_TOOL], tool_choice=FORCE, messages=messages)
        block = next(b for b in r.content if b.type == "tool_use")
        issues = check(block.input)
        fixable = [i for i in issues if i.retryable]
        if not fixable:
            return {"claim": block.input, "issues": issues, "attempts": attempt + 1}
        # The follow-up carries the document (first message), the failed extraction (the tool_use block)
        # and the specific errors (this tool_result), so the model can correct itself.
        messages += [
            {"role": "assistant", "content": r.content},
            {"role": "user", "content": [{"type": "tool_result", "tool_use_id": block.id, "is_error": True,
                                          "content": "Validation failed. Fix only these fields and call the tool again:\n"
                                                     + "\n".join(f"- {i.field}: {i.message}" for i in fixable)}]},
        ]
    return {"claim": block.input, "issues": issues, "attempts": attempt + 1, "gave_up": True}


if __name__ == "__main__":
    from docs import corpus
    stats = {"first_pass_ok": 0, "fixed_by_retry": 0, "gave_up": 0, "missing_in_source": 0}
    for d in corpus(12):
        out = extract(d["text"])
        stats["gave_up"] += out.get("gave_up", False)
        stats["first_pass_ok"] += out["attempts"] == 1 and not out.get("gave_up")
        stats["fixed_by_retry"] += out["attempts"] > 1 and not out.get("gave_up")
        stats["missing_in_source"] += any(not i.retryable for i in out["issues"])
        print(d["id"], d["format"], out["attempts"], [(i.field, i.retryable) for i in out["issues"]])
    print(json.dumps(stats, indent=2))
```

Run `python extract.py`. Then prove the limit of retries: temporarily mark the `purchase_date is None` issue as `retryable=True` and rerun on documents whose date is "see attached receipt". The retry either returns null again (wasted calls) or, worse, invents a date to make the error go away. Put it back to `False`: absent information goes to a person, not to another attempt.

### 5. Few-shot examples for varied formats

Run the 12 documents and compare each extraction with `d["truth"]`: count **fabrications** (a value where the truth is null) and **misses** (null where the truth has a value), per format. Then add examples that show reasoning on the hard cases and rerun:

```python
# fewshot.py
from schema import SYSTEM

FEW_SHOT = SYSTEM + """

<example>
<document>tech notes - unit dw-45, s/n unreadable. cust bought it Mar 9 2026. pump dead; approx a cup of water left in tub. parts used: 1x drain pump @64.0. labour 60. invoiced 124.0.</document>
<extraction>product_model: DW-45 (upper case). serial_number: null (the notes say unreadable, so it is
absent, not "unreadable"). purchase_date: 2026-03-09 (abbreviated month normalised). calculated_total: 64.0 + 60 = 124.0, matches,
conflict_detected: false. "approx a cup" stays in failure_description as written.</extraction>
</example>

<example>
<document>WARRANTY CLAIM FORM ... Date of purchase (DD/MM/YYYY): 04/02/2026 ... TOTAL CLAIMED: 210.00 (rows sum to 200.00)</document>
<extraction>purchase_date: 2026-02-04, not 2026-04-02, because this form is day-first.
stated_total: 210.00 as written; calculated_total: 200.00; conflict_detected: true. Do not change stated_total.</extraction>
</example>

<example>
<document>Hello, I bought it a while ago (the receipt is attached) ... mice chewed through the cable ...</document>
<extraction>purchase_date: null, because the date is only in an attachment we don't have.
claim_type: other, claim_type_detail: "rodent damage to power cable".</extraction>
</example>"""
```

```python
# compare.py
import sys
from collections import Counter
from docs import corpus
from extract import extract
from fewshot import FEW_SHOT
from schema import SYSTEM

system = FEW_SHOT if "--fewshot" in sys.argv else SYSTEM
tally = Counter()
for d in corpus(12):
    out = extract(d["text"], system=system)
    tally[(d["format"], "first_pass_ok")] += out["attempts"] == 1
    for f in ("product_model", "serial_number", "purchase_date", "stated_total"):
        want, got = d["truth"][f], out["claim"][f]
        if want is None and got is not None:
            tally[(d["format"], "fabricated")] += 1
        elif want is not None and got is None:
            tally[(d["format"], "missed")] += 1
for key, n in sorted(tally.items()):
    print(key, n)
```

Run `python compare.py` and `python compare.py --fewshot`, and compare fabrications, misses and first-pass success per format.

### 6. Refine on a sample before you batch

Take 10 documents you haven't used yet (`corpus(110)[100:]`), run them synchronously, and fix the prompt until first-pass success stops improving. Every point of first-pass success you gain here saves resubmissions later, and each batch round trip can take hours.

### 7. A Message Batch of 100 documents

```python
# batch.py
import json
import time
import anthropic
from anthropic.types.message_create_params import MessageCreateParamsNonStreaming
from anthropic.types.messages.batch_create_params import Request
from docs import corpus
from fewshot import FEW_SHOT
from schema import CLAIM_TOOL
from validate import check

client = anthropic.Anthropic()
DOCS = {d["id"]: d for d in corpus(100)}


def params(text: str, max_tokens: int = 2000, tool_name: str = "record_warranty_claim"):
    return MessageCreateParamsNonStreaming(
        model="claude-haiku-5-5", max_tokens=max_tokens, system=FEW_SHOT, tools=[CLAIM_TOOL],
        tool_choice={"type": "tool", "name": tool_name},
        messages=[{"role": "user", "content": f"<document>\n{text}\n</document>"}])


requests = [Request(custom_id=cid, params=params(d["text"])) for cid, d in DOCS.items()]
requests[17] = Request(custom_id="claim-017", params=params(DOCS["claim-017"]["text"], tool_name="record_claim_v2"))  # a deliberate bad request
requests[42] = Request(custom_id="claim-042", params=params(DOCS["claim-042"]["text"], max_tokens=60))              # will be cut off

batch = client.messages.batches.create(requests=requests)
submitted = time.time()
while (batch := client.messages.batches.retrieve(batch.id)).processing_status != "ended":
    print(batch.request_counts)
    time.sleep(60)
print(f"batch ended after {(time.time() - submitted) / 60:.1f} min")

results, retry = {}, {}
for res in client.messages.batches.results(batch.id):          # order is not guaranteed: key by custom_id
    out = res.result
    if out.type == "succeeded" and out.message.stop_reason == "tool_use":
        block = next(b for b in out.message.content if b.type == "tool_use")
        results[res.custom_id] = {"claim": block.input, "issues": [i.__dict__ for i in check(block.input)]}
    elif out.type == "succeeded":
        retry[res.custom_id] = f"stop_reason={out.message.stop_reason}"        # e.g. max_tokens: raise the limit
    elif out.type == "errored":
        retry[res.custom_id] = out.error.error.type                             # invalid_request_error: fix first
    else:
        retry[res.custom_id] = out.type                                          # expired or canceled
print("to resubmit:", retry)

# Resubmit only the failures, with the fix each one needs. Synchronous here, for the SLA reason in step 8.
for cid in retry:
    r = client.messages.create(**params(DOCS[cid]["text"], max_tokens=4000))
    block = next(b for b in r.content if b.type == "tool_use")
    results[cid] = {"claim": block.input, "issues": [i.__dict__ for i in check(block.input)]}

json.dump(results, open("results.json", "w"), indent=1)
print(len(results), "of", len(DOCS), "documents extracted")
```

The two sabotaged requests show the two failure shapes: `claim-017` comes back `errored` with `invalid_request_error` (fix the request before resending), and `claim-042` comes back `succeeded` but with `stop_reason` `max_tokens` (a truncated tool call you must not use). For a document that is too large for one request, the fix is to split it by section and resubmit the parts under new IDs such as `claim-017-p1` (IDs allow 1–64 letters, digits, `-` and `_`).

### 8. SLA arithmetic

Your contract says every claim must be extracted within **36 hours** of arrival. Work it out on paper:

- A batch can take up to 24 hours. Validation, resubmitting failures synchronously and loading results take about 2 hours. That leaves 36 − 24 − 2 = **10 hours** as the longest a document may wait before it is submitted. Submitting every 8 hours (three batches a day) gives a 2-hour margin.
- If failures were resubmitted in the *next* batch instead, the worst case becomes 8 + 24 + 24 + 2 = 58 hours. That's why `batch.py` resubmits synchronously.
- A pre-merge check or a live agent can't wait for any of this: those stay on the synchronous API.

### 9. Accuracy by segment, calibration and review routing

```python
# report.py
import json
import random
from collections import defaultdict
from docs import corpus

DOCS = {d["id"]: d for d in corpus(100)}
res = json.load(open("results.json"))
FIELDS = ["claim_type", "product_model", "serial_number", "purchase_date", "stated_total"]


def correct(field, got, want):
    if isinstance(want, float) and got is not None:
        return abs(got - want) < 0.01
    return got == want


cells, pairs = defaultdict(lambda: [0, 0]), []
for cid, r in res.items():
    d, c = DOCS[cid], r["claim"]
    for f in FIELDS:
        ok = correct(f, c[f], d["truth"][f])
        cells[(d["format"], f)][0] += ok
        cells[(d["format"], f)][1] += 1
        pairs.append((c["field_confidence"][f], ok))

overall = sum(ok for _, ok in pairs) / len(pairs)
print(f"overall field accuracy {overall:.1%}")
for (fmt, f), (ok, n) in sorted(cells.items()):
    print(f"  {fmt:6} {f:15} {ok}/{n} = {ok / n:.0%}")

# Calibrate: the lowest threshold whose auto-accepted fields are at least 98% correct on this labelled set
for t in (0.5, 0.6, 0.7, 0.8, 0.9, 0.95):
    above = [ok for conf, ok in pairs if conf >= t]
    if above and sum(above) / len(above) >= 0.98:
        print(f"threshold {t}: {len(above)}/{len(pairs)} fields auto-accepted at {sum(above) / len(above):.1%}")
        break
else:
    print("no threshold reaches 98% on this set: keep every claim in human review")

THRESHOLD = 0.9   # replace with the value printed above
queue, auto = [], defaultdict(list)
for cid, r in res.items():
    c = r["claim"]
    low = [f for f in FIELDS if c["field_confidence"][f] < THRESHOLD]
    unfixable = [i["field"] for i in r["issues"] if not i["retryable"]]
    if low or c["conflict_detected"] or unfixable:
        queue.append((cid, low, c["conflict_detected"], unfixable))
    else:
        auto[DOCS[cid]["format"]].append(cid)
print(f"{len(queue)} to human review, {sum(map(len, auto.values()))} auto-accepted")

# Ongoing QA: a stratified random sample of auto-accepted claims, the same share from every format
rng = random.Random(1)
sample = {fmt: rng.sample(ids, max(1, len(ids) // 10)) for fmt, ids in auto.items()}
print("audit sample:", sample)
```

Look for a segment the overall number hides, for example `notes / purchase_date` well below the rest while overall accuracy looks high. Don't lower human review for a segment until its own accuracy is good enough, and keep auditing a sample of auto-accepted claims from every format so a new error pattern shows up.

## What to observe

- `auto` can produce text, `any` guarantees a call to some tool, a named tool guarantees that tool. Forced choice is model-dependent; on models that reject it, strict tool use with `auto` still guarantees valid inputs when a call happens.
- Schema-valid isn't correct: wrong sums, swapped day and month, and a missing `other` detail all pass the schema and fail your checks.
- Retries with specific errors fix format and arithmetic problems. They can't produce information that isn't in the document, and pressure to fill it invites fabrication.
- Nullable fields and "see attached means absent" examples cut fabrications; the few-shot examples matter most on the format with the worst baseline.
- Batch results arrive unordered and some fail; `custom_id` is the only reliable join key, and the resubmission path decides whether you meet the SLA.
- Overall accuracy can hide a weak document type or field. Calibrated thresholds, conflict flags and unfixable issues decide what a person sees.

## Checklist

- [ ] Defined a strict extraction tool with required, nullable, enum, `other` + detail and `unclear` fields
- [ ] Compared `auto`, `any` and a forced tool, and saw the 400 from a model that rejects forced tool choice
- [ ] Validated semantics in code and retried with the document, the failed extraction and the specific errors
- [ ] Showed that retrying an absent value wastes calls or invites fabrication, and routed it to a person instead
- [ ] Measured fabrications and misses per format before and after few-shot examples
- [ ] Ran a 100-document batch, handled `errored` and truncated results by `custom_id`, and resubmitted only those
- [ ] Worked out the submission interval for a 36-hour SLA and why failures are resubmitted synchronously
- [ ] Reported accuracy by format and field, calibrated a confidence threshold on labelled data, and drew a stratified audit sample
