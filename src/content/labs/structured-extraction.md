# Lab: Schema-enforced extraction with a validation-retry loop

**Goal:** extract invoice data into a strict JSON schema using structured outputs, then add a business-rule validation layer that feeds errors back to Claude and retries a bounded number of times before escalating to a human.

**Skills exercised:** prompting technique selection — structured outputs (d2.3), guardrail placement in code (d5.1), reliability controls (d3.8).

## Prerequisites

- Python 3.10+, `pip install anthropic pydantic`
- `ANTHROPIC_API_KEY` set
- Three sample invoice texts (provided below)

> Note on "forced tool use": on Claude Opus 5.5 and Claude Sonnet 5.5, `tool_choice` of type `any` or `tool` returns a 400. Use structured outputs (`output_config.format`) or a tool with `strict: true` and `tool_choice: auto`. This lab uses structured outputs.

## Steps

### 1. Define the schema twice: JSON Schema for the API, Pydantic for business rules

The schema guarantees *shape*. It cannot guarantee that line items add up to the total — that is a business rule you check in code.

```python
# models.py
from datetime import date
from pydantic import BaseModel, field_validator, model_validator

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

    @model_validator(mode="after")
    def totals_match(self):
        computed = round(sum(li.quantity * li.unit_price for li in self.line_items), 2)
        if abs(computed - self.total) > 0.01:
            raise ValueError(f"line items sum to {computed} but total is {self.total}")
        return self
```

### 2. Call the API with structured outputs

```python
# extract.py
import json
import anthropic
from pydantic import ValidationError
from models import INVOICE_SCHEMA, Invoice

client = anthropic.Anthropic()
MODEL = "claude-opus-5-5"
SYSTEM = ("Extract the invoice into the schema. Use ISO dates. Copy numbers exactly as printed. "
          "If a value is ambiguous, choose the reading that makes line items sum to the total.")

def call(messages):
    resp = client.messages.create(
        model=MODEL,
        max_tokens=4000,
        system=SYSTEM,
        messages=messages,
        output_config={"format": {"type": "json_schema", "schema": INVOICE_SCHEMA}},
    )
    if resp.stop_reason in ("refusal", "max_tokens"):
        raise RuntimeError(f"unusable response: stop_reason={resp.stop_reason}")
    text = next(b.text for b in resp.content if b.type == "text")
    return resp, json.loads(text)  # shape is guaranteed by the schema

def extract(invoice_text: str, max_attempts: int = 3):
    messages = [{"role": "user", "content": f"<invoice>\n{invoice_text}\n</invoice>"}]
    for attempt in range(1, max_attempts + 1):
        resp, data = call(messages)
        try:
            return Invoice.model_validate(data), attempt
        except ValidationError as e:
            errors = "; ".join(f"{'.'.join(map(str, err['loc']))}: {err['msg']}" for err in e.errors())
            print(f"  attempt {attempt} failed validation: {errors}")
            # Feed the specific errors back; keep the model's previous answer in context.
            messages += [
                {"role": "assistant", "content": [b for b in resp.content]},
                {"role": "user", "content": f"Your extraction failed validation: {errors}. "
                                            "Re-read the invoice and return a corrected extraction."},
            ]
    return None, max_attempts  # caller routes to human review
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
        inv, attempts = extract(text)
        status = "OK" if inv else "ESCALATE TO HUMAN"
        print(f"{name:12} {status} after {attempts} attempt(s)")
        if inv:
            print("   ", inv.model_dump_json())
```

### 4. Measure

Run each sample 5 times and record: first-attempt pass rate, final pass rate, and how many end in escalation. The `wrong_total` invoice is genuinely inconsistent (10 × 99 ≠ 900) — the correct system behaviour is **escalation**, not a "fixed" number.

## What to observe

- Every response parses: structured outputs remove JSON syntax and missing-field errors entirely.
- Schema-valid is not the same as correct: the totals check catches errors the schema cannot express.
- Specific error feedback ("line items sum to 22.5 but total is 22.59") converges faster than "try again".
- Retries are bounded; an inconsistent source document should route to a human rather than be forced through.

## Checklist

- [ ] Extraction uses `output_config.format` with a JSON Schema that has `required` and `additionalProperties: false`
- [ ] Business rules (ISO date, totals reconciliation, non-empty items) are enforced in code, not in the prompt only
- [ ] Validation errors are fed back verbatim and retries are capped
- [ ] The inconsistent invoice ends in human escalation rather than a fabricated total
- [ ] Recorded first-attempt and final pass rates over repeated runs
