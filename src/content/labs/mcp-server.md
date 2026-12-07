# Lab: Build an MCP server, connect it to Claude Code, then apply least privilege

**Goal:** write a small MCP server with read-only and write tools, connect it to Claude Code at project scope, and then reduce what each role can do — first with permission rules, then by removing the write tools from the read-only deployment altogether.

**Skills exercised:** connection mechanism selection (d3.6), least-privilege tool configuration (d3.1), Claude Code configuration (d7.2).

## Prerequisites

- Python 3.10+, `pip install "mcp[cli]"` (the official MCP Python SDK)
- Claude Code installed and signed in
- An empty project folder, e.g. `mkdir inventory-lab && cd inventory-lab && git init`

## Steps

### 1. Write the server

```python
# inventory_server.py
import os
import sqlite3
from mcp.server.fastmcp import FastMCP

DB = os.path.join(os.path.dirname(__file__), "inventory.db")
READ_ONLY = os.environ.get("INVENTORY_READ_ONLY") == "1"

mcp = FastMCP("inventory")

def db():
    conn = sqlite3.connect(DB)
    conn.execute("CREATE TABLE IF NOT EXISTS stock (sku TEXT PRIMARY KEY, name TEXT, qty INTEGER)")
    if conn.execute("SELECT COUNT(*) FROM stock").fetchone()[0] == 0:
        conn.executemany("INSERT INTO stock VALUES (?,?,?)",
                         [("SKU-1", "Widget", 40), ("SKU-2", "Gadget", 3), ("SKU-3", "Doohickey", 0)])
        conn.commit()
    return conn

@mcp.tool()
def get_item(sku: str) -> dict:
    """Return name and quantity for one SKU. Read-only."""
    row = db().execute("SELECT sku, name, qty FROM stock WHERE sku = ?", (sku,)).fetchone()
    return {"sku": row[0], "name": row[1], "qty": row[2]} if row else {"error": f"unknown sku {sku}"}

@mcp.tool()
def list_low_stock(threshold: int = 5) -> list[dict]:
    """List SKUs with quantity at or below the threshold. Read-only."""
    rows = db().execute("SELECT sku, name, qty FROM stock WHERE qty <= ?", (threshold,)).fetchall()
    return [{"sku": s, "name": n, "qty": q} for s, n, q in rows]

if not READ_ONLY:
    @mcp.tool()
    def adjust_stock(sku: str, delta: int, reason: str) -> dict:
        """Change the quantity of a SKU by delta (negative to remove). WRITES to the database."""
        if abs(delta) > 100:
            return {"error": "delta exceeds per-call limit of 100"}  # server-side guard
        conn = db()
        cur = conn.execute("UPDATE stock SET qty = qty + ? WHERE sku = ?", (delta, sku))
        conn.commit()
        return {"updated": cur.rowcount, "sku": sku, "delta": delta, "reason": reason}

if __name__ == "__main__":
    mcp.run()  # stdio transport by default
```

Smoke-test it with the MCP Inspector: `mcp dev inventory_server.py` (optional).

### 2. Connect it to Claude Code at project scope

```bash
claude mcp add --transport stdio inventory --scope project -- python3 inventory_server.py
cat .mcp.json
claude mcp list
```

`--scope project` writes `.mcp.json` in the project root so the team can commit it. Everything after `--` is the server command. Start `claude`, approve the project server when prompted, and run `/mcp` to see it connected.

Ask: *"Which items are low on stock?"* then *"Add 10 units of SKU-3 because a delivery arrived."* Note which calls prompt you.

### 3. Least privilege, step one: permission rules

Create `.claude/settings.json`:

```json
{
  "permissions": {
    "allow": [
      "mcp__inventory__get_item",
      "mcp__inventory__list_low_stock"
    ],
    "ask": [
      "mcp__inventory__adjust_stock"
    ]
  }
}
```

Restart and repeat both prompts. Reads now run without prompts; writes always ask. Change `ask` to `deny` and observe that the write tool is refused.

### 4. Least privilege, step two: remove the capability for the read-only role

A reporting assistant never needs to write. Rather than guarding the write tool, don't expose it. Replace the server entry in `.mcp.json` with a read-only deployment that passes the flag through `env`:

```json
{
  "mcpServers": {
    "inventory": {
      "type": "stdio",
      "command": "python3",
      "args": ["inventory_server.py"],
      "env": { "INVENTORY_READ_ONLY": "1" }
    }
  }
}
```

Restart Claude Code, run `/mcp`, and confirm `adjust_stock` no longer appears in the tool list at all.

### 5. Optional: try it headless

```bash
claude -p "List low-stock items as a markdown table" \
  --allowedTools "mcp__inventory__list_low_stock" --output-format json | jq -r '.result'
```

Note: `claude -p` connects project `.mcp.json` servers without the interactive approval prompt, so only run it in folders whose `.mcp.json` you trust.

## What to observe

- Tool descriptions matter: Claude chooses `list_low_stock` vs `get_item` from the docstrings.
- Permission rules are enforced by the client regardless of what Claude decides; a deny removes the capability for every scope.
- The read-only deployment is stronger than an `ask` rule: no prompt fatigue and nothing to misconfigure.
- The `abs(delta) > 100` check shows that the server must validate its own inputs — the client's permission rule is not the only line of defence.
- Secrets for a real backend belong in `env` (with `${VAR}` expansion in `.mcp.json`), never in the committed file.

## Checklist

- [ ] Built an MCP server with two read-only tools and one write tool
- [ ] Connected it at project scope and inspected the generated `.mcp.json`
- [ ] Allowed read tools and set the write tool to `ask`, then `deny`, using `mcp__inventory__<tool>` rules
- [ ] Deployed a read-only variant that does not expose the write tool at all
- [ ] Added server-side input validation on the write tool
