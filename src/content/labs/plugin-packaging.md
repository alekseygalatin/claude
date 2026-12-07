# Lab: Package a workflow as a plugin and install it from a local marketplace

**Goal:** turn a team's slash-command workflow, a model-invoked skill and a hook into one Claude Code plugin, list it in a local marketplace, validate both, install it by name, and then see how a team or organisation would roll it out.

**Skills exercised:** packaging and distributing Claude Code workflows (d7.1).

## Prerequisites

- Claude Code installed and signed in
- `jq` installed (used by the hook)
- A scratch directory: `mkdir plugin-lab && cd plugin-lab`

## Steps

### 1. Create the plugin skeleton

```bash
mkdir -p acme-marketplace/.claude-plugin
mkdir -p acme-marketplace/plugins/team-tools/.claude-plugin
cd acme-marketplace/plugins/team-tools
mkdir -p skills/release-notes skills/pr-checklist hooks
```

Manifest at `.claude-plugin/plugin.json` — only this file goes inside `.claude-plugin/`:

```json
{
  "name": "team-tools",
  "description": "Acme engineering workflows: release notes, PR checklist, push guard",
  "version": "1.0.0",
  "author": { "name": "Acme Platform Team" }
}
```

### 2. Add a user-invoked slash command (as a skill)

`skills/release-notes/SKILL.md` — `disable-model-invocation: true` means it runs only when someone types the command:

```markdown
---
name: release-notes
description: Draft release notes from commits since the last tag
disable-model-invocation: true
---

1. Run `git describe --tags --abbrev=0` to find the last tag, then `git log <tag>..HEAD --oneline`.
2. Group commits into Features, Fixes, and Internal. Drop merge commits.
3. Write the notes in Markdown with one bullet per user-visible change.
4. Do not invent changes that are not in the log.
```

### 3. Add a model-invoked skill

`skills/pr-checklist/SKILL.md` — Claude sees only the name and description until it decides the skill is relevant:

```markdown
---
name: pr-checklist
description: Acme's pull request checklist. Use when preparing, reviewing, or describing a pull request.
---

Before a PR is ready:
- Tests added or updated for every behaviour change, and `npm test` passes.
- No secrets, credentials or `.env` content in the diff.
- PR description states whether AI assistance was used and names the accountable engineer.
- Diff under ~400 changed lines; otherwise propose a split.
```

### 4. Add a hook

`hooks/hooks.json` has the same shape as `hooks` in a settings file. Reference plugin files through `${CLAUDE_PLUGIN_ROOT}`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "\"${CLAUDE_PLUGIN_ROOT}\"/hooks/no-push-main.sh" }
        ]
      }
    ]
  }
}
```

```bash
cat > hooks/no-push-main.sh <<'EOF'
#!/usr/bin/env bash
cmd=$(jq -r '.tool_input.command // ""')
if grep -Eq 'git[[:space:]]+push([[:space:]].*)?[[:space:]](origin[[:space:]]+)?(main|master)([[:space:]]|$)' <<<"$cmd"; then
  echo "team-tools: direct pushes to main are blocked; open a pull request instead." >&2
  exit 2
fi
exit 0
EOF
chmod +x hooks/no-push-main.sh
```

### 5. Validate and try the plugin without a marketplace

```bash
claude plugin validate .
claude --plugin-dir .
```

In the session: run `/team-tools:release-notes`, ask "help me prepare this PR" (the checklist skill should load), and ask Claude to `git push origin main` (the hook blocks it). Run `/plugin` and open the **Installed**/**Errors** tabs. Edit a file and run `/reload-plugins` to pick up changes. Exit when done.

### 6. Create the marketplace

```bash
cd ../..   # back to acme-marketplace/
cat > .claude-plugin/marketplace.json <<'EOF'
{
  "name": "acme-marketplace",
  "description": "Acme internal Claude Code plugins",
  "owner": { "name": "Acme Platform Team" },
  "plugins": [
    {
      "name": "team-tools",
      "source": "./plugins/team-tools",
      "description": "Release notes, PR checklist, and a push-to-main guard"
    }
  ]
}
EOF
claude plugin validate .
```

Rules to remember: the entry `name` must match the plugin's manifest `name`; relative `source` paths are written from the marketplace root and must not contain `..`.

### 7. Add the marketplace and install by name

```bash
claude plugin marketplace add ./           # from inside acme-marketplace/
claude plugin install team-tools@acme-marketplace
claude plugin list
claude plugin details team-tools
```

Start a new `claude` session anywhere and run `/team-tools:release-notes`.

### 8. Plan the rollout (read, adapt, don't necessarily apply)

Per-repository rollout — commit to a repo's `.claude/settings.json` (applies after each contributor trusts the folder):

```json
{
  "extraKnownMarketplaces": {
    "acme-marketplace": { "source": { "source": "github", "repo": "acme/claude-marketplace" } }
  },
  "enabledPlugins": { "team-tools@acme-marketplace": true }
}
```

Organisation-wide enforcement — the same keys in **managed settings**, plus a source allowlist and no sideloading:

```json
{
  "strictKnownMarketplaces": [
    { "source": "github", "repo": "acme/claude-marketplace" },
    { "source": "github", "repo": "anthropics/claude-plugins-official" }
  ],
  "extraKnownMarketplaces": {
    "acme-marketplace": { "source": { "source": "github", "repo": "acme/claude-marketplace" }, "autoUpdate": true }
  },
  "enabledPlugins": { "team-tools@acme-marketplace": true },
  "disableSideloadFlags": true
}
```

### 9. Clean up

```bash
claude plugin marketplace remove acme-marketplace
```

## What to observe

- Plugin skills are namespaced (`/team-tools:release-notes`), so they can't collide with another plugin's `release-notes`.
- The model-invoked skill costs only its name and description in context until it is used; the full checklist loads on demand.
- Plugin hooks have no namespace and fire for every session where the plugin is enabled — a hook also defined in your settings would run twice.
- `claude plugin validate` catches manifest and marketplace mistakes before your users do; run it in the marketplace repo's CI.
- Project settings share a default; only managed settings enforce it.

## Checklist

- [ ] Built a plugin with a manifest, a user-invoked skill, a model-invoked skill, and a `PreToolUse` hook using `${CLAUDE_PLUGIN_ROOT}`
- [ ] Validated the plugin and tested it with `--plugin-dir` and `/reload-plugins`
- [ ] Created and validated a `marketplace.json` with a relative-path source
- [ ] Added the marketplace and installed the plugin as `team-tools@acme-marketplace`
- [ ] Wrote the per-repository and managed-settings rollout configurations and can explain the difference
