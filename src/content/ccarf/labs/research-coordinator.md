# Lab: A research coordinator with subagents, provenance and partial failure

**Goal:** build a coordinator agent with the Claude Agent SDK that delegates to three subagents defined with `AgentDefinition`: a source researcher, a document analyst and a synthesizer. You pass context explicitly in each subagent's prompt, spawn the independent ones in parallel, require claim-source output with dates, simulate a search outage to see structured errors and coverage annotations, and check that two conflicting statistics both survive into the final report with attribution.

**Skills exercised:** coordinator-subagent orchestration (f1.2), subagent invocation and context passing (f1.3), error propagation (f5.3), provenance and conflicting sources (f5.6), scoped tools per agent (f2.3).

**Tested with:** Python 3.12, `claude-agent-sdk` 0.2.x, `claude-sonnet-5-6` for every agent. **Cost:** each full run spawns 5–7 subagents; expect US$0.30–1.00 per run and about 6 runs, so budget US$5. Every run is capped with `max_budget_usd`.

## Prerequisites

- `pip install "claude-agent-sdk>=0.2,<0.3"` and `ANTHROPIC_API_KEY` set
- An empty folder, for example `research-lab/`. All sources are fictional and local, so results are repeatable and nothing touches the web.

## Steps

### 1. A small, fictional source corpus served as MCP tools

The research question: *How widely are e-cargo bikes used for inner-city parcel delivery, and what do they cost and risk compared with vans?* Two credible sources disagree on adoption: an operator survey (14%) and a city traffic count (9%), published six months apart with different methods. One source is two years older.

```python
# corpus.py
import json
import os
from claude_agent_sdk import create_sdk_mcp_server, tool

SOURCES = {
    "nula-survey": {"url": "https://example.org/nula/operator-survey-2025", "publisher": "Nordic Urban Logistics Association",
                    "title": "Operator survey 2025", "published": "2026-03-12", "data_collected": "2025-10/2025-11",
                    "method": "self-reported survey of 41 delivery operators", "subtopic": "adoption",
                    "text": "Cargo bikes handled 14% of parcel drops in participating inner-city zones."},
    "oslo-count": {"url": "https://example.org/oslo-mobility/q2-2026-delivery-count", "publisher": "City of Oslo Mobility Office",
                   "title": "Q2 2026 delivery traffic count", "published": "2026-09-02", "data_collected": "2026-04/2026-06",
                   "method": "roadside counts at 60 points, all operators", "subtopic": "adoption",
                   "text": "Cargo bikes made 9% of observed delivery trips inside the ring road."},
    "trade-2024": {"url": "https://example.org/parcel-weekly/2024-cargo-bikes", "publisher": "Parcel Weekly",
                   "title": "Cargo bikes find a niche", "published": "2024-05-20", "data_collected": "2023",
                   "method": "journalist estimate from three operators", "subtopic": "adoption",
                   "text": "Roughly 6% of city-centre parcels now go by cargo bike."},
    "lti-costs": {"url": "https://example.org/lti/wp-2025-14", "publisher": "Lowlands Transport Institute",
                  "title": "Working paper 25-14: cost per drop", "published": "2025-11-03", "data_collected": "2025",
                  "method": "cost model calibrated on 3 operators", "subtopic": "costs",
                  "text": "Cost per drop: dense core EUR 1.90 cargo bike vs EUR 2.60 diesel van; suburbs EUR 3.10 vs EUR 2.40."},
    "ecfl-lca": {"url": "https://example.org/ecfl/lca-2026", "publisher": "European Clean Freight Lab",
                 "title": "Lifecycle emissions of last-mile vehicles", "published": "2026-01-15", "data_collected": "2025",
                 "method": "lifecycle assessment", "subtopic": "emissions",
                 "text": "Lifecycle CO2 per parcel: 21 g for e-cargo bikes, 180 g for diesel vans, 64 g for battery-electric vans."},
    "fjord-claims": {"url": "https://example.org/fjord-mutual/claims-2026", "publisher": "Fjord Mutual Insurance",
                     "title": "Courier injury claims 2026", "published": "2026-06-30", "data_collected": "2025",
                     "method": "insurer claims data", "subtopic": "safety_regulation",
                     "text": "Injury claims per million km: 4.1 for cargo-bike couriers, 2.7 for van drivers."},
    "eu-brief": {"url": "https://example.org/eu-transport/brief-ecargo", "publisher": "EU Transport Policy Brief",
                 "title": "E-cargo bike rules", "published": "2026-05-08", "data_collected": "n/a",
                 "method": "policy summary", "subtopic": "safety_regulation",
                 "text": "E-cargo bikes are capped at 250 W assist and 25 km/h; a heavier class is under consultation."},
}


def _public(sid):
    s = SOURCES[sid]
    return {"source_id": sid, **{k: s[k] for k in ("url", "publisher", "title", "published", "data_collected", "method")},
            "excerpt": s["text"]}


@tool("search_sources",
      "Searches the research corpus for one subtopic: adoption, costs, emissions or safety_regulation. "
      "Returns source metadata (url, publisher, published, data_collected, method) and an excerpt. "
      "An empty 'results' list is a successful search with no matches, not a failure.",
      {"type": "object", "properties": {"subtopic": {"type": "string",
                                                     "enum": ["adoption", "costs", "emissions", "safety_regulation"]},
                                        "query": {"type": "string"}},
       "required": ["subtopic", "query"]})
async def search_sources(args):
    outage = os.environ.get("SIMULATE_OUTAGE", "")
    if outage and args["subtopic"] == "safety_regulation":
        if outage == "generic":
            body = {"error": "search unavailable"}
        else:
            body = {"errorCategory": "transient", "failure": "timeout", "isRetryable": True,
                    "attempted": {"subtopic": args["subtopic"], "query": args["query"]},
                    "message": "Search index for safety_regulation timed out after 30 s."}
        return {"content": [{"type": "text", "text": json.dumps(body)}], "is_error": True}
    hits = [_public(sid) for sid, s in SOURCES.items() if s["subtopic"] == args["subtopic"]]
    return {"content": [{"type": "text", "text": json.dumps({"results": hits})}]}


server = create_sdk_mcp_server(name="corpus", version="1.0.0", tools=[search_sources])
```

The document analyst reads two local reports instead. Create them:

```bash
mkdir -p reports
cat > reports/oslo-pilot-final.md <<'EOF'
# Inner-city cargo bike pilot: final report (City of Oslo, published 2026-10-01)
## 3. Method
Pilot covered 3 districts, Jan-Jun 2026. Delivery counts from operator logs, cross-checked with roadside counts.
## 4. Results
4.1 In pilot districts, 11% of parcel drops were made by cargo bike (operator logs).
4.2 Average cost per drop fell 12% for operators that moved at least a quarter of drops to bikes.
## 5. Safety
5.1 Two minor collisions were reported; no serious injuries. Sample too small for a rate.
EOF
cat > reports/operator-annual.md <<'EOF'
# Kvikk Parcel annual report 2025 (published 2026-02-20)
Our bike fleet grew from 40 to 95 units [1]. Bikes now carry 17% of our inner-city volume [2].
Bike drops cost us on average EUR 1.75 against EUR 2.80 by van in the core zone [2].
## References
[1] Fleet register, Dec 2025.  [2] Internal operations data, FY2025, inner-city zone only.
EOF
```

### 2. Define the subagents and the coordinator

Each subagent gets only the tools its role needs. None of them sees the coordinator's conversation, so the output contract and every input they need live in their prompts.

```python
# coordinator.py
import asyncio
import json
import sys
import time
from claude_agent_sdk import (AgentDefinition, AssistantMessage, ClaudeAgentOptions, ResultMessage,
                              ToolResultBlock, ToolUseBlock, UserMessage, query)
from corpus import server

CLAIM_CONTRACT = """Return ONLY a JSON object:
{"scope": str, "status": "complete" | "partial" | "failed",
 "claims": [{"claim": str, "value": str | null, "source": str (URL or document path),
             "location": str | null (section or reference), "publisher": str, "published": str,
             "data_collected": str, "method": str, "excerpt": str}],
 "errors": [{"failure": str, "attempted": str, "attempts": int, "partial_results": str,
             "alternatives": [str]}]}
Never drop a claim because another source disagrees with it. Never fill a value you did not read."""

AGENTS = {
    "source-researcher": AgentDefinition(
        description="Searches the research corpus for ONE subtopic and returns claim-source JSON.",
        prompt="You research exactly the subtopic you are given using search_sources. If a search fails with "
               "isRetryable=true, retry once with a rephrased query. If it still fails, stop and report the "
               "failure in errors with what you attempted and any partial results.\n" + CLAIM_CONTRACT,
        tools=["mcp__corpus__search_sources"],
    ),
    "document-analyst": AgentDefinition(
        description="Reads the local reports in ./reports and returns claim-source JSON with section references.",
        prompt="Read every file in ./reports. Record each quantitative claim with the file path and the section "
               "number or bibliography reference it comes from. Methodology often sits in a separate section or "
               "a reference list; attach it to the claim.\n" + CLAIM_CONTRACT,
        tools=["Read", "Glob"],
    ),
    "synthesizer": AgentDefinition(
        description="Writes the final brief from claim-source JSON it is given. Has no research tools.",
        prompt="You receive claim-source JSON in your prompt and nothing else. Write a brief with sections: "
               "Established findings, Contested findings, Coverage gaps, Sources. Keep every claim's source and "
               "date. When sources disagree, show each value with its source, date and method side by side, and "
               "say whether dates or methods explain the gap. Put cost comparisons in a table; keep policy "
               "points as a list. Do not research or invent anything.",
        tools=[],
    ),
}

COORDINATOR = """You coordinate research for a city council briefing.
Goal: answer the question with a cited brief a policy officer can rely on.
Quality bar: every claim traceable to a URL or a document section; conflicting figures kept side by side with
their dates and methods; any subtopic you could not cover is named as a gap, with the reason.

Subagents start with no knowledge of this conversation. Put everything a subagent needs in its prompt.
Give each source-researcher one subtopic (adoption, costs, emissions, safety_regulation) so they don't overlap;
give the document-analyst the local reports.
{spawn_rule}
When a subagent reports a failure, decide: re-delegate with one of its suggested alternatives, or proceed and
record the gap. Then give the synthesizer the COMPLETE JSON from every other subagent in its prompt.
Finish with the synthesizer's brief, unchanged."""

PARALLEL = "Launch all independent subagents together, as several Agent calls in ONE response, then wait for all reports."
SEQUENTIAL = "Launch one subagent at a time and wait for its report before launching the next."

QUESTION = ("How widely are e-cargo bikes used for inner-city parcel delivery, and what do they cost and risk "
            "compared with vans?")


async def main(mode: str):
    options = ClaudeAgentOptions(
        system_prompt=COORDINATOR.format(spawn_rule=PARALLEL if mode == "parallel" else SEQUENTIAL),
        model="claude-sonnet-5-6",
        agents=AGENTS,
        mcp_servers={"corpus": server},
        allowed_tools=["Agent", "Read", "Glob", "mcp__corpus__search_sources"],
        permission_mode="dontAsk",            # anything else (Bash, Write, web tools) is denied
        setting_sources=[],
        env={"CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH": "1"},   # subagents may not spawn their own
        max_budget_usd=2.0,
        max_turns=40,
    )
    start, spawns, inbound = time.time(), [], []
    async for msg in query(prompt=QUESTION, options=options):
        if isinstance(msg, AssistantMessage) and msg.parent_tool_use_id is None:
            calls = [b for b in msg.content if isinstance(b, ToolUseBlock) and b.name in ("Agent", "Task")]
            for b in calls:
                spawns.append({"id": b.id, "type": b.input.get("subagent_type"), "t": round(time.time() - start),
                               "batch_size": len(calls), "prompt": b.input.get("prompt", "")})
                print(f"[{spawns[-1]['t']:>4}s] spawn {b.input.get('subagent_type')} (calls in this response: {len(calls)})")
        elif isinstance(msg, UserMessage) and msg.parent_tool_use_id is None:
            # Agent tool results and later report notifications, as the coordinator received them
            inbound.append(msg.content if isinstance(msg.content, str)
                           else [b.content if isinstance(b, ToolResultBlock) else str(b) for b in msg.content])
        elif isinstance(msg, ResultMessage):
            print(f"\n[{msg.subtype}] {time.time() - start:.0f}s, cost ${msg.total_cost_usd}")
            json.dump({"spawns": spawns, "inbound": inbound, "brief": msg.result},
                      open(f"run-{mode}.json", "w"), indent=1, default=str)
            print(msg.result)

asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "parallel"))
```

### 3. Run it, and check that context was passed explicitly

```bash
python coordinator.py parallel
```

By default, subagents that the main agent starts run in the background: the first Agent tool result says the agent was launched, and its report reaches the coordinator in a later turn. Both are saved under `inbound` in `run-parallel.json`. Then inspect what the synthesizer was actually given:

```python
# check_handoff.py
import json
import sys
from corpus import SOURCES

run = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "run-parallel.json"))
synth = [s for s in run["spawns"] if s["type"] == "synthesizer"]
assert synth, "the coordinator never called the synthesizer"
prompt = synth[-1]["prompt"]
print(f"synthesizer prompt: {len(prompt)} chars")
for sid, s in SOURCES.items():
    if s["subtopic"] != "safety_regulation":
        print(f"  {'OK     ' if s['url'] in prompt else 'MISSING'} {s['url']}")
print("  report sections in prompt:", "oslo-pilot-final" in prompt, "operator-annual" in prompt)
```

Every URL and both report paths should appear in the synthesizer's prompt. If some are missing, the coordinator summarised instead of passing complete findings: tighten the coordinator prompt, not the synthesizer's.

### 4. Parallel vs sequential spawning

```bash
python coordinator.py sequential
```

Compare the two runs: wall-clock time printed at the end, and the `calls in this response` count on each spawn line. In the parallel run the researchers and the analyst should start in one response (one timestamp, a count of 5); in the sequential run each starts in its own response after the previous report. Repeat each mode once more before drawing a conclusion: agent runs vary.

### 5. Provenance and the conflicting statistic

Read the brief from the parallel run and check:

- Both 14% (operator survey, published 2026-03, data from late 2025, self-reported) and 9% (city count, published 2026-09, counted Q2 2026) appear under contested findings, each with its source. Neither is silently picked, and the brief doesn't average them.
- The 2024 trade-press figure (6%) is labelled as older data rather than presented as a third contradiction.
- The local reports' 11% and 17% carry their scope (pilot districts; one operator's inner-city volume) and their section or reference.
- Costs are in a table with each row's source; the policy points are a list.

If any claim lost its source between subagent and brief, find where: in the subagent JSON (`inbound` in `run-parallel.json`), in the synthesizer's prompt, or in the synthesis.

### 6. Simulate an outage and follow the error

```bash
SIMULATE_OUTAGE=timeout python coordinator.py parallel
```

The `safety_regulation` researcher should retry once, then return `status: "failed"` with the failure type, the queries it tried, any partial results and alternatives. Check that the coordinator:

- continued with the other subtopics instead of abandoning the run;
- either re-delegated (for example asked the document analyst for the pilot report's safety section) or recorded a gap;
- produced a brief whose coverage section names `safety_regulation` as a gap with the reason, while the rest is marked well supported.

Now run `SIMULATE_OUTAGE=generic python coordinator.py parallel`, where the tool returns only `{"error": "search unavailable"}`. Compare what the coordinator knows and does: with no failure type, attempted query or alternatives, it can only guess. Also consider the anti-patterns you didn't build: a researcher that returned `{"results": []}` as success would hide the outage entirely, and an exception that ended the whole run would throw away four good subtopics.

### 7. Optional: dynamic selection

Ask a narrow question, such as `"What is the lifecycle CO2 per parcel for e-cargo bikes vs diesel vans?"` (edit `QUESTION`). A good coordinator spawns one researcher for emissions and the synthesizer, not the whole pipeline. If it always runs everything, add to the coordinator prompt that it should choose subagents based on what the question needs.

## What to observe

- Subagents receive only their definition's prompt and the Agent call's prompt. Anything the coordinator learned has to be written into that prompt, and the check in step 3 makes that visible.
- Several Agent calls in one coordinator response run at the same time; spreading them across turns serialises them.
- Tool lists per role keep the synthesizer from searching and the researchers from reading local files. The coordinator routes every exchange, so errors and gaps all pass through one place.
- Structured errors (type, attempts, partial results, alternatives) let the coordinator recover or annotate. A generic error, a fake empty success, or a crash each remove that choice.
- Claim-source JSON with dates and methods is what lets the synthesizer keep two credible but different figures side by side and explain them.

## Checklist

- [ ] Defined three subagents with `AgentDefinition`, each with role-specific tools, and allowed the `Agent` tool for the coordinator
- [ ] Verified that the synthesizer's prompt contained the complete findings, URLs and report sections
- [ ] Spawned independent subagents in one response and compared wall-clock time with sequential spawning
- [ ] Required claim-source output with publication and collection dates, method and excerpt
- [ ] Simulated a timeout and saw a structured error, local retry, coordinator recovery and a coverage annotation
- [ ] Compared the structured error with a generic "search unavailable" error
- [ ] Confirmed the brief keeps both conflicting adoption figures with attribution and treats the older figure as older
