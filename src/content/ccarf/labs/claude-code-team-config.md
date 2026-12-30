# Lab: Configure Claude Code for a team repository

**Goal:** set up a small repository the way a team would share it: a project `CLAUDE.md` with `@` imports, topic rules in `.claude/rules/` that load only for matching paths, a forked project skill with `allowed-tools`, `disallowed-tools` and `argument-hint`, a shared `.mcp.json` that reads credentials from environment variables plus a personal user-scope server, and a log that shows which instruction files actually loaded. Finish by running three tasks of different sizes with and without plan mode.

**Skills exercised:** CLAUDE.md hierarchy and imports (f3.1), skills and commands (f3.2), path-specific rules (f3.3), plan mode vs direct execution (f3.4), MCP server scoping (f2.4).

**Tested with:** Claude Code 2.1.x (CLI), `jq` 1.7, Node.js 20 for `npx`-launched MCP servers, macOS and Linux shells. Run `claude --version` and `claude update` first: skills, rules and hook events have changed often. **Cost:** interactive use with a few `-p` probes, roughly US$1–3 on API billing, or part of a Claude subscription's usage.

## Prerequisites

- Claude Code installed and signed in (`claude` opens a session); `jq` on your `PATH`
- For the optional GitHub server in step 6: a fine-grained GitHub personal access token with read access to one repository
- About an hour. You don't need to install the scaffold's npm dependencies; you are judging how Claude Code is configured, not running the app.

## Steps

### 1. Scaffold the repository

```bash
mkdir parcelbook && cd parcelbook && git init -q
mkdir -p src/api src/web packages/billing/src infra/terraform docs/standards .claude/rules .claude/skills .claude/commands

# Code that uses moment (for the migration task in step 8) with tests spread next to the code
for f in src/api/orders src/api/returns src/web/cart src/web/checkout packages/billing/src/invoice packages/billing/src/proration; do
  cat > "$f.ts" <<'EOF'
import moment from "moment";
export function dueDate(start: string, days: number): string {
  return moment(start).add(days, "days").format("YYYY-MM-DD");
}
EOF
  cat > "$f.test.ts" <<'EOF'
import { dueDate } from "./SELF";
test("adds days", () => { expect(dueDate("2026-01-30", 2)).toBe("2026-02-01"); });
EOF
  sed -i.bak "s#SELF#$(basename "$f")#" "$f.test.ts" && rm "$f.test.ts.bak"
done

# A single-file bug for step 8
cat > src/api/refunds.ts <<'EOF'
export function refundable(paid: number[], refunded: number): number {
  const total = paid.reduce((a, b) => a + b);
  return total - refunded;
}
EOF
echo 'resource "aws_s3_bucket" "labels" { bucket = "parcelbook-labels" }' > infra/terraform/main.tf
echo '{ "name": "parcelbook", "private": true, "scripts": { "test": "vitest run" } }' > package.json
```

### 2. Project `CLAUDE.md` with imports, and a personal file

```bash
cat > docs/standards/typescript.md <<'EOF'
# TypeScript standards
- Strict mode; no `any` in exported signatures.
- Named exports only.
EOF
cat > docs/standards/money.md <<'EOF'
# Money handling
- Amounts are integer minor units (cents). Never use floats for money.
- Round only at presentation time, half-even.
EOF

cat > CLAUDE.md <<'EOF'
# Parcelbook

Parcel-tracking web app: `src/api` (HTTP handlers), `src/web` (UI), `packages/billing` (invoicing), `infra/terraform`.

@docs/standards/typescript.md

## Commands
- Tests: `npm test` (vitest). Run the tests for any file you change.

## Always
- Small, reviewable diffs. Explain any change to a public function signature.
EOF

cat > packages/billing/CLAUDE.md <<'EOF'
# Billing package
Owned by the payments team.

@../../docs/standards/money.md
EOF

echo "- I prefer terse answers and diffs over long explanations." > CLAUDE.local.md
printf 'CLAUDE.local.md\n.claude/settings.local.json\n.claude/instructions.log\n' > .gitignore
```

The root file imports the TypeScript standard for everyone. Only the billing package imports the money standard, because its maintainers know it matters there; the import path is relative to the file that contains it. `CLAUDE.local.md` is personal and gitignored.

### 3. Log which instruction files load

Put this personal debugging aid in `.claude/settings.local.json` (local scope, not shared):

```json
{
  "hooks": {
    "InstructionsLoaded": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "jq -c '{reason: .load_reason, type: .memory_type, file: .file_path, globs, trigger: .trigger_file_path}' >> \"$CLAUDE_PROJECT_DIR/.claude/instructions.log\""
          }
        ]
      }
    ]
  }
}
```

Start `claude` in `parcelbook/`, accept the trust prompt, and run `/context all`. Under **Memory files** you should see the user file (if you have one), `CLAUDE.md`, the imported `typescript.md` and `CLAUDE.local.md`. Run `/memory` to see the same files with paths you can open. Then `cat .claude/instructions.log`: entries with `reason: "session_start"` and `"include"`. `packages/billing/CLAUDE.md` is not there yet.

Ask: "Read packages/billing/src/invoice.ts." Check the log again: the billing `CLAUDE.md` loads with `nested_traversal` and its import with `include`, triggered by the file you read.

### 4. Diagnose a hierarchy problem

Add a line to your **user** file: `echo "- Use pnpm, never npm." >> ~/.claude/CLAUDE.md`. In your session it works. Now simulate a new teammate who has none of your user config:

```bash
CLAUDE_CONFIG_DIR="$(mktemp -d)" claude -p "Which package manager should you use in this repo, and which instruction file says so?"
```

(With a fresh config directory, sign-in comes from `ANTHROPIC_API_KEY`; set it for this command if you normally use a subscription login.) The teammate's answer comes from the project `CLAUDE.md` (`npm test`), not `pnpm`, because user-level instructions never travel with the repo. Move the rule into the project `CLAUDE.md` if it is a team rule, then remove it from `~/.claude/CLAUDE.md`.

### 5. Path-scoped rules

```bash
cat > .claude/rules/testing.md <<'EOF'
---
paths:
  - "**/*.test.ts"
---
# Test conventions
- One behaviour per test; name tests "does X when Y".
- Use the fixtures in test/fixtures; never call the network.
EOF

cat > .claude/rules/api-conventions.md <<'EOF'
---
paths:
  - "src/api/**/*.ts"
---
# API conventions
- Handlers validate input with zod and return { error: { code, message } } on failure.
EOF

cat > .claude/rules/terraform.md <<'EOF'
---
paths:
  - "infra/terraform/**/*"
---
# Terraform
- Every resource gets the tags owner and cost_center. Never run terraform apply.
EOF

cat > .claude/rules/commits.md <<'EOF'
# Commits
- Conventional commit messages (feat:, fix:, chore:).
EOF
```

Start a **new** session (`/exit`, then `claude`), then:

1. Run `/context all`. `commits.md` (no `paths`) is loaded at launch; the three path-scoped rules are not.
2. Ask Claude to read `src/web/cart.test.ts`, then `packages/billing/src/proration.test.ts`. The log shows `testing.md` with `reason: "path_glob_match"`, the glob, and the triggering file. One rule covers test files in three directories.
3. Ask it to read `infra/terraform/main.tf`: `terraform.md` loads; `api-conventions.md` still hasn't.

Compare: a `CLAUDE.md` in each test directory would need three copies of the test conventions, and a new directory would silently get none.

### 6. Shared and personal MCP servers

Create the project file. The GitHub entry is optional; the docs server needs nothing.

```json
{
  "mcpServers": {
    "team-docs": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "${DOCS_ROOT:-./docs}"]
    },
    "github": {
      "type": "http",
      "url": "https://api.githubcopilot.com/mcp/",
      "headers": { "Authorization": "Bearer ${PARCELBOOK_GITHUB_PAT}" }
    }
  }
}
```

Save it as `.mcp.json` at the repo root and commit it: it contains no secret, only variable names. Each developer exports their own token (`export PARCELBOOK_GITHUB_PAT=...`). Use a name of your own: Claude Code deliberately expands some well-known credential variables to nothing in remote `url` and `headers` values.

Add a personal, experimental server at **user** scope (stored in `~/.claude.json`, available in all your projects, never committed):

```bash
claude mcp add --scope user memory-lab -- npx -y @modelcontextprotocol/server-memory
claude mcp list
```

Start `claude`, approve the project servers when asked, and run `/mcp`. All three servers are connected at once and their tools are all available. Try: "List the files in the team docs server, then store a note in memory-lab that money is in cents." Unset `PARCELBOOK_GITHUB_PAT` and run `claude mcp list` again: Claude Code warns that the variable is missing and names it, and the server keeps the unexpanded `${PARCELBOOK_GITHUB_PAT}` text rather than any real token.

### 7. A forked skill, and what `allowed-tools` really does

```bash
mkdir -p .claude/skills/map-module .claude/skills/scaffold-tests
cat > .claude/skills/map-module/SKILL.md <<'EOF'
---
name: map-module
description: Maps one module's exports, its callers across the repo and which exports lack tests. Use when someone asks how a module fits into the codebase.
argument-hint: [module-path]
context: fork
agent: Explore
background: false
allowed-tools: Read Grep Glob
---
Map the module at $ARGUMENTS.

1. List its exported names.
2. For each export, Grep the repo for callers outside the module.
3. Note which exports have no test that calls them.

Return at most 20 lines: a table of export, callers, tested (yes/no). No file contents.
EOF

cat > .claude/skills/scaffold-tests/SKILL.md <<'EOF'
---
name: scaffold-tests
description: Writes missing test files for a module, following the repo's test conventions.
argument-hint: [module-path]
disable-model-invocation: true
allowed-tools: Read Glob Write
disallowed-tools: Bash Edit
---
Write test files for any export in $ARGUMENTS that has none. Create new files only.
When you're done, run `npx vitest run` on the new files and report the result.
EOF
```

Start a new session in Manual mode with `claude --permission-mode default`, so permission prompts are visible. (Newer installs may start in auto mode, where a classifier approves most calls and the difference between pre-approved and prompted tools is hard to see.)

`background: false` makes the forked skill return its result in the same turn; without it, a forked skill runs in the background and its result arrives later. Also note that on macOS, Linux and WSL the Glob and Grep tools are not in Claude Code's default tool set: Claude searches with `find` and `grep` through Bash, and listing them in `allowed-tools` doesn't bring them back. That is why `scaffold-tests`, which blocks Bash, is given a file path rather than a directory to search.

1. Type `/map-module` and pause: the autocomplete shows `[module-path]`. Run `/map-module packages/billing`. Note the context size from `/context` before and after: only the short table comes back, not the files the Explore subagent read.
2. Run `/scaffold-tests src/api/refunds.ts` (the one `src/api` module without a test). Writes happen without a prompt because `Write` is pre-approved. The skill's last instruction asks for a test run, and that Bash call is denied: `disallowed-tools` blocks the listed tools while the skill is active (for a skill without `context: fork`, until the end of the turn that invoked it).
3. Remove the `disallowed-tools` line, delete the new test files and repeat. Bash is not blocked now; you get a normal permission prompt for it. `allowed-tools` grants permission for the tools it lists; it never removes the others.

Finally, add a team command in the older format, which still works, and a personal variant with its own name so it can't shadow the team's:

```bash
cat > .claude/commands/review-checklist.md <<'EOF'
Review the staged diff against our checklist: tests for changed behaviour, no floats for money, no new `any`.
EOF
mkdir -p ~/.claude/skills/my-review-notes
printf -- '---\ndescription: My personal review notes format\n---\nSummarise the staged diff as 3 bullets for my notes.\n' > ~/.claude/skills/my-review-notes/SKILL.md
```

`/review-checklist` reaches every teammate through git; `/my-review-notes` exists only on your machine.

### 8. Plan mode vs direct execution on three task sizes

Run each task in a fresh session and record: files touched, whether anything was redone, and time to an acceptable result.

| Task | Prompt | Mode to use |
|---|---|---|
| A. Single-file bug with a clear trace | "`refundable([], 0)` throws `TypeError: Reduce of empty array with no initial value` at src/api/refunds.ts:2. Fix it and add a test." | Direct execution |
| B. Library migration across many files | "Replace moment with date-fns everywhere, keeping behaviour identical." | `claude --permission-mode plan`; review the plan; then approve and let it execute |
| C. A feature with several valid designs | "Add rate limiting to the API handlers." | Plan mode; ask Claude to interview you about limits, storage and failure behaviour before it proposes options |

For B, ask Claude in plan mode to use the Explore subagent to find every moment call site first, so the discovery output stays out of your main context. Then run B again in direct mode for comparison and note what you had to correct.

## What to observe

- `/context all`, `/memory` and the `InstructionsLoaded` log answer "is Claude even seeing this instruction?" before you rewrite anything.
- User-level `~/.claude/CLAUDE.md` silently disappears for teammates; project files and imports travel with git.
- Path-scoped rules load only when a matching file is read or edited, so test conventions cost no context while you work on Terraform.
- `context: fork` returns a summary, not the exploration transcript. `allowed-tools` pre-approves; `disallowed-tools` (or an agent type without the tool) actually blocks.
- The committed `.mcp.json` holds variable names, never tokens. Project and user servers connect side by side.
- Plan mode pays off when the scope is large or the design is open; for the one-line fix it only adds a step.

## Checklist

- [ ] Wrote a project `CLAUDE.md` with an `@` import and a package-level `CLAUDE.md` that imports its own standard
- [ ] Confirmed which files loaded with `/context all`, `/memory` and an `InstructionsLoaded` log
- [ ] Reproduced a teammate missing a rule that lived only in `~/.claude/CLAUDE.md`, and fixed it at project level
- [ ] Created path-scoped rules and saw them load only for matching files, including test files in several directories
- [ ] Built a forked skill with `argument-hint`, and showed that `allowed-tools` pre-approves while `disallowed-tools` blocks
- [ ] Committed a `.mcp.json` that uses `${VAR}` and `${VAR:-default}`, added a user-scope server, and saw both connected
- [ ] Ran the three tasks and recorded where plan mode helped and where direct execution was enough
