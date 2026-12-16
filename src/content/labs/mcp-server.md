# Lab: Build an MCP server, connect it to Claude Code, then apply least privilege

**Goal:** write a small MCP server with read-only and write tools, connect it to Claude Code at project scope, and then reduce what each role can do — first with permission rules, then by removing the write tools from the read-only deployment altogether. Finally, run the same server over Streamable HTTP and compare the connection mechanisms.

**Skills exercised:** connection mechanism selection (d3.6), least-privilege tool configuration (d3.1), Claude Code configuration (d7.2).

**Tested with:** Python 3.12, `mcp` 2.3 (the MCP Python SDK 2.x, where the high-level server class is `MCPServer`; in SDK 1.x it was called `FastMCP`), Claude Code 2.1.x. **Cost:** a few short Claude Code sessions, typically well under US$1.

## Prerequisites

- Python 3.10+ and a virtual environment for the lab:

  ```bash
  mkdir inventory-lab && cd inventory-lab && git init
  python3 -m venv .venv && .venv/bin/pip install "mcp[cli]>=2.3,<3"
  ```

  Pin the major version: SDK 2.0 renamed `FastMCP` to `MCPServer`, and code written for 1.x fails with `ModuleNotFoundError: No module named 'mcp.server.fastmcp'`.
- Claude Code installed and signed in

## Steps

### 1. Write the server

```python
# inventory_server.py
import os
import sqlite3
from mcp.server.mcpserver import MCPServer

DB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "inventory.db")
READ_ONLY = os.environ.get("INVENTORY_READ_ONLY") == "1"

mcp = MCPServer("inventory")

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
    if os.environ.get("INVENTORY_HTTP") == "1":
        # Streamable HTTP for step 6. In SDK 2.x, transport options go on run(), not the constructor.
        mcp.run(transport="streamable-http", host="127.0.0.1", port=8000)
    else:
        mcp.run()  # stdio transport by default
```

The `DB` path is absolute because the client decides the server's working directory; don't rely on it. Smoke-test with the MCP Inspector: `.venv/bin/mcp dev inventory_server.py` (optional).

### 2. Connect it to Claude Code at project scope

Use absolute paths for the interpreter and the script, so the server starts whether or not the venv is active and whatever directory Claude Code launches it from. Claude Code's own options (`--transport`, `--scope`) go **before** the server name; everything after `--` is the server command.

```bash
claude mcp add --transport stdio --scope project inventory -- "$PWD/.venv/bin/python" "$PWD/inventory_server.py"
cat .mcp.json
claude mcp list
```

`--scope project` writes `.mcp.json` in the project root so the team can commit it. (An absolute path is machine-specific; for a shared repo, a launcher such as `uv run --project . inventory_server.py` is more portable.) Start `claude`, approve the project server when prompted, and run `/mcp` to see it connected.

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

A reporting assistant never needs to write. Rather than guarding the write tool, don't expose it. Replace the server entry in `.mcp.json` with a read-only deployment that passes the flag through `env` (keep the absolute paths from step 2):

```json
{
  "mcpServers": {
    "inventory": {
      "type": "stdio",
      "command": "/absolute/path/to/inventory-lab/.venv/bin/python",
      "args": ["/absolute/path/to/inventory-lab/inventory_server.py"],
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

### 6. Compare connection mechanisms (d3.6)

Run the same server as a remote-style service over Streamable HTTP and connect to it by URL:

```bash
INVENTORY_HTTP=1 .venv/bin/python inventory_server.py &      # serves http://127.0.0.1:8000/mcp
claude mcp add --transport http --scope local inventory-http http://127.0.0.1:8000/mcp
claude mcp list
```

Then fill in this table from what you saw (the third column is the alternative of defining `get_item` as a plain tool in your own Messages API app):

| | MCP over stdio | MCP over Streamable HTTP | Direct API tool in your app |
|---|---|---|---|
| Where the code runs | Child process on each user's machine | One shared service | Inside your application |
| Who can reuse it | Any MCP client on that machine | Any MCP client that can reach the URL | Only that application |
| Credentials | Env vars of the local process | Server-side, with OAuth for real deployments | Your app's own |
| Upgrade path | Every machine updates | Deploy once | Redeploy the app |

Stop the background server when you're done (`kill %1`) and remove the entry with `claude mcp remove inventory-http`. A real remote server must authenticate callers; this local one doesn't, so bind it only to `127.0.0.1`.

## What to observe

- Tool descriptions matter: Claude chooses `list_low_stock` vs `get_item` from the docstrings.
- Permission rules are enforced by the client regardless of what Claude decides; a deny removes the capability for every scope.
- The read-only deployment is stronger than an `ask` rule: no prompt fatigue and nothing to misconfigure.
- The `abs(delta) > 100` check shows that the server must validate its own inputs — the client's permission rule is not the only line of defence.
- Secrets for a real backend belong in `env` (with `${VAR}` expansion in `.mcp.json`), never in the committed file.
- Choosing stdio, HTTP or a direct tool is about who reuses the integration and where it runs, not about which is newer.

## Checklist

- [ ] Built an MCP server with two read-only tools and one write tool using `MCPServer` from a pinned SDK 2.x
- [ ] Connected it at project scope with absolute paths and inspected the generated `.mcp.json`
- [ ] Allowed read tools and set the write tool to `ask`, then `deny`, using `mcp__inventory__<tool>` rules
- [ ] Deployed a read-only variant that does not expose the write tool at all
- [ ] Added server-side input validation on the write tool
- [ ] Ran the same server over Streamable HTTP and compared stdio, HTTP and a direct API tool
