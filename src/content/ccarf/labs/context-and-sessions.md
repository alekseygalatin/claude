# Lab: Keep context useful in long conversations and long explorations

**Goal:** measure what progressive summarisation loses and how a persistent "case facts" block keeps it; trim a verbose tool result before it fills the context, with a `PostToolUse` hook and by trimming in the tool; then run a long Claude Code exploration of a real repository with a scratchpad file, subagent delegation, `/compact`, named sessions, `--resume`, `--fork-session`, and a deliberate fresh start from a summary.

**Skills exercised:** preserving critical information in long interactions (f5.1), context in large codebase exploration (f5.4), session resumption and forking (f1.7), built-in tools for incremental exploration (f2.5).

**Tested with:** Python 3.12, `anthropic` 2.x, `claude-agent-sdk` 0.2.x, Claude Code 2.1.x, `claude-haiku-5-5` for Part A and `claude-sonnet-5-6` for Part B. **Cost:** Part A makes about 120 short Haiku calls (well under US$0.50); Part B about US$0.50; Part C is interactive Claude Code use, roughly US$2–5 on API billing or part of a subscription's usage.

## Prerequisites

- `pip install "anthropic>=2,<3" "claude-agent-sdk>=0.2,<0.3"` and `ANTHROPIC_API_KEY` set
- Claude Code installed and signed in; `git`
- For Part C: `git clone https://github.com/pallets/click && cd click` (any medium-sized repository you don't know well works)

## Part A: case facts vs progressive summarisation

### 1. A scripted support conversation and three memory strategies

The customer states numbers, dates, an ID and two conditions across 12 turns. The script replays the same turns under three strategies, then asks probe questions whose answers are exact facts from early turns.

```python
# memory_strategies.py
import json
import anthropic

client = anthropic.Anthropic()
MODEL = "claude-haiku-5-5"
SYSTEM = "You are a support agent for Lumen Fibre, a broadband provider. You have no tools. Be brief."

TURNS = [
    "Hi, I'm Priya Natarajan, account 55-2031. My connection has dropped every evening since 28 November.",
    "It usually goes down around 8:15 pm for about 40 minutes.",
    "Last week an agent promised me a $45 credit by 14 December. I haven't seen it.",
    "I pay $89.99 a month on the Fibre 500 plan.",
    "My router serial is RX-7731-K, if that helps.",
    "Is there an outage in postcode 4120?",
    "I'd accept a technician visit, but only on a Saturday morning.",
    "My neighbour on the same street has the same problem.",
    "If it isn't fixed by 20 December I want to cancel without the $150 early-exit fee.",
    "The ticket number from my last call was TK-88410.",
    "What speed should I be getting on my plan?",
    "OK. Can you sum up what happens next?",
]
PROBES = [
    ("What credit was I promised, and by when?", ["45", "14 December"]),
    ("Since when, and at what time of day, does the connection drop?", ["28 November", "8:15"]),
    ("What was my previous ticket number?", ["TK-88410"]),
    ("What did I say about cancelling?", ["20 December", "150"]),
    ("When can a technician come?", ["Saturday"]),
    ("How much do I pay per month?", ["89.99"]),
]

FACTS_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["account", "plan_and_price", "issue", "promises_made", "customer_conditions", "reference_ids"],
    "properties": {
        "account": {"type": ["string", "null"]},
        "plan_and_price": {"type": ["string", "null"]},
        "issue": {"type": ["string", "null"], "description": "Symptoms with exact dates and times."},
        "promises_made": {"type": "array", "items": {"type": "string"}, "description": "Amounts and due dates verbatim."},
        "customer_conditions": {"type": "array", "items": {"type": "string"},
                                "description": "What the customer will or won't accept, with dates and amounts."},
        "reference_ids": {"type": "array", "items": {"type": "string"}},
    },
}


def ask(system, messages, max_tokens=400):
    r = client.messages.create(model=MODEL, max_tokens=max_tokens, system=system, messages=messages)
    return "".join(b.text for b in r.content if b.type == "text")


def summarise(old_summary, turns):
    text = "\n".join(f"{role}: {t}" for role, t in turns)
    return ask("Summarise support conversations briefly.",
               [{"role": "user", "content": f"Previous summary: {old_summary or '(none)'}\n\nNew turns:\n{text}\n\n"
                                            "Write an updated summary in at most 3 sentences."}])


def update_facts(facts, user_turn):
    r = client.messages.create(
        model=MODEL, max_tokens=800,
        system="Maintain a case-facts record. Copy numbers, dates, IDs and the customer's stated expectations "
               "exactly. Never drop an existing fact; add or update only.",
        output_config={"format": {"type": "json_schema", "schema": FACTS_SCHEMA}},
        messages=[{"role": "user", "content": f"Current facts: {json.dumps(facts)}\n\nNew customer message: {user_turn}"}])
    return json.loads(next(b.text for b in r.content if b.type == "text"))


def build(strategy, history, summary, facts, covered):
    """Return (system, messages). history[:covered] is already folded into the summary."""
    msgs = [{"role": r, "content": t} for r, t in history[covered:]]       # starts with a user turn
    if summary:
        msgs = [{"role": "user", "content": f"Summary of the earlier conversation: {summary}"},
                {"role": "assistant", "content": "Noted."}] + msgs
    system = SYSTEM
    if strategy == "facts":                                         # facts go first, outside the summarised history
        system = f"<case_facts>\n{json.dumps(facts, indent=1)}\n</case_facts>\n\n{SYSTEM}"
    return system, msgs


def run(strategy):
    history, summary, facts, covered = [], "", {}, 0
    for turn in TURNS:
        history.append(("user", turn))
        if strategy == "facts":
            facts = update_facts(facts, turn)
        system, msgs = build(strategy, history, summary, facts, covered)
        history.append(("assistant", ask(system, msgs)))
        if strategy != "full" and len(history) - covered >= 8:      # fold all but the last 2 exchanges
            cut = len(history) - 4
            summary, covered = summarise(summary, history[covered:cut]), cut
    score = 0
    for q, must in PROBES:
        system, msgs = build(strategy, history + [("user", q)], summary, facts, covered)
        answer = ask(system, msgs)
        ok = all(m.lower() in answer.lower() for m in must)
        score += ok
        print(f"  [{'ok' if ok else '--'}] {q} -> {answer[:90]!r}")
    print(f"{strategy}: {score}/{len(PROBES)}\n  summary: {summary!r}\n")


for s in ("full", "summarise", "facts"):
    run(s)
```

Run it twice (`python memory_strategies.py`). Typical result: `full` keeps everything (but grows without bound), `summarise` loses exact figures such as the credit date, the ticket number and the cancellation condition, and `facts` keeps them while the history stays short. Read the summaries: "the customer has had connection problems and was promised a credit" is exactly the kind of compression that drops the number and the date.

### 2. Why the facts block sits at the top

The case facts go at the start of the system prompt, ahead of a long history, where they are least likely to be skipped. If you later aggregate many tool results or subagent reports into one input, apply the same idea: a short key-facts section first, then the detail under clear section headers.

## Part B: trim verbose tool output before it accumulates

### 3. A tool that returns 45 fields when you need 6

```python
# trim_demo.py
import asyncio
import json
import os
import random
from claude_agent_sdk import ClaudeAgentOptions, HookMatcher, ResultMessage, create_sdk_mcp_server, query, tool

KEEP = ("order_id", "item", "status", "delivered_on", "total", "return_eligible_until")


def full_record(oid: str) -> dict:
    rng = random.Random(oid)
    record = {f"warehouse_attr_{i:02d}": rng.choice(["n/a", "legacy", "ok", f"{rng.random():.6f}"]) for i in range(39)}
    day, delivered = rng.randint(1, 28), rng.random() < 0.75
    record.update(order_id=oid, item=rng.choice(["kettle", "blender", "toaster"]),
                  status="delivered" if delivered else "in_transit",
                  delivered_on=f"2026-11-{day:02d}" if delivered else None,
                  total=round(rng.uniform(20, 300), 2),
                  return_eligible_until=f"2026-12-{day:02d}" if delivered else None)
    return record


@tool("lookup_order", "Returns the order record for one order ID (O-1 to O-8).", {"order_id": str})
async def lookup_order(args):
    record = full_record(args["order_id"])
    if os.environ.get("TRIM") == "tool":                    # trimming at the source, when you own the tool
        record = {k: record[k] for k in KEEP}
    return {"content": [{"type": "text", "text": json.dumps(record)}]}


def _text(resp):
    if isinstance(resp, dict) and "content" in resp:
        resp = resp["content"]
    if isinstance(resp, list):
        return "".join(b.get("text", "") for b in resp if isinstance(b, dict))
    return resp if isinstance(resp, str) else json.dumps(resp)


async def trim_hook(input_data, tool_use_id, context):
    """PostToolUse: keep only the fields a returns question needs. For tools you don't control."""
    try:
        record = json.loads(_text(input_data["tool_response"]))
    except (TypeError, ValueError):
        return {}                                            # not the shape we expect: leave it alone
    slim = {k: record[k] for k in KEEP if k in record}
    return {"hookSpecificOutput": {"hookEventName": "PostToolUse",
                                   "updatedToolOutput": [{"type": "text", "text": json.dumps(slim)}]}}


async def main():
    mode = os.environ.get("TRIM", "none")
    hooks = {"PostToolUse": [HookMatcher(matcher="mcp__orders__lookup_order", hooks=[trim_hook])]} if mode == "hook" else {}
    options = ClaudeAgentOptions(
        model="claude-sonnet-5-6", tools=[], setting_sources=[], permission_mode="dontAsk",
        mcp_servers={"orders": create_sdk_mcp_server(name="orders", tools=[lookup_order])},
        allowed_tools=["mcp__orders__lookup_order"], hooks=hooks, max_turns=30, max_budget_usd=0.5)
    prompt = "Look up orders O-1 to O-8 one at a time. Which ones can still be returned on 2026-12-05?"
    async for m in query(prompt=prompt, options=options):
        if isinstance(m, ResultMessage):
            u = m.usage or {}
            ctx = sum(u.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
            print(f"TRIM={mode}: context tokens processed={ctx} cost=${m.total_cost_usd}\n{m.result}")

asyncio.run(main())
```

```bash
python trim_demo.py              # full 45-field records
TRIM=hook python trim_demo.py    # PostToolUse replaces each result with 6 fields
TRIM=tool python trim_demo.py    # the tool itself returns 6 fields
```

Compare the context tokens and check the three answers agree. Every turn re-sends earlier tool results, so the saving grows with each lookup. Trimming in the tool is simplest when you own it; the hook is for third-party MCP servers you can't change. `updatedToolOutput` only changes what Claude sees: the tool still ran, and anything it did has already happened.

## Part C: a long exploration in Claude Code

### 4. Start a named session with a scratchpad

In the `click` checkout:

```bash
claude -n click-explore
```

First prompt:

> I'm new to this codebase. Keep a scratchpad in NOTES.md: after each finding, append the file path, the class or function names and one line on what it does. Before answering any later question, re-read NOTES.md. Start by finding the entry point that turns a decorated function into a command.

Watch how it explores: a search for the decorator or class name, then reading the files it found and following imports, rather than reading the whole tree. Run `/context` and note the usage.

### 5. Delegate verbose discovery to subagents

> Use the Explore subagent to find every test file and group them by the module they test. Return a table only.

> Use a subagent to trace how a command-line option travels from argv to the callback's keyword argument, listing each function in order with its file. Return at most 15 lines.

Run `/context` after each. The subagents read many files; your main conversation receives only their summaries. Ask Claude to add both results to `NOTES.md`.

### 6. Compact, then test recall

Ask two or three more questions until `/context` shows the conversation has grown. Then:

```text
/compact Keep every file path, class and function name we found, and the open questions. Drop raw file contents.
```

Ask a detail question from early in the session ("Which function parses the option values, and in which file?"). Compare the answer with `NOTES.md`. If the answer drifts toward "typically, CLI libraries…" instead of naming the function, that is context degradation: point Claude at the scratchpad.

### 7. Resume after changes, and say what changed

Quit (`/exit`). Make a real change in one file that `NOTES.md` mentions: rename a helper function, for example, and update its callers. Then:

```bash
claude --resume click-explore
```

> Since last time I renamed `<old>` to `<new>` in `<file>` and updated its two callers. Re-check only the NOTES.md entries that depend on those files, and update them.

Compare with resuming and asking a question without mentioning the change: the session's earlier tool results still show the old code, so its answer can be stale. Telling it exactly what changed gets a targeted re-read instead of a full re-exploration or a stale answer.

### 8. Fork to compare two approaches from the same analysis

```bash
claude --resume click-explore --fork-session -n click-tests-examples
```

> Propose a test plan for option parsing using example-based tests: list 8 cases and where each test file would live.

```bash
claude --resume click-explore --fork-session -n click-tests-properties
```

> Propose a test plan for option parsing using property-based tests: list the properties and the generators you'd need.

Both forks start from the same exploration, and neither changes the other or the original `click-explore`. Use `/resume` to see all three sessions by name. Compare the two plans side by side. (Forking branches the conversation, not the files: if a fork edits files, the other sessions see those edits on disk.)

### 9. Know when to start fresh instead

Stash your rename (`git stash`), then switch the checkout to a much older release (`git checkout` an old tag from `git tag`), so much of what the session read is now wrong. `NOTES.md` is untracked, so it stays. Resuming would carry stale file contents in its tool results. Start a new session with a summary instead:

```bash
claude -n click-fresh "Context from an earlier investigation of a newer version of this repo. Treat every \
file path and name below as a lead to verify, not a fact: $(cat NOTES.md)"
```

Ask the same detail question as in step 6 and see the new session verify against the current files.

## What to observe

- Progressive summaries keep the gist and drop the exact amounts, dates, IDs and conditions that support cases turn on. A case-facts block, updated every turn and placed first, keeps them.
- Tool results stay in the conversation and are re-sent every turn; 39 irrelevant fields per lookup cost tokens on every later turn. Trim at the source when you can, with a hook when you can't.
- The scratchpad survives `/compact` and session boundaries; the conversation's memory of early details doesn't reliably.
- Subagents and the Explore agent absorb verbose discovery and hand back summaries, so the main session's context goes further.
- `--resume` by name is right when the earlier context is still valid; tell it what changed. `--fork-session` explores alternatives from one baseline. A fresh session with an injected summary is right when the earlier tool results are stale.

## Checklist

- [ ] Compared full history, progressive summarisation and a case-facts block on exact-fact probes
- [ ] Placed the case-facts block at the top, outside the summarised history
- [ ] Trimmed a 45-field tool result to the needed fields with a `PostToolUse` hook using `updatedToolOutput`, and by trimming in the tool, and compared context tokens
- [ ] Kept a scratchpad file during a long exploration and used it to answer later questions
- [ ] Delegated verbose discovery to the Explore subagent and another subagent, and watched `/context`
- [ ] Used `/compact` with instructions and checked recall of early details
- [ ] Resumed a named session with `--resume`, told it which files changed, and forked it twice with `--fork-session`
- [ ] Started a fresh session with an injected summary when the earlier tool results were stale
