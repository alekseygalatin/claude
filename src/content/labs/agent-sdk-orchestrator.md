# Lab: An orchestrator with two subagents using the Claude Agent SDK

**Goal:** build an orchestrator agent that delegates to two specialised, read-only subagents; watch which messages come from inside each subagent; and compare the main conversation's token use and total cost against a single agent doing all the work itself.

**Skills exercised:** orchestrator/subagent decomposition and context isolation (d1.4), Agent SDK configuration (d7.2), context token economics (d2.4).

## Prerequisites

- Python 3.10+, `pip install claude-agent-sdk` (the SDK runs the Claude Code engine under the hood)
- `ANTHROPIC_API_KEY` set
- A medium-sized repository to analyse, e.g. `git clone --depth 1 https://github.com/pallets/flask target-repo`
- Budget: a few dollars at most; the script caps spend with `max_budget_usd`

## Steps

### 1. Define the subagents and the orchestrator

```python
# orchestrator.py
import asyncio
import sys
from claude_agent_sdk import (
    query, ClaudeAgentOptions, AgentDefinition,
    AssistantMessage, ResultMessage, ToolUseBlock, TextBlock,
)

TARGET = sys.argv[1] if len(sys.argv) > 1 else "target-repo"
MODE = sys.argv[2] if len(sys.argv) > 2 else "multi"   # "multi" or "single"

READ_ONLY = ["Read", "Grep", "Glob"]

AGENTS = {
    "dependency-auditor": AgentDefinition(
        description="Audits declared dependencies and how they are pinned. Use for dependency and supply-chain questions.",
        prompt=("You audit Python dependencies. Read pyproject/requirements files and report: each runtime "
                "dependency, how it is pinned, and the 3 biggest risks. Return at most 150 words. "
                "Do not paste file contents."),
        tools=READ_ONLY,
        model="sonnet",
    ),
    "test-gap-finder": AgentDefinition(
        description="Finds source modules with little or no test coverage. Use for test-gap analysis.",
        prompt=("Compare the package's modules with the tests directory. Report the 5 modules with the weakest "
                "test coverage and why you think so. Return at most 150 words. Do not paste file contents."),
        tools=READ_ONLY,
        model="sonnet",
    ),
}

TASK = ("Produce a one-page engineering health report for this repository with two sections: "
        "Dependencies and Test gaps. Finish with the top 3 recommended actions.")

def options() -> ClaudeAgentOptions:
    common = dict(
        cwd=TARGET,
        setting_sources=[],              # don't pick up CLAUDE.md, hooks or settings from the host
        permission_mode="dontAsk",       # anything not pre-approved is denied, never prompted
        max_budget_usd=3.0,              # hard stop on estimated spend, subagents included
        max_turns=40,
    )
    if MODE == "multi":
        return ClaudeAgentOptions(
            allowed_tools=READ_ONLY + ["Agent"],   # Claude invokes subagents through the Agent tool
            agents=AGENTS,
            system_prompt=("You are an orchestrator. Delegate dependency analysis to dependency-auditor and "
                           "test analysis to test-gap-finder, wait for both, then write the report yourself."),
            env={"CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH": "1"},  # subagents may not spawn their own
            **common,
        )
    return ClaudeAgentOptions(
        allowed_tools=READ_ONLY,
        disallowed_tools=["Agent"],                 # single agent does everything itself
        system_prompt="You are a senior engineer. Do the analysis yourself and write the report.",
        **common,
    )

async def main():
    subagent_calls = 0
    inner_messages = 0
    async for message in query(prompt=TASK, options=options()):
        if isinstance(message, AssistantMessage):
            if message.parent_tool_use_id:          # emitted from inside a subagent's context
                inner_messages += 1
            for block in message.content:
                if isinstance(block, ToolUseBlock) and block.name in ("Agent", "Task"):
                    subagent_calls += 1
                    print(f"-> delegating to {block.input.get('subagent_type')}")
        elif isinstance(message, ResultMessage):
            u = message.usage or {}
            print("\n" + (message.result or "")[:3000])
            print("\n=== metrics ===")
            print(f"mode={MODE} subtype={message.subtype} turns={message.num_turns}")
            print(f"subagent calls={subagent_calls} messages from inside subagents={inner_messages}")
            print(f"main-loop input_tokens={u.get('input_tokens')} cache_read={u.get('cache_read_input_tokens')} "
                  f"output_tokens={u.get('output_tokens')}")
            print(f"total_cost_usd (all agents, estimate)={message.total_cost_usd}")

asyncio.run(main())
```

### 2. Run both configurations

```bash
python orchestrator.py target-repo multi  | tee multi.log
python orchestrator.py target-repo single | tee single.log
```

Run each twice; agent runs vary.

### 3. Fill in a comparison table

| Metric | Single agent | Orchestrator + 2 subagents |
|---|---|---|
| Main-loop input tokens (`usage`) | | |
| Total cost (`total_cost_usd`) | | |
| Wall-clock time | | |
| Report quality (your 1–5 judgement) | | |

Note: per the SDK docs, `ResultMessage.usage` covers the **main agent loop only**; `total_cost_usd` includes subagent requests.

### 4. Break the isolation on purpose

Remove "Do not paste file contents" and the word limits from both subagent prompts and run `multi` again. Watch the main-loop tokens rise: only the subagents' final messages return to the parent, so verbose final reports flow straight into the orchestrator's context.

### 5. Optional: add a programmatic guard hook

```python
from claude_agent_sdk import HookMatcher

async def deny_writes(input_data, tool_use_id, context):
    if input_data.get("tool_name") in ("Write", "Edit", "Bash"):
        return {"hookSpecificOutput": {"hookEventName": "PreToolUse",
                "permissionDecision": "deny",
                "permissionDecisionReason": "This analysis job is read-only."}}
    return {}

# add to ClaudeAgentOptions(...): hooks={"PreToolUse": [HookMatcher(hooks=[deny_writes])]}
```

Hook callbacks also fire inside subagents, so one guard covers the whole tree.

## What to observe

- Subagent tool calls and file reads appear with a `parent_tool_use_id`; the orchestrator never sees those file contents — only each subagent's final message.
- The orchestrator's own context stays small; the *total* cost may be similar or higher than a single agent because subagents re-read files and each has its own system prompt. Multi-agent buys context isolation and parallelism, not automatically lower cost.
- Compact, structured subagent outputs (word limits, "don't paste files") are what keep the parent's context clean.
- `setting_sources=[]`, `permission_mode="dontAsk"`, `max_budget_usd`, a spawn-depth cap and read-only tool lists make the run reproducible and bounded.

## Checklist

- [ ] Defined two subagents with descriptions, prompts and read-only tool lists, and allowed the `Agent` tool
- [ ] Detected subagent invocations and messages carrying `parent_tool_use_id`
- [ ] Compared main-loop tokens and total cost between single-agent and orchestrator runs
- [ ] Showed that verbose subagent outputs inflate the orchestrator's context
- [ ] Bounded the run with `setting_sources=[]`, `dontAsk`, a budget cap and a spawn-depth limit
