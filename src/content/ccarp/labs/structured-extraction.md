# Lab: Schema-enforced extraction with a validation-retry loop

**Goal:** extract invoice data into a strict JSON schema using structured outputs, then add a business-rule validation layer that feeds errors back to Claude and retries a bounded number of times before escalating to a human.

**Skills exercised:** prompting technique selection — structured outputs (d2.3), guardrail placement in code (d5.1), reliability controls (d3.8).

**Tested with:** Python 3.12, `anthropic` 2.x, `pydantic` 2.x, Claude Opus 5.5. Model IDs, prices and parameter names change; check the docs before you run. **Cost:** 3 samples × 5 runs × up to 3 attempts of ~1K tokens each is well under US$1.

## Prerequisites

- Python 3.10+, `pip install "anthropic>=2,<3" "pydantic>=2,<3"`
- `ANTHROPIC_API_KEY` set
- Three sample invoice texts (provided below)

> Note on "forced tool use": on Claude Opus 5.5/5.6, Claude Sonnet 5.5/5.6 and Claude Fable 5.1/5.2, `tool_choice` of type `any` or `tool` returns a 400. Use structured outputs (`output_config.format`) or a tool with `strict: true` and `tool_choice: auto`. This lab uses structured outputs.

## Steps

### 1. Define the schema twice: JSON Schema for the API, Pydantic for format rules

The schema guarantees *shape*. It cannot guarantee that the numbers are the ones printed on the invoice, or that line items add up to the total. Those are business rules you check in code. Keep two kinds of rule apart:

- **Extraction errors** (a date not in ISO form, a number that isn't printed anywhere in the document): the model made a mistake, so a retry with specific feedback can fix it.
- **Source inconsistencies** (the printed line items don't add up to the printed total): the document itself is wrong. Retrying would only teach the model to "fix" a printed number, so these go straight to a human.

```python
# models.py
from datetime import date
from pydantic import BaseModel, field_validator

INVOICE_SCHEMA = {
    "type": "object",
    "properties": {
        "vendor": {"type": "string"},
        "invoice_number": {"type": "string"},
        "invoice_date": {"type": "string", "description": "ISO 8601 date, YYYY-MM-DD"},
        "currency": {"type": "string", "enum": ["USD", "EUR", "GBP"]},
        "line_items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "description": {"type": "string"},
                    "quantity": {"type": "number"},
                    "unit_price": {"type": "number"},
                },
                "required": ["description", "quantity", "unit_price"],
                "additionalProperties": False,
            },
        },
        "total": {"type": "number"},
    },
    "required": ["vendor", "invoice_number", "invoice_date", "currency", "line_items", "total"],
    "additionalProperties": False,
}

class LineItem(BaseModel):
    description: str
    quantity: float
    unit_price: float

class Invoice(BaseModel):
    vendor: str
    invoice_number: str
    invoice_date: date            # rejects "March 3rd" or "03/04/25"
    currency: str
    line_items: list[LineItem]
    total: float

    @field_validator("line_items")
    @classmethod
    def non_empty(cls, v):
        if not v:
            raise ValueError("line_items must not be empty")
        return v
```

```python
# rules.py — business rules enforced in code
import re

def printed_numbers(text: str) -> set[float]:
    """Every number printed in the document. Handles decimal commas such as 4,20."""
    return {float(m.replace(",", ".")) for m in re.findall(r"\d+(?:[.,]\d+)?", text)}

def ungrounded_numbers(inv, source: str) -> list[str]:
    """Extraction error: a value the model produced that does not appear in the source."""
    printed = printed_numbers(source)
    values = [("total", inv.total)]
    for i, li in enumerate(inv.line_items):
        values += [(f"line_items.{i}.quantity", li.quantity), (f"line_items.{i}.unit_price", li.unit_price)]
    return [f"{path}={v} is not printed in the invoice"
            for path, v in values if not any(abs(v - p) < 0.005 for p in printed)]

def totals_mismatch(inv) -> str | None:
    """Source inconsistency: the printed line items do not add up to the printed total."""
    computed = round(sum(li.quantity * li.unit_price for li in inv.line_items), 2)
    if abs(computed - inv.total) > 0.01:
        return f"line items sum to {computed} but the printed total is {inv.total}"
    return None
```

### 2. Call the API with structured outputs

```python
# extract.py
import json
import anthropic
from pydantic import ValidationError
from models import INVOICE_SCHEMA, Invoice
from rules import ungrounded_numbers, totals_mismatch

client = anthropic.Anthropic()
MODEL = "claude-opus-5-5"   # model IDs change; check the models overview
SYSTEM = ("Extract the invoice into the schema. Convert dates to ISO 8601 and decimal commas to points. "
          "Copy every quantity, price and total exactly as printed, even if the line items do not add up "
          "to the total. Never change, round or recompute a printed value.")

def call(messages):
    resp = client.messages.create(
        model=MODEL,
        max_tokens=4000,
        system=SYSTEM,
        messages=messages,
        output_config={"format": {"type": "json_schema", "schema": INVOICE_SCHEMA}},
    )
    if resp.stop_reason != "end_turn":           # refusal, max_tokens, ...: nothing safe to parse
        return resp, None
    text = next((b.text for b in resp.content if b.type == "text"), None)
    return resp, (json.loads(text) if text else None)  # shape is guaranteed by the schema

def extract(invoice_text: str, max_attempts: int = 3):
    """Returns (invoice or None, attempts, escalation reason or None)."""
    messages = [{"role": "user", "content": f"<invoice>\n{invoice_text}\n</invoice>"}]
    for attempt in range(1, max_attempts + 1):
        resp, data = call(messages)
        if data is None:
            return None, attempt, f"unusable response (stop_reason={resp.stop_reason})"
        try:
            inv = Invoice.model_validate(data)
            errors = ungrounded_numbers(inv, invoice_text)
        except ValidationError as e:
            errors = [f"{'.'.join(map(str, err['loc']))}: {err['msg']}" for err in e.errors()]
        if not errors:
            mismatch = totals_mismatch(inv)
            # A faithful extraction of an inconsistent document: escalate, never retry.
            return (None, attempt, mismatch) if mismatch else (inv, attempt, None)
        print(f"  attempt {attempt} extraction errors: {'; '.join(errors)}")
        # Feed the specific errors back; keep the model's previous answer in context.
        messages += [
            {"role": "assistant", "content": resp.content},
            {"role": "user", "content": f"Your extraction has errors: {'; '.join(errors)}. Re-read the invoice "
                                        "and fix only these fields. Do not change any other printed value."},
        ]
    return None, max_attempts, "extraction still invalid after retries"
```

### 3. Run it on clean and messy inputs

```python
SAMPLES = {
    "clean": """ACME Tools Ltd  Invoice #INV-1042  Date: 2026-03-04  Currency: USD
2 x Hammer @ 15.00
1 x Saw @ 32.50
TOTAL: 62.50""",
    "messy_date": """Globex GmbH — Rechnung Nr. 88-17 — 4. März 2026 — EUR
3 Stk. Kabel à 4,20 ; 1 Stk. Adapter à 9,90 — Summe 22,50""",
    "wrong_total": """Initech LLC Invoice 5531 dated 2026-02-28 (USD)
10 x Licence @ 99.00
Total due: 900.00""",
}

if __name__ == "__main__":
    for name, text in SAMPLES.items():
        inv, attempts, reason = extract(text)
        status = "OK" if inv else f"ESCALATE TO HUMAN ({reason})"
        print(f"{name:12} {status} after {attempts} attempt(s)")
        if inv:
            print("   ", inv.model_dump_json())
```

### 4. Measure

Run each sample 5 times and record: first-attempt pass rate, final pass rate, and how many end in escalation (and why). The `wrong_total` invoice is genuinely inconsistent (10 × 99 = 990, not 900). The correct behaviour is **escalation on the first attempt**, with the printed values 10, 99.00 and 900.00 intact.

Then break it on purpose: change `SYSTEM` to "If a value is ambiguous, choose the reading that makes line items sum to the total" and move `totals_mismatch` into the retry loop. Run `wrong_total` again. You'll likely see the model rewrite a printed number (for example `unit_price: 90.0`) to make the totals check pass. On this tiny invoice the grounding check flags the rewrite (90 isn't printed anywhere), so the run burns its retries and escalates late. Now also comment out the `ungrounded_numbers` call: the fabricated price passes and the run prints OK. And grounding is only a partial net: it misses a rewrite whose new value happens to appear elsewhere in the document, which is common on real invoices full of amounts, dates and codes. That's why source inconsistencies must escalate rather than retry.

## What to observe

- Responses parse: structured outputs remove JSON syntax and missing-field errors in practice. (In rare cases output can still miss the schema; on models later than Claude 5.5 that response ends with `stop_reason: "schema_enforcement_failed"`, which `call()` already routes to escalation.)
- Schema-valid is not the same as correct: the grounding and totals checks catch errors the schema cannot express.
- Specific error feedback ("invoice_date: Input should be a valid date") converges faster than "try again".
- Retries are for extraction mistakes. A document that contradicts itself goes to a human; asking the model to "correct" it invites a fabricated number.
- A refusal or truncated response is routed to escalation instead of crashing the batch.

## Checklist

- [ ] Extraction uses `output_config.format` with a JSON Schema that has `required` and `additionalProperties: false`
- [ ] Business rules (ISO date, non-empty items, every number grounded in the source, totals reconciliation) are enforced in code, not in the prompt only
- [ ] Extraction errors are fed back verbatim and retries are capped; source inconsistencies escalate without a retry
- [ ] The inconsistent invoice ends in human escalation with its printed values unchanged, and a refusal also routes to escalation
- [ ] Recorded first-attempt and final pass rates over repeated runs
