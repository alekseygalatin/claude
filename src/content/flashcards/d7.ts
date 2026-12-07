import type { Flashcard } from '../types'

export const flashcards: Flashcard[] = [
  // d7.1 Packaging and Distributing Claude Code Workflows
  {
    id: 'd7-f001',
    domain: 'd7',
    skill: 'd7.1',
    front: 'What is a Claude Code plugin and what can it bundle?',
    back: 'A directory with a .claude-plugin/plugin.json manifest that Claude Code installs as one unit. It can bundle skills (and legacy commands), subagents in agents/, hooks in hooks/hooks.json, and MCP servers in .mcp.json.',
  },
  {
    id: 'd7-f002',
    domain: 'd7',
    skill: 'd7.1',
    front: 'What is a plugin marketplace, and how do users install from one?',
    back: 'A repo or directory with .claude-plugin/marketplace.json (name, owner, plugins[] with name and source). Users add it once (claude plugin marketplace add <source>) and install by plugin@marketplace.',
  },
  {
    id: 'd7-f003',
    domain: 'd7',
    skill: 'd7.1',
    front: 'Repo-scoped vs org-wide distribution: where do extraKnownMarketplaces and enabledPlugins go?',
    back: 'For one repository: the committed .claude/settings.json (marketplace registers after folder trust). For the whole fleet with enforcement: managed settings, where users cannot override them.',
  },
  {
    id: 'd7-f004',
    domain: 'd7',
    skill: 'd7.1',
    front: 'Which managed keys lock down plugin sources?',
    back: 'strictKnownMarketplaces (allowlist of marketplace sources; [] blocks all), blockedMarketplaces (blocklist, checked first), and disableSideloadFlags (rejects --plugin-dir and similar). enabledPlugins false blocks a single plugin.',
  },
  {
    id: 'd7-f005',
    domain: 'd7',
    skill: 'd7.1',
    front: 'When would you NOT package something as a plugin?',
    back: 'When it serves one project or one person: standalone skills, agents, hooks or MCP config under .claude/ or ~/.claude work fine. Use a plugin to share across projects, publish versions, or install as one unit.',
  },
  {
    id: 'd7-f006',
    domain: 'd7',
    skill: 'd7.1',
    front: 'Skill vs CLAUDE.md for a long, occasional procedure?',
    back: 'Skill. CLAUDE.md (and unscoped rules) load every session and cost context; skill content loads only when invoked or relevant. Keep CLAUDE.md short (docs suggest under ~200 lines).',
  },

  // d7.2 Agent SDK and Claude Code Configuration
  {
    id: 'd7-f007',
    domain: 'd7',
    skill: 'd7.2',
    front: 'Claude Code settings precedence (highest first)?',
    back: 'Managed settings > command line (--settings) > project local (.claude/settings.local.json) > shared project (.claude/settings.json) > user (~/.claude/settings.json). List keys such as permissions.allow merge across levels.',
  },
  {
    id: 'd7-f008',
    domain: 'd7',
    skill: 'd7.2',
    front: 'In what order are permission rules evaluated?',
    back: 'deny, then ask, then allow; first match wins and specificity does not change the order. A deny in any scope beats an allow in any other scope.',
  },
  {
    id: 'd7-f009',
    domain: 'd7',
    skill: 'd7.2',
    front: 'Name the Claude Code permission modes.',
    back: 'default (Manual; prompts), acceptEdits (auto-accepts file edits and common fs commands), plan (explore, no source edits), auto (classifier reviews actions), dontAsk (denies anything that would prompt), bypassPermissions (skips prompts; isolated environments only).',
  },
  {
    id: 'd7-f010',
    domain: 'd7',
    skill: 'd7.2',
    front: 'How does a PreToolUse hook block a tool call?',
    back: 'Exit code 2 (stderr is fed back to Claude), or exit 0 with JSON hookSpecificOutput.permissionDecision "deny". A hook "allow" does not override matching deny or ask rules.',
  },
  {
    id: 'd7-f011',
    domain: 'd7',
    skill: 'd7.2',
    front: 'CLAUDE.md vs settings: which enforces?',
    back: 'Settings (permissions, hooks, sandbox) are enforced by the client. CLAUDE.md is context that shapes behavior but is not a hard enforcement layer.',
  },
  {
    id: 'd7-f012',
    domain: 'd7',
    skill: 'd7.2',
    front: 'Agent SDK: what does omitting settingSources do, and when should you pass []?',
    back: 'Omitted = load user, project and local settings, CLAUDE.md and .claude/ skills/agents like the CLI. Pass [] (and isolate the filesystem) for deterministic or multi-tenant agents; managed policy still loads.',
  },
  {
    id: 'd7-f013',
    domain: 'd7',
    skill: 'd7.2',
    front: 'Headless CI essentials for claude -p?',
    back: '--output-format json (result, session_id, total_cost_usd) or --json-schema for structured_output; narrow --allowedTools or --permission-mode; --bare to skip auto-discovered hooks, MCP servers and CLAUDE.md.',
  },

  // d7.3 Accountability for AI-Generated Code
  {
    id: 'd7-f014',
    domain: 'd7',
    skill: 'd7.3',
    front: 'Who owns AI-generated code after it merges?',
    back: 'The humans who submitted and approved it, exactly as for hand-written code. The AI is a tool; accountability stays with the author and reviewer under normal change management.',
  },
  {
    id: 'd7-f015',
    domain: 'd7',
    skill: 'd7.3',
    front: 'Can an AI review satisfy a required PR approval?',
    back: 'No. AI review is advisory; never let automation approve its own (or another AI’s) PR. Require a human code owner approval enforced by server-side branch protection.',
  },
  {
    id: 'd7-f016',
    domain: 'd7',
    skill: 'd7.3',
    front: 'How do you keep provenance of AI-assisted changes?',
    back: 'Keep Claude Code’s commit attribution trailer (attribution setting; can be managed), add a structured PR field naming AI use and the accountable engineer, and enforce it with a CI check.',
  },
  {
    id: 'd7-f017',
    domain: 'd7',
    skill: 'd7.3',
    front: 'Why are AI-written tests not enough to verify AI-written code?',
    back: 'Tests derived from the implementation share its blind spots and can be tautological. Gate on spec-derived acceptance tests that humans write or review independently; coverage is not correctness.',
  },
  {
    id: 'd7-f018',
    domain: 'd7',
    skill: 'd7.3',
    front: 'Reviewers rubber-stamp huge AI diffs. What fixes it without killing velocity?',
    back: 'Cap PR size, require tests/lint/secret scanning to pass before human review, and focus human attention on high-risk paths. Adding more blanket approvals just increases fatigue.',
  },
]
