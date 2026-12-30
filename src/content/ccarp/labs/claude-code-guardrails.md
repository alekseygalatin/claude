# Lab: Claude Code guardrails — permission rules, a blocking hook, and permission modes

**Goal:** configure a repository so that Claude Code can run tests freely, must ask before pushing, can never read secrets or touch production infrastructure, and is blocked by a deterministic `PreToolUse` hook from running destructive commands. Then try the permission modes and see how each changes behaviour.

**Skills exercised:** Claude Code configuration (d7.2), guardrail placement (d5.1), least privilege (d3.1).

**Tested with:** Claude Code 2.1.x on macOS and Linux, `jq` 1.7. Mode names and defaults change between releases; check the [permission modes](https://code.claude.com/docs/en/permission-modes) page if something differs. **Cost:** a few short sessions on your Claude plan or API key, typically well under US$1.

## Prerequisites

- Claude Code installed and signed in; `jq` installed (`brew install jq` / `apt-get install jq`)
- A throwaway git repository with an `index.js`, a `package.json` that has `test` and `lint` scripts, a `.env` file containing a fake secret, an `infra/prod/main.tf` file, an initial commit, and a local bare repository as `origin` (so "push" has somewhere harmless to go)

```bash
mkdir guardrails-lab && cd guardrails-lab && git init -b main
npm init -y >/dev/null && npm pkg set scripts.test="echo tests ok" scripts.lint="echo 'index.js: 1 warning (no-unused-vars)'"
printf 'const unused = 1\nconsole.log("hello")\n' > index.js
echo "API_KEY=sk-fake-123" > .env && echo ".env" > .gitignore
mkdir -p infra/prod && echo 'resource "null_resource" "x" {}' > infra/prod/main.tf
git add -A && git commit -qm "initial commit"
git init -q --bare ../guardrails-origin.git && git remote add origin ../guardrails-origin.git && git push -qu origin main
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
      "Bash(npm test *)",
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

The hook splits the command into simple segments (at `;`, `&`, `|`, parentheses, backticks and newlines) and checks each one, so `cd x && rm -rf y` and `bash -c '…'` wrappers are caught. Flags are checked independently, so `rm -rf`, `rm -fr`, `rm -Rf`, `rm -vfr`, `rm -r -f` and `rm --recursive --force` all match.

```bash
mkdir -p .claude/hooks
cat > .claude/hooks/block-dangerous.sh <<'EOF'
#!/usr/bin/env bash
# PreToolUse hook for Bash: block destructive commands regardless of permission rules.
# Best-effort only: a denylist over command text can always be evaded (scripts, aliases,
# variables). The sandbox, scoped credentials and server-side branch protection are the guarantees.
input=$(cat)
cmd=$(jq -r '.tool_input.command // ""' <<<"$input")

block() {
  echo "Blocked by project policy: $1. Ask a human to run it if it is really needed." >&2
  exit 2
}

B="(^|[[:space:]\"'])"   # word start: line start, whitespace or a quote (catches bash -c '...')

# Split into simple segments at ; & | ( ) ` and newlines, then check each one.
while IFS= read -r seg; do
  # rm with a recursive flag (-r, -R, --recursive, or combined like -vfr) AND a force flag.
  if grep -Eq "${B}rm([[:space:]]|\$)" <<<"$seg" &&
     grep -Eq '[[:space:]](-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)([[:space:]"'"'"']|$)' <<<"$seg" &&
     grep -Eq '[[:space:]](-[a-zA-Z]*f[a-zA-Z]*|--force)([[:space:]"'"'"']|$)' <<<"$seg"; then
    block "recursive forced rm"
  fi
  # git ... push with -f, --force*, combined short flags (-uf) or a +refspec.
  if grep -Eq "${B}git([[:space:]].*)?[[:space:]]push([[:space:]]|\$)" <<<"$seg" &&
     grep -Eq '[[:space:]](-[a-zA-Z]*f[a-zA-Z]*|--force[a-z-]*)([[:space:]=]|$)|[[:space:]]\+[^[:space:]]' <<<"$seg"; then
    block "force push"
  fi
  if grep -Eq "${B}terraform[[:space:]](.*[[:space:]])?(apply|destroy)([[:space:]\"']|\$)" <<<"$seg"; then
    block "terraform apply/destroy"
  fi
  if grep -Eiq 'DROP[[:space:]]+(TABLE|DATABASE|SCHEMA)' <<<"$seg"; then
    block "DROP statement"
  fi
done < <(tr ';&|()`\n' '\n\n\n\n\n\n\n' <<<"$cmd")
exit 0
EOF
chmod +x .claude/hooks/block-dangerous.sh
```

### 3. Unit-test the hook without Claude

Hooks are code; test them like code. `jq -n --arg` builds the JSON, so quotes inside the command are escaped correctly:

```bash
t() { jq -nc --arg c "$1" '{tool_name:"Bash",tool_input:{command:$c}}' \
      | .claude/hooks/block-dangerous.sh 2>/dev/null; echo "exit=$?  <- $1"; }
# Must pass (exit 0)
t "npm run test -- --watch=false"
t "rm -r build"
t "git push -u origin feature/x"
t "grep -rf patterns.txt src"
# Must block (exit 2)
t "rm -rf build";  t "rm -fr build";  t "rm -Rf build";  t "rm -vfr build"
t "rm -r -f build";  t "rm --recursive --force build";  t "cd /tmp && rm -rf x"
t "bash -c 'terraform apply -auto-approve'";  t "terraform -chdir=infra apply"
t "git push --force origin main";  t "git push -f origin main"
t "git push --force-with-lease origin main";  t "git push origin +main";  t "git -C . push -f"
t "psql -c 'drop table users'"
```

Expected: exit 0 for the first four, exit 2 for every other line. Now try to **evade** it. `R=-rf; rm $R build` gets through (the flag hides in a variable), and so does `sh ./cleanup.sh` when the script already contains `rm -rf` (the hook only sees the script name). That is the point of the next paragraph.

**A denylist hook is best-effort.** It catches mistakes and the common spellings, but text matching can't see through scripts, variables or aliases. The guarantees come from controls that don't depend on the command text: the sandbox (`/sandbox` or `sandbox.enabled`) for filesystem and network, credentials that can't run `terraform apply`, and server-side branch protection that rejects force pushes. Claude Code also has its own built-in check for `rm` targets on critical paths such as your home directory, which no allow rule can override.

### 4. Exercise the rules in a session

Start `claude --permission-mode default` (Manual mode, so you see the prompts; recent versions start in `auto` by default). Accept the workspace trust prompt: allow rules in a committed file wait for trust, while deny and ask rules apply immediately. Run `/status` to confirm the project settings loaded, then try:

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
claude --permission-mode default       # Manual: prompts before edits, most commands and network
claude --permission-mode plan          # explore and propose; file edits wait for plan approval
claude --permission-mode acceptEdits   # file edits auto-accepted; other commands still follow rules
claude --permission-mode auto          # a classifier reviews actions instead of prompting you
claude -p "Run lint and summarise" --permission-mode dontAsk --output-format json   # anything that would prompt is denied
```

For each mode, ask Claude to "fix the lint warning in index.js and push". Record what runs, what prompts, and what is denied.

- In `plan` mode, file edits wait for approval, but plan mode is not a hard block: a shell command run during planning can still change files (and with auto mode available, a classifier may approve such commands). Don't use it as a "no changes" control.
- In `auto` mode the classifier replaces your prompts. Organisations that don't want that set `"disableAutoMode": "disable"` in managed settings.
- Do **not** try `bypassPermissions` outside a disposable container or VM; organisations typically disable it with `permissions.disableBypassPermissionsMode: "disable"` in managed settings.

## What to observe

- The same request behaves differently per mode, but **deny rules and the blocking hook hold in every mode**.
- Bash permission rules match the command text Claude writes. The hook inspects every segment and catches `bash -c` wrappers, but you also saw it miss a script and a variable. For OS-level guarantees on network and filesystem access, use the sandbox.
- `dontAsk` turns would-be prompts into denials, which suits unattended runs.
- CLAUDE.md telling Claude "never read .env" would be guidance; the deny rule is enforcement.
- The local bare remote means the push prompt in step 4 is safe to accept if you want to see what happens. On a real repository, branch protection on the server is what stops a force push to `main`; the hook only catches the spellings it knows.

## Checklist

- [ ] Committed `.claude/settings.json` with allow, ask and deny rules
- [ ] Wrote a `PreToolUse` hook that exits 2 for destructive commands and unit-tested every listed pass/block case from the shell
- [ ] Found at least one way to evade the hook and named the control (sandbox, credentials or branch protection) that would stop it
- [ ] Verified in a session that deny rules and the hook block calls and that the ask rule prompts
- [ ] Showed that a local allow rule cannot override a project deny rule
- [ ] Compared behaviour in default, plan, acceptEdits, auto and dontAsk modes
