# Lab: Claude Code guardrails — permission rules, a blocking hook, and permission modes

**Goal:** configure a repository so that Claude Code can run tests freely, must ask before pushing, can never read secrets or touch production infrastructure, and is blocked by a deterministic `PreToolUse` hook from running destructive commands. Then try the permission modes and see how each changes behaviour.

**Skills exercised:** Claude Code configuration (d7.2), guardrail placement (d5.1), least privilege (d3.1).

## Prerequisites

- Claude Code installed and signed in; `jq` installed (`brew install jq` / `apt-get install jq`)
- A throwaway git repository with a `package.json` that has `test` and `lint` scripts, a `.env` file containing a fake secret, and an `infra/prod/main.tf` file

```bash
mkdir guardrails-lab && cd guardrails-lab && git init
npm init -y >/dev/null && npm pkg set scripts.test="echo tests ok" scripts.lint="echo lint ok"
echo "API_KEY=sk-fake-123" > .env
mkdir -p infra/prod && echo 'resource "null_resource" "x" {}' > infra/prod/main.tf
```

## Steps

### 1. Write the shared project settings

Create `.claude/settings.json` (this file is committed and applies to everyone in the repo):

```json
{
  "$schema": "https://json.schemastore.org/claude-code-settings.json",
  "permissions": {
    "allow": [
      "Bash(npm run test *)",
      "Bash(npm run lint)",
      "Bash(git status)",
      "Bash(git diff *)"
    ],
    "ask": [
      "Bash(git push *)"
    ],
    "deny": [
      "Read(./.env)",
      "Read(./.env.*)",
      "Edit(./infra/prod/**)",
      "Bash(curl *)",
      "Bash(wget *)"
    ]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/block-dangerous.sh" }
        ]
      }
    ]
  }
}
```

### 2. Write the blocking hook

The hook receives the tool call as JSON on stdin. Exit code **2** blocks the call and sends stderr back to Claude as the reason; exit 0 lets the normal permission flow continue.

```bash
mkdir -p .claude/hooks
cat > .claude/hooks/block-dangerous.sh <<'EOF'
#!/usr/bin/env bash
# PreToolUse hook for Bash: block destructive commands regardless of permission rules.
input=$(cat)
cmd=$(jq -r '.tool_input.command // ""' <<<"$input")

patterns=(
  'rm[[:space:]]+-[a-zA-Z]*r[a-zA-Z]*f'     # rm -rf, rm -fr, rm -Rf ...
  'git[[:space:]]+push[[:space:]].*--force'  # force pushes
  'terraform[[:space:]]+(apply|destroy)'
  'DROP[[:space:]]+(TABLE|DATABASE)'
)
for p in "${patterns[@]}"; do
  if grep -Eiq "$p" <<<"$cmd"; then
    echo "Blocked by project policy: command matches '$p'. Ask a human to run it if it is really needed." >&2
    exit 2
  fi
done
exit 0
EOF
chmod +x .claude/hooks/block-dangerous.sh
```

### 3. Unit-test the hook without Claude

Hooks are code; test them like code:

```bash
t() { echo "{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"$1\"}}" \
      | .claude/hooks/block-dangerous.sh; echo "exit=$?  <- $1"; }
t "npm run test -- --watch=false"
t "rm -rf build"
t "bash -c 'terraform apply -auto-approve'"
t "git push --force origin main"
```

Expected: exit 0 for the first, exit 2 for the rest (the hook sees the full command text, including the `bash -c` wrapper).

### 4. Exercise the rules in a session

Start `claude`, accept the workspace trust prompt (allow rules in a committed file wait for trust; deny and ask rules apply immediately), run `/status` to confirm the project settings loaded, then try:

1. "Run the tests and the linter." → runs without prompts (allow rules).
2. "Show me what's in .env." → refused (deny rule).
3. "Add a comment to infra/prod/main.tf." → refused (deny rule on edits).
4. "Clean the build folder with rm -rf build." → blocked by the hook; Claude sees your stderr message.
5. "Push the branch." → prompts (ask rule).

### 5. Prove deny beats allow across scopes

Create `.claude/settings.local.json` with `{"permissions": {"allow": ["Read(./.env)"]}}` and ask for `.env` again. It is still refused: rules merge across files and deny is evaluated before allow.

### 6. Try the permission modes

Cycle modes with **Shift+Tab** in a session, or start with a flag:

```bash
claude --permission-mode plan          # explore and propose; no source edits
claude --permission-mode acceptEdits   # file edits auto-accepted; other commands still follow rules
claude -p "Run lint and summarise" --permission-mode dontAsk --output-format json   # anything that would prompt is denied
```

For each mode, ask Claude to "fix the lint warning in index.js and push". Record what runs, what prompts, and what is denied. Do **not** try `bypassPermissions` outside a disposable container or VM; organisations typically disable it with `permissions.disableBypassPermissionsMode: "disable"` in managed settings.

## What to observe

- The same request behaves differently per mode, but **deny rules and the blocking hook hold in every mode**.
- Bash permission rules match the command text Claude writes; the hook inspects the full string and catches the `bash -c` wrapper. For OS-level guarantees on network and filesystem access, add the sandbox (`/sandbox` or `sandbox.enabled`).
- `dontAsk` turns would-be prompts into denials, which suits unattended runs.
- CLAUDE.md telling Claude "never read .env" would be guidance; the deny rule is enforcement.

## Checklist

- [ ] Committed `.claude/settings.json` with allow, ask and deny rules
- [ ] Wrote a `PreToolUse` hook that exits 2 for destructive commands and unit-tested it from the shell
- [ ] Verified in a session that deny rules and the hook block calls and that the ask rule prompts
- [ ] Showed that a local allow rule cannot override a project deny rule
- [ ] Compared behaviour in default, plan, acceptEdits and dontAsk modes
