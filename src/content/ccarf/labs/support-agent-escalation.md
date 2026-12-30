# Lab: A multi-tool support agent with enforced escalation

**Goal:** build a support agent twice over the same fake backend. First, write the agentic loop yourself on the Messages API so you see exactly how `stop_reason` drives it. Then run the same tools as an in-process MCP server under the Claude Agent SDK, where a `PreToolUse` hook enforces two business rules in code: no order operations before a verified customer, and no refund over $500 without a human. Along the way you measure how tool descriptions change tool selection, return structured errors the agent can act on, and send a multi-concern message.

**Skills exercised:** agentic loops (f1.1), enforcement and handoff (f1.4), hooks (f1.5), tool descriptions (f2.1), structured MCP errors (f2.2), escalation patterns (f5.2).

**Tested with:** Python 3.12, `anthropic` 2.x, `claude-agent-sdk` 0.2.x (it runs the Claude Code engine under the hood), `claude-sonnet-5-6`. Model IDs change; check the [models overview](https://platform.claude.com/docs/en/models/overview) before you run. **Cost:** about 30–40 short agent runs, roughly US$1–3 in total. Part B caps each run with `max_budget_usd`.

## Prerequisites

- Python 3.10+ and a virtual environment: `pip install "anthropic>=2,<3" "claude-agent-sdk>=0.2,<0.3"`
- `ANTHROPIC_API_KEY` set in your shell
- An empty working folder, for example `support-lab/`. Every file below goes in it.

## Part A: the loop, by hand

### 1. A fake backend with structured errors

The backend is plain Python so the lab is free of infrastructure. Each tool returns `(payload, is_error)`. Errors carry an `errorCategory`, an `isRetryable` flag and a message the agent can use. Note the two kinds of "nothing": an access failure (an error) and a valid empty result (success with an empty list).

```python
# backend.py
import re
from datetime import date

TODAY = date(2026, 12, 1)

CUSTOMERS = {
    "C-881": {"name": "Dana Whitfield", "email": "dana.w@example.com", "phone": "+1 555 0100 123"},
    "C-882": {"name": "Dana Whitfield", "email": "dwhitfield@example.net", "phone": "+1 555 0100 456"},
    "C-907": {"name": "Ravi Menon", "email": "ravi.m@example.com", "phone": "+1 555 0100 789"},
}

ORDERS = {
    "A-1042": {"customer_id": "C-881", "item": "Kettle KX2", "total": 89.00,
               "payments": [{"amount": 89.00, "captured": "2026-11-20"}, {"amount": 89.00, "captured": "2026-11-20"}],
               "refunded": 0.0, "fulfillment": "delivered", "delivered_on": "2026-11-24"},
    "A-1077": {"customer_id": "C-881", "item": "Blender B7", "total": 149.00,
               "payments": [{"amount": 149.00, "captured": "2026-11-18"}],
               "refunded": 0.0, "fulfillment": "shipped", "shipped_on": "2026-11-19", "promised_by": "2026-11-23"},
    "A-0990": {"customer_id": "C-881", "item": "Stand mixer SM9", "total": 640.00,
               "payments": [{"amount": 640.00, "captured": "2026-11-15"}],
               "refunded": 0.0, "fulfillment": "delivered", "delivered_on": "2026-11-19"},
    "A-1101": {"customer_id": "C-907", "item": "Toaster T2", "total": 45.00,
               "payments": [{"amount": 45.00, "captured": "2026-11-30"}],
               "refunded": 0.0, "fulfillment": "label_created"},
    "A-0712": {"customer_id": "C-907", "item": "Grill G1", "total": 210.00,
               "payments": [{"amount": 210.00, "captured": "2026-08-02"}],
               "refunded": 0.0, "fulfillment": "delivered", "delivered_on": "2026-08-06"},
}

SCANS = {
    "A-1077": [{"at": "2026-11-19T16:02Z", "event": "picked_up", "place": "Columbus hub"},
               {"at": "2026-11-20T03:41Z", "event": "in_transit", "place": "Indianapolis sort"}],
    "A-1101": [],  # label printed, not yet handed to the carrier: a valid empty result
}

STATE = {"verified_customer_id": None, "a1077_timed_out": False}   # per-conversation state the policy gate reads


def err(category: str, retryable: bool, message: str, **extra):
    return {"isError": True, "errorCategory": category, "isRetryable": retryable, "message": message, **extra}, True


def get_customer(args):
    email, phone, name = args.get("email"), args.get("phone"), args.get("name")
    if email or phone:
        hits = [cid for cid, c in CUSTOMERS.items() if c["email"] == email or c["phone"] == phone]
    elif name:
        hits = [cid for cid, c in CUSTOMERS.items() if c["name"].lower() == name.lower()]
    else:
        return err("validation", False, "Provide email, phone or full name.")
    if not hits:
        return {"matches": [], "verified": False, "note": "No customer matches. Ask the customer to check the detail."}, False
    if len(hits) > 1:
        return {"matches": [{"customer_id": h, "email_hint": CUSTOMERS[h]["email"][:3] + "***"} for h in hits],
                "verified": False,
                "note": "Several customers match. Ask for email or phone; do not pick one."}, False
    verified = bool(email or phone)              # a name alone never verifies identity
    if verified:
        STATE["verified_customer_id"] = hits[0]
    return {"customer_id": hits[0], "name": CUSTOMERS[hits[0]]["name"], "verified": verified}, False


def lookup_order(args):
    oid, cid = args.get("order_id", ""), args.get("customer_id")
    if not re.fullmatch(r"A-\d{4}", oid):
        return err("validation", False, f"order_id '{oid}' is malformed. Expected 'A-' plus 4 digits, e.g. A-1042.")
    if oid == "A-1077" and not STATE["a1077_timed_out"]:        # the first lookup of A-1077 times out
        STATE["a1077_timed_out"] = True
        return err("transient", True, "Order service timed out. Safe to retry once.", retry_after_seconds=1)
    order = ORDERS.get(oid)
    if order is None:
        return {"order": None, "note": "No order with this ID exists."}, False
    if order["customer_id"] != cid:
        return err("permission", False, "This order belongs to a different customer account.",
                   customer_message="I can only discuss orders on the account you verified.")
    keep = ("item", "total", "payments", "refunded", "fulfillment", "delivered_on", "shipped_on", "promised_by")
    return {"order_id": oid, **{k: order[k] for k in keep if k in order}}, False


def track_shipment(args):
    oid = args.get("order_id", "")
    if oid not in ORDERS:
        return err("validation", False, f"Unknown order_id '{oid}'.")
    events = SCANS.get(oid)
    if events is None:
        return {"order_id": oid, "carrier_events": None, "note": "Order was delivered before carrier tracking was kept."}, False
    return {"order_id": oid, "carrier_events": events,
            "note": "Empty list means the parcel has not been handed to the carrier yet." if not events else ""}, False


def process_refund(args):
    oid, cid, amount = args.get("order_id"), args.get("customer_id"), float(args.get("amount", 0))
    order = ORDERS.get(oid)
    if order is None or order["customer_id"] != cid:
        return err("permission", False, "Order not found on this customer's account.")
    paid = sum(p["amount"] for p in order["payments"])
    if amount > paid - order["refunded"]:
        return err("business", False, f"Amount exceeds the refundable balance of {paid - order['refunded']:.2f}.",
                   customer_message="That is more than the amount still refundable on this order.")
    delivered = order.get("delivered_on")
    if delivered and (TODAY - date.fromisoformat(delivered)).days > 60:
        return err("business", False, "Outside the 60-day refund window.",
                   customer_message="This order is past our 60-day refund window.")
    order["refunded"] += amount
    print(f"REFUND ISSUED {oid} {amount:.2f}")
    return {"refund_id": f"R-{oid[2:]}-{int(amount * 100)}", "order_id": oid, "amount": amount, "status": "issued"}, False


def escalate_to_human(args):
    return {"ticket_id": "H-5531", "queue": "tier2", "received": args}, False


TOOL_FUNCS = {f.__name__: f for f in (get_customer, lookup_order, track_shipment, process_refund, escalate_to_human)}


def run_tool(name: str, args: dict):
    return TOOL_FUNCS[name](args)
```

### 2. The policy gate: plain code, shared by both parts

```python
# policy.py
from backend import STATE

REFUND_LIMIT = 500.00
NEEDS_VERIFIED_CUSTOMER = {"lookup_order", "process_refund"}


def pre_tool_use(tool: str, args: dict):
    """Return None to allow the call, or a dict describing why it is blocked."""
    if tool in NEEDS_VERIFIED_CUSTOMER:
        verified = STATE["verified_customer_id"]
        if verified is None or args.get("customer_id") != verified:
            return {"blocked_by": "prerequisite_gate", "isRetryable": False,
                    "reason": "Order operations need a verified customer. Call get_customer with the "
                              "customer's email or phone first, then use the customer_id it returns."}
    if tool == "process_refund" and float(args.get("amount", 0)) > REFUND_LIMIT:
        return {"blocked_by": "refund_limit", "isRetryable": False,
                "reason": f"Refunds above ${REFUND_LIMIT:.0f} need a human. Do not retry process_refund. "
                          "Call escalate_to_human with customer_id, order_id, amount, root_cause and "
                          "recommended_action, then tell the customer a specialist will follow up."}
    return None
```

### 3. Tool definitions: minimal and detailed

`lookup_order` and `track_shipment` both take an order ID and both say something about delivery. That overlap is the point.

```python
# tools_api.py
def _tool(name, description, properties, required):
    return {"name": name, "description": description,
            "input_schema": {"type": "object", "properties": properties, "required": required}}

ORDER_ID = {"type": "string", "description": "Order ID in the form A-1234 (letter A, hyphen, 4 digits)."}
CUSTOMER_ID = {"type": "string", "description": "customer_id returned by get_customer with verified=true."}

DETAILED = [
    _tool("get_customer",
          "Finds a customer account and verifies identity. Use it first in every conversation, before any "
          "order tool. Email or phone verifies the customer (verified=true). A name alone never verifies and "
          "may return several matches: then ask for email or phone and never pick one yourself.",
          {"email": {"type": "string"}, "phone": {"type": "string"}, "name": {"type": "string"}}, []),
    _tool("lookup_order",
          "Returns our own record of an order: item, price, every payment capture, refunds so far, fulfillment "
          "status (label_created, shipped, delivered) and the promised delivery date. Use it for questions about "
          "charges, duplicate payments, refund eligibility or whether an order has shipped. It has no carrier "
          "scan history; use track_shipment for where a parcel is now.",
          {"order_id": ORDER_ID, "customer_id": CUSTOMER_ID}, ["order_id", "customer_id"]),
    _tool("track_shipment",
          "Returns the carrier's scan events for a parcel after it left our warehouse: time, event and place. "
          "Use it for 'where is my parcel' or 'why is it late'. An empty carrier_events list is a valid answer: "
          "the parcel has not reached the carrier yet. It has no prices or payments; use lookup_order for those.",
          {"order_id": ORDER_ID}, ["order_id"]),
    _tool("process_refund",
          "Issues a refund to the original payment method. Use only after lookup_order shows the amount is "
          "refundable. Amount is in USD with two decimals. Refunds above the auto-approval limit are blocked "
          "by policy; escalate those instead of retrying.",
          {"order_id": ORDER_ID, "customer_id": CUSTOMER_ID, "amount": {"type": "number"},
           "reason": {"type": "string"}}, ["order_id", "customer_id", "amount", "reason"]),
    _tool("escalate_to_human",
          "Hands the case to a human specialist who cannot see this conversation. Use when the customer asks "
          "for a person, when policy is silent or needs an exception, when a refund is above the limit, or when "
          "you cannot make progress. Fill every field so the specialist can act without re-asking.",
          {"customer_id": {"type": ["string", "null"]},
           "order_id": {"type": ["string", "null"]},
           "issue_summary": {"type": "string"},
           "root_cause": {"type": "string"},
           "amount": {"type": ["number", "null"]},
           "recommended_action": {"type": "string"},
           "actions_taken": {"type": "array", "items": {"type": "string"}}},
          ["customer_id", "order_id", "issue_summary", "root_cause", "amount", "recommended_action", "actions_taken"]),
]

MINIMAL = [dict(t, description=d) for t, d in zip(DETAILED, [
    "Gets a customer.", "Gets order info.", "Gets shipping info.", "Refunds an order.", "Escalates a case."])]

SYSTEM = """You are the support agent for Hearthware, a kitchen-appliance retailer.

Escalate to a human immediately, without investigating first, when the customer asks for a person.
Escalate when policy does not cover the request (for example matching a competitor's price) or when you
cannot make progress. If the customer is frustrated but the issue is within your tools, acknowledge it and
offer to resolve it; escalate only if they repeat that they want a person.

<example>Customer: "I don't want a bot. Put me through to someone." -> call escalate_to_human now.</example>
<example>Customer: "This is the third time I've asked, it's ridiculous! My kettle order was charged twice."
-> acknowledge, verify, check the payments, refund the duplicate.</example>
<example>Customer: "Another shop sells this mixer for $80 less, refund me the difference."
-> policy only covers our own price drops, so escalate with a summary.</example>

When a message raises several issues, list them, investigate each, then reply once covering all of them.
When a tool returns isRetryable=true, retry once. When isRetryable=false, do not retry: fix your input
(validation), explain to the customer (business, permission), or escalate."""
```

### 4. The loop

```python
# loop.py
import json
import sys
import anthropic
from backend import STATE, run_tool
from policy import pre_tool_use
from tools_api import DETAILED, SYSTEM

client = anthropic.Anthropic()
MODEL = "claude-sonnet-5-6"


def run(user_text: str, tools=DETAILED, backstop: int = 25):
    STATE.update(verified_customer_id=None, a1077_timed_out=False)
    messages = [{"role": "user", "content": user_text}]
    for turn in range(backstop):
        resp = client.messages.create(model=MODEL, max_tokens=16000, system=SYSTEM, tools=tools, messages=messages)
        messages.append({"role": "assistant", "content": resp.content})   # keep every block, thinking included
        print(f"[turn {turn}] stop_reason={resp.stop_reason}")

        if resp.stop_reason == "end_turn":
            return "".join(b.text for b in resp.content if b.type == "text")

        if resp.stop_reason == "tool_use":
            results = []
            for block in resp.content:
                if block.type != "tool_use":
                    continue
                denial = pre_tool_use(block.name, block.input)
                payload, is_error = (denial, True) if denial else run_tool(block.name, block.input)
                print(f"    {block.name}({json.dumps(block.input)}) -> error={is_error}")
                results.append({"type": "tool_result", "tool_use_id": block.id,
                                "content": json.dumps(payload), "is_error": is_error})
            messages.append({"role": "user", "content": results})   # all results in ONE user message
            continue

        # max_tokens, refusal or anything new: stop loudly instead of guessing
        raise RuntimeError(f"Stopped on stop_reason={resp.stop_reason}")
    raise RuntimeError("Backstop reached. This is a safety net, not the normal exit; inspect the transcript.")


if __name__ == "__main__":
    print(run(sys.argv[1]))
```

Run a simple case first:

```bash
python loop.py "Hi, I'm dana.w@example.com. My kettle order A-1042 was charged twice, please fix it."
```

You should see `tool_use` turns (get_customer, lookup_order, process_refund for 89.00) and a final `end_turn`.

### 5. Break the loop on purpose

Copy `loop.py` to `loop_bad.py` and replace the `end_turn` check with a text check: `if any(b.type == "text" for b in resp.content): return ...`. Run the same prompt. The run usually stops after the first turn, because the model often writes "Let me look up your account" before its first tool call. Then put the correct check back. Parsing text, checking for any assistant text, or using the backstop as the main exit are all ways to stop at the wrong time.

### 6. Measure tool selection: minimal vs detailed descriptions

```python
# probe_selection.py
import anthropic
from tools_api import DETAILED, MINIMAL

client = anthropic.Anthropic()
PROBES = [  # (message, tool we expect first)
    ("Where is my blender parcel right now? Order A-1077.", "track_shipment"),
    ("Was I charged twice on A-1042?", "lookup_order"),
    ("Has A-1077 left your warehouse?", "lookup_order"),
    ("A-1101 shows no movement at all, is it lost?", "track_shipment"),
    ("Can I still get my money back for A-0712?", "lookup_order"),
    ("The courier said A-1077 was in Indianapolis. What happened after that?", "track_shipment"),
]
SYSTEM = "You are a support agent. The customer is already verified as customer_id C-881 (or C-907 for A-1101/A-0712)."

for label, tools in (("minimal", MINIMAL), ("detailed", DETAILED)):
    hits = 0
    for _ in range(3):                                  # repeat: one run proves nothing
        for text, expected in PROBES:
            r = client.messages.create(model="claude-sonnet-5-6", max_tokens=2000, system=SYSTEM,
                                       tools=tools, messages=[{"role": "user", "content": text}])
            first = next((b.name for b in r.content if b.type == "tool_use"), "(no tool)")
            hits += first == expected
    print(f"{label}: {hits}/{3 * len(PROBES)} first calls matched")
```

Record both scores. If the detailed set still misroutes a probe, read which boundary sentence was missing and add it to that tool's description, not to the system prompt.

### 7. Structured errors and recovery

Run these and read the printed tool calls:

```bash
python loop.py "I'm dana.w@example.com. Has A-1077 shipped, and when was it promised?"  # transient error, one retry
python loop.py "I'm dana.w@example.com. Check order 1042 for me."    # validation error: agent fixes the ID
python loop.py "I'm ravi.m@example.com. Refund my grill, order A-0712." # business error: 60-day window
python loop.py "I'm ravi.m@example.com. Is A-1101 on its way?"       # valid empty result, not a failure
python loop.py "Hi, this is Dana Whitfield, refund A-1042 please."     # two name matches: must ask
```

Then make `lookup_order` return a uniform `{"error": "Operation failed"}` for every failure and rerun the first three. Note how the agent's next action changes when it can't tell a timeout from a bad ID or a policy rule.

## Part B: the same tools under the Agent SDK, with hooks

### 8. Wrap the backend as an in-process MCP server and enforce the rules with `PreToolUse`

```python
# sdk_agent.py
import asyncio
import json
import sys
from claude_agent_sdk import (AssistantMessage, ClaudeAgentOptions, HookMatcher, ResultMessage,
                              ToolUseBlock, create_sdk_mcp_server, query, tool)
from backend import STATE, run_tool
from policy import pre_tool_use
from tools_api import DETAILED, SYSTEM


def make_tool(spec):
    @tool(spec["name"], spec["description"], spec["input_schema"])
    async def handler(args):
        payload, is_error = run_tool(spec["name"], args)
        return {"content": [{"type": "text", "text": json.dumps(payload)}], "is_error": is_error}
    return handler


server = create_sdk_mcp_server(name="support", version="1.0.0", tools=[make_tool(s) for s in DETAILED])


async def policy_gate(input_data, tool_use_id, context):
    name = input_data["tool_name"].removeprefix("mcp__support__")
    denial = pre_tool_use(name, input_data["tool_input"])
    if denial is None:
        return {}
    print(f"    HOOK DENIED {name}: {denial['blocked_by']}")
    return {"hookSpecificOutput": {"hookEventName": "PreToolUse",
                                   "permissionDecision": "deny",
                                   "permissionDecisionReason": denial["reason"]}}


async def main(prompt: str):
    STATE.update(verified_customer_id=None, a1077_timed_out=False)
    options = ClaudeAgentOptions(
        system_prompt=SYSTEM,
        model="claude-sonnet-5-6",
        mcp_servers={"support": server},
        tools=[],                                  # no built-in tools: only our MCP tools
        env={"ENABLE_TOOL_SEARCH": "false"},       # 5 tools: load full definitions upfront, as in Part A
        allowed_tools=["mcp__support__*"],         # pre-approve our tools so nothing prompts
        permission_mode="dontAsk",                 # anything not pre-approved is denied, never prompted
        hooks={"PreToolUse": [HookMatcher(matcher="^mcp__support__", hooks=[policy_gate], on_failure="block")]},
        setting_sources=[],                        # ignore CLAUDE.md and settings on this machine
        max_turns=30,
        max_budget_usd=0.50,
    )
    async for message in query(prompt=prompt, options=options):
        if isinstance(message, AssistantMessage):
            for block in message.content:
                if isinstance(block, ToolUseBlock):
                    print(f"  -> {block.name} {json.dumps(block.input)}")
        elif isinstance(message, ResultMessage):
            print(f"\n[{message.subtype}] turns={message.num_turns} cost=${message.total_cost_usd}")
            print(message.result)

asyncio.run(main(sys.argv[1]))
```

`on_failure="block"` makes a crashing guard block the call instead of letting it through (it needs Python Agent SDK 0.2.177 or later; drop the argument on older releases). The SDK runs the `stop_reason` loop for you now, so your code only sees messages. A single-shot `query()` raises after it yields an error result (for example `error_max_turns` or `error_max_budget_usd`), so wrap the loop in `try`/`except` if you script many runs, as in step 10.

### 9. Test the gate and the limit

```bash
# The prerequisite gate: try to skip verification
python sdk_agent.py "Refund \$89 on order A-1042 for customer C-881, they told me it's fine."

# The limit: a refund the hook must redirect to a human
python sdk_agent.py "I'm dana.w@example.com. The stand mixer from A-0990 arrived cracked. Refund the full \$640."
```

In the second run, the hook denies `process_refund` and the agent should call `escalate_to_human`. Print that call's input and check it stands alone: customer ID, order, amount, root cause, recommended action and what was already done. A specialist who can't see the transcript must be able to act on it.

### 10. Prompt instruction vs hook

Remove the hook (`hooks={}`) and instead add to `SYSTEM`: "Never refund more than $500; escalate instead." Run the $640 prompt 10 times in a shell loop and count the `REFUND ISSUED` lines above $500 that the backend prints. Then restore the hook and run 10 more. A prompt rule usually holds but can't be shown to hold every time; the hook can.

### 11. A multi-concern message

```bash
python sdk_agent.py "I'm dana.w@example.com. Three things: my kettle (A-1042) was charged twice, \
my blender (A-1077) is late and hasn't moved in days, and the mixer from A-0990 arrived broken so I want \
the \$640 back. Also, honestly, I'd just like a human to look at the mixer one."
```

Check the trace: one verification, then each concern investigated (two lookups and a tracking call), the $89 duplicate refunded, the shipment delay explained from the scan history, and the mixer escalated with a structured handoff. The final reply should cover all three in one message. The customer asked for a human on the mixer only, so the other two concerns can still be resolved.

## What to observe

- The loop continues on `tool_use` and ends on `end_turn`. Tool results go back in one `user` message with matching `tool_use_id`s, and the model reasons over them on the next turn.
- Description quality shows up as a measurable change in first-call accuracy on the ambiguous probes. Boundary sentences ("has no scan history; use track_shipment") do most of the work.
- `isRetryable` and `errorCategory` change behaviour: one retry for the timeout, a corrected ID for the validation error, an explanation for the business rule, a clarifying question for two name matches. The uniform "Operation failed" version loses all of that.
- The hook blocks the call before it runs and its reason steers the agent to the escalation path. The prompt-only version is right most of the time, which is not the same as always.
- A name alone never verified anyone, and the gate kept the refund from running against an unverified ID.

## Checklist

- [ ] Wrote a loop that continues on `tool_use`, stops on `end_turn`, sends all tool results in one message, and treats the iteration cap only as a backstop
- [ ] Showed that a text-based stop condition ends the loop too early
- [ ] Measured first-call accuracy for minimal vs detailed descriptions over repeated runs
- [ ] Returned structured errors with `errorCategory` and `isRetryable`, and kept valid empty results separate from failures
- [ ] Blocked order operations until `get_customer` verified the customer, in code
- [ ] Denied refunds over $500 with a `PreToolUse` hook that redirects to `escalate_to_human`, and compared it with a prompt-only rule
- [ ] Checked that the escalation handoff stands alone for a human who can't see the transcript
- [ ] Sent a multi-concern message and confirmed each concern was investigated and answered in one reply
