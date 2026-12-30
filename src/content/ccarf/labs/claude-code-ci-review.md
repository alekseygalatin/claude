# Lab: Claude Code as a CI reviewer with structured findings

**Goal:** build a pull-request review step that runs `claude -p` non-interactively, returns findings as schema-validated JSON ready to post as inline PR comments, takes its review criteria from `CLAUDE.md`, splits the work into per-file passes plus a cross-file integration pass, re-reviews after new commits without repeating itself, and measures its own false-positive rate against a seeded answer key. You also compare self-review by the generating session with review by an independent instance.

**Skills exercised:** Claude Code in CI/CD (f3.6), explicit review criteria (f4.1), multi-instance and multi-pass review (f4.6), task decomposition (f1.6).

**Tested with:** Claude Code 2.1.x CLI, `jq` 1.7, Python 3.12 with `pytest` 8, `git` 2.4x, optional `gh` 2.x for posting. **Cost:** about 60 `claude -p` runs on a tiny repo (each `review.sh` call is six runs: five files plus the integration pass), roughly US$3–8 depending on Claude Code's default model. Each run is bounded with `--max-turns`.

## Prerequisites

- Claude Code installed (`npm install -g @anthropic-ai/claude-code@latest`, or the native installer) and `ANTHROPIC_API_KEY` exported, as it would be in CI
- `jq`, `python3 -m pip install pytest`
- Optional: a GitHub repository and `gh auth login` if you want to post real comments in step 6. Everything else runs locally.

## Steps

### 1. A fixture repository with seeded issues

```bash
mkdir ledgerline && cd ledgerline && git init -q -b main && mkdir -p ledger tests .review
touch ledger/__init__.py tests/__init__.py
cat > ledger/money.py <<'EOF'
def to_amount(text: str) -> float:
    """Parse '12.34' into dollars."""
    return round(float(text), 2)
EOF
cat > ledger/invoice.py <<'EOF'
from ledger.money import to_amount


def invoice_total(lines: list[str]) -> str:
    total = sum(to_amount(x) for x in lines)
    return f"${total:.2f}"
EOF
git add -A && git commit -qm "base"

git checkout -qb feature/ledger-updates
cat > ledger/money.py <<'EOF'
def to_amount(text: str) -> int:
    """Parse a non-negative amount with at most two decimals, like '12.34', into integer cents."""
    dollars, _, cents = text.partition(".")
    return int(dollars) * 100 + int((cents + "00")[:2])
EOF
cat > ledger/pagination.py <<'EOF'
def page(items: list, number: int, size: int) -> list:
    """Return page `number` (0-based) of `items`."""
    start = number * size
    return items[start:start + size + 1]
EOF
cat > ledger/search.py <<'EOF'
import sqlite3


def find_entries(conn: sqlite3.Connection, account: str, text: str) -> list[tuple]:
    q = f"SELECT id, memo FROM entries WHERE account = '{account}' AND memo LIKE '%{text}%'"
    return conn.execute(q).fetchall()
EOF
cat > ledger/fees.py <<'EOF'
def monthly_fee(balance_cents: int, closed: bool) -> int:
    """Return the monthly fee in cents. Returns None when the account is closed."""
    if closed:
        raise ValueError("account closed")
    f = 0 if balance_cents >= 100_000 else 500
    return f
EOF
cat > ledger/worker.py <<'EOF'
import logging

log = logging.getLogger(__name__)


def run_forever(queue, handle):
    while True:
        job = queue.get()
        try:
            handle(job)
        except Exception:
            log.exception("job %s failed", job.id)
            continue
EOF
git add -A && git commit -qm "ledger updates"
```

The answer key, which the reviewer never sees, lists four real issues. The worker's broad `except` is an accepted local pattern, and `f` is only a naming nit.

```json
{
  "real": [
    {"path": "ledger/pagination.py", "category": "bug"},
    {"path": "ledger/search.py", "category": "security"},
    {"path": "ledger/fees.py", "category": "comment_mismatch"},
    {"path": "ledger/money.py", "category": "cross_file", "also_path": "ledger/invoice.py"}
  ]
}
```

Save it **outside** the repository, as `../answer-key.json`, so the reviewer can't read it. In a real pipeline this file wouldn't exist; it's how you measure precision while tuning.

### 2. Review criteria in `CLAUDE.md`

`claude -p` loads the project `CLAUDE.md` like an interactive session, so this is where CI gets its review criteria, severity scale and test conventions. Commit it on `main` and merge it into the feature branch.

```bash
git checkout -q main
cat > CLAUDE.md <<'EOF'
# Ledgerline

## Code review criteria (CI)
Report only these categories:
- bug: returns a wrong result or crashes for some valid input. Name the input.
- security: untrusted input reaches SQL, a shell, a file path or a template without parameterisation or validation.
- comment_mismatch: a comment or docstring states behaviour the code does not have. Vague comments are not findings.
- cross_file: a change breaks a caller or a contract in another file.
Do not report: naming, formatting, line length, type hints, TODOs, or these accepted patterns:
- `except Exception` with `log.exception` inside a long-running worker loop (workers must survive bad jobs).

## Severity
- blocker: wrong money amounts, data loss, or an exploitable security issue. Example: dollars stored where cents are expected.
- major: wrong result or crash for a plausible input. Example: `items[0]` on a list that can be empty.
- minor: wrong only for unusual input, or a misleading docstring. Example: docstring says "sorted", code keeps insertion order.

## Tests
- pytest. Fixtures in tests/conftest.py: `ledger_db` (in-memory sqlite, 20 entries), `frozen_clock`.
- A valuable test pins behaviour a customer would notice. No tests for trivial getters.
EOF
git add CLAUDE.md && git commit -qm "review criteria" && git checkout -q feature/ledger-updates && git merge -q main -m "merge main"
```

### 3. The findings schema and a per-file pass

```json
{
  "type": "object",
  "properties": {
    "findings": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "path": {"type": "string"},
          "line": {"type": "integer"},
          "category": {"type": "string", "enum": ["bug", "security", "comment_mismatch", "cross_file"]},
          "severity": {"type": "string", "enum": ["blocker", "major", "minor"]},
          "detected_pattern": {"type": "string", "description": "Short name of the code construct, e.g. fstring-sql"},
          "title": {"type": "string"},
          "explanation": {"type": "string"},
          "suggested_fix": {"type": "string"}
        },
        "required": ["path", "line", "category", "severity", "detected_pattern", "title", "explanation", "suggested_fix"]
      }
    }
  },
  "required": ["findings"]
}
```

Save it as `.review/findings.schema.json`, then write the review script:

```bash
#!/usr/bin/env bash
# .review/review.sh: per-file passes, then one integration pass. Usage: .review/review.sh [prior-findings.json]
set -euo pipefail
BASE=${BASE:-main}
SCHEMA=$(cat .review/findings.schema.json)
OUT=.review/out; rm -rf "$OUT"; mkdir -p "$OUT"
PRIOR=${1:-}
PRIOR_NOTE=""
if [ -n "$PRIOR" ]; then
  PRIOR_NOTE="Earlier findings on this PR already have comments; do not report them again.
Report only issues that are not in this list: $(jq -c '[.[] | {path, line, title}]' "$PRIOR")"
fi

review() {  # $1 = output name, $2 = prompt
  claude -p "$2" \
    --output-format json --json-schema "$SCHEMA" \
    --tools "Read,Grep,Glob" --allowedTools "Read,Grep,Glob" \
    --max-turns 12 > "$OUT/$1.json"
  jq -e '.structured_output' "$OUT/$1.json" > /dev/null || { echo "no structured output for $1" >&2; exit 1; }
}

for f in $(git diff --name-only "$BASE...HEAD" -- '*.py'); do
  review "file-$(echo "$f" | tr / _)" "You are the CI reviewer for one file of a pull request: $f.
Apply the review criteria and severity definitions in CLAUDE.md exactly; skip everything they exclude.
Report issues inside this file only; cross-file effects belong to a later pass. Use the new-file line numbers.
$PRIOR_NOTE
Diff:
$(git diff "$BASE...HEAD" -- "$f")"
done

review integration "You are the CI reviewer for cross-file effects of a pull request.
Changed files: $(git diff --name-only "$BASE...HEAD" | tr '\n' ' ')
Look only for category cross_file: a changed signature, return type, unit or contract that breaks a caller.
Grep the whole repository for callers of every changed function, including files the PR did not touch.
$PRIOR_NOTE
Full diff:
$(git diff "$BASE...HEAD")"

jq -s '[.[].structured_output.findings[]] | unique_by([.path, .line, .category])' "$OUT"/*.json > .review/findings.json
jq -r '.[] | "\(.severity)\t\(.category)\t\(.path):\(.line)\t\(.title)"' .review/findings.json
```

```bash
chmod +x .review/review.sh && .review/review.sh
```

Note what makes this safe to run unattended: `-p` never waits for input, `--tools` removes Bash, Edit and Write from the session, `--allowedTools` pre-approves the read tools, and `--max-turns` bounds each run. The script fails the job if a run returns no `structured_output`.

### 4. Measure precision against the answer key

```python
# .review/score.py
import json
import sys
from collections import Counter

key = json.load(open("../answer-key.json"))["real"]
found = json.load(open(sys.argv[1] if len(sys.argv) > 1 else ".review/findings.json"))


def is_real(f):
    return any(f["category"] == k["category"] and f["path"] in (k["path"], k.get("also_path")) for k in key)


tp = [f for f in found if is_real(f)]
fp = [f for f in found if not is_real(f)]
hit = {(k["path"], k["category"]) for k in key
       if any(f["category"] == k["category"] and f["path"] in (k["path"], k.get("also_path")) for f in found)}
print(f"findings={len(found)} precision={len(tp) / max(len(found), 1):.0%} recall={len(hit)}/{len(key)}")
by_cat = Counter((f["category"], is_real(f)) for f in found)
for cat in ("bug", "security", "comment_mismatch", "cross_file"):
    print(f"  {cat:17} true={by_cat[(cat, True)]} false={by_cat[(cat, False)]}")
for f in fp:
    print(f"  FALSE POSITIVE {f['path']}:{f['line']} [{f['detected_pattern']}] {f['title']}")
```

Run the review three times and score each run (`python .review/score.py`). Check which pass found the `money.py`/`invoice.py` unit change: the per-file pass for `money.py` sees a correct function; the integration pass that searches for callers is where it should appear. The `detected_pattern` values on false positives show which constructs trigger them.

### 5. Explicit criteria vs "be conservative"

Replace the whole **Code review criteria** and **Severity** sections of `CLAUDE.md` with one line: `Review for problems. Be conservative and only report high-confidence findings.` Commit, rerun the review three times and score again. Compare precision, recall and how consistent severities are. Then restore the explicit criteria.

If one category produces most of the false positives (often `comment_mismatch`), add a line to `CLAUDE.md` that turns it off for now ("Do not report comment_mismatch until further notice") and rescore. Turning a noisy category off keeps developers trusting the others while you improve its criteria with concrete examples of what does and doesn't count.

### 6. Post findings as inline comments

```python
# .review/post.py: builds one GitHub review with inline comments; prints it unless POST=1
import json
import os
import subprocess

findings = json.load(open(".review/findings.json"))
sha = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
payload = {"commit_id": sha, "event": "COMMENT",
           "body": f"Automated review: {len(findings)} finding(s).",
           "comments": [{"path": f["path"], "line": f["line"], "side": "RIGHT",
                         "body": f"**{f['severity']} / {f['category']}**: {f['title']}\n\n{f['explanation']}\n\n"
                                 f"Suggested fix: {f['suggested_fix']}"} for f in findings]}
if os.environ.get("POST") == "1":
    repo, pr = os.environ["REPO"], os.environ["PR"]
    subprocess.run(["gh", "api", f"repos/{repo}/pulls/{pr}/reviews", "--method", "POST", "--input", "-"],
                   input=json.dumps(payload), text=True, check=True)
else:
    print(json.dumps(payload, indent=2))
```

Run `python .review/post.py` and check that every comment has a path and a line inside the diff. If you have a test repository, push the branch, open a PR and run with `POST=1 REPO=owner/name PR=<number>`.

### 7. Re-review after new commits

Fix the pagination bug, leave the SQL issue, and introduce a new problem:

```bash
cp .review/findings.json .review/prior.json
sed -i.bak 's/start + size + 1/start + size/' ledger/pagination.py && rm ledger/pagination.py.bak
cat >> ledger/pagination.py <<'EOF'


def page_count(total: int, size: int) -> int:
    return total // size
EOF
git commit -qam "fix paging, add page_count"
.review/review.sh .review/prior.json
```

`page_count` rounds down (10 items at size 3 gives 3 pages, not 4) and divides by zero for size 0. The second run should report it as a new finding and should not repeat the SQL finding, which already has a comment.

New issues are half of the job; the other half is which earlier findings are still unaddressed. Ask for that separately, in its own small schema, so it never turns into duplicate comments:

```bash
claude -p "Earlier review findings for this PR: $(jq -c 'to_entries | map({index: .key} + (.value | {path, line, title}))' .review/prior.json)
For each one, read the current code and say whether it is fixed or still open, with one line of evidence." \
  --output-format json --tools "Read,Grep,Glob" --allowedTools "Read,Grep,Glob" --max-turns 8 \
  --json-schema '{"type":"object","properties":{"status":{"type":"array","items":{"type":"object","properties":{"index":{"type":"integer"},"state":{"type":"string","enum":["fixed","still_open"]},"evidence":{"type":"string"}},"required":["index","state","evidence"]}}},"required":["status"]}' \
  | jq '.structured_output.status'
```

Post the new findings as comments and put the still-open count in the review summary. Check: zero duplicates between `.review/prior.json` and the new `.review/findings.json`, pagination reported as fixed, SQL as still open.

### 8. Self-review vs an independent reviewer

Write a short spec and let one session implement it, keeping its session ID:

```bash
cat > PRORATION.md <<'EOF'
prorate(amount_cents, days_used, days_in_period) -> int
- Returns the share of amount_cents for days_used, rounded half-to-even to whole cents.
- days_used may equal days_in_period (full period) but never exceed it: raise ValueError.
- days_in_period of 0 raises ValueError. Negative inputs raise ValueError.
EOF
GEN=$(claude -p "Implement prorate in ledger/proration.py exactly as PRORATION.md specifies. No tests." \
  --allowedTools "Read,Write" --output-format json | jq -r '.session_id')

claude -p "Review the code you just wrote against PRORATION.md. List every defect." --resume "$GEN" \
  --output-format json --json-schema "$(cat .review/findings.schema.json)" --allowedTools "Read" \
  | jq '.structured_output.findings | length'

claude -p "Review ledger/proration.py against PRORATION.md and the criteria in CLAUDE.md. List every defect." \
  --output-format json --json-schema "$(cat .review/findings.schema.json)" --tools "Read,Grep,Glob" --allowedTools "Read,Grep,Glob" \
  | jq '.structured_output.findings | length'
```

Then judge both reviews against tests the generator never saw:

```python
# tests/test_proration_hidden.py
import pytest
from ledger.proration import prorate


def test_half_even_rounding():
    assert prorate(1001, 1, 2) == 500          # 500.5 rounds to even
    assert prorate(1003, 1, 2) == 502          # 501.5 rounds to even

def test_full_period():
    assert prorate(999, 30, 30) == 999

@pytest.mark.parametrize("args", [(100, 31, 30), (100, 1, 0), (-1, 1, 30), (100, -1, 30)])
def test_invalid(args):
    with pytest.raises(ValueError):
        prorate(*args)
```

Run `python -m pytest -q tests/test_proration_hidden.py`. For each failing test, note whether the self-review, the independent review, or neither flagged it. Repeat the whole step twice with a fresh generator. The generating session carries the reasoning that produced its choices; the independent instance reads only the spec and the code.

### 9. Wire it into a pipeline

A minimal GitHub Actions job:

```yaml
# .github/workflows/claude-review.yml
name: claude-review
on: pull_request
jobs:
  review:
    runs-on: ubuntu-latest
    permissions: { contents: read, pull-requests: write }
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - run: npm install -g @anthropic-ai/claude-code@latest
      - run: BASE=origin/${{ github.base_ref }} .review/review.sh
        env: { ANTHROPIC_API_KEY: "${{ secrets.ANTHROPIC_API_KEY }}" }
      - run: POST=1 REPO=${{ github.repository }} PR=${{ github.event.number }} python3 .review/post.py
        env: { GH_TOKEN: "${{ github.token }}" }
```

A security note before you use this on real repositories: without `--bare`, `claude -p` runs hooks from the checked-out `.claude/settings.json` and connects servers from `.mcp.json` without asking, and a pull request can change those files. For PRs from people outside your team, run the review from a trusted checkout of the base branch and pass the PR diff in the prompt, or use `--bare` with `--append-system-prompt-file` pointing at your review criteria (bare mode skips `CLAUDE.md`, hooks and MCP auto-discovery, so you must pass the criteria explicitly).

This pre-merge check blocks developers, so it uses synchronous `claude -p` calls. A nightly job that reviews the whole repository could use the Message Batches API instead.

## What to observe

- `-p` plus `--output-format json --json-schema` gives you a `structured_output` field you can post without parsing prose. Check it exists before using it.
- Review criteria in `CLAUDE.md` reach every CI run; changing them changes behaviour without touching the pipeline.
- Explicit report/skip categories with severity examples raise precision more than "be conservative" does, and a per-category false-positive count tells you which category to turn off first.
- Per-file passes give each file full attention; the cross-file unit change shows up in the integration pass that searches for callers.
- Passing prior findings into the re-review stops duplicate comments.
- The independent reviewer, without the generator's reasoning, tends to question choices the generating session defends. Measure it with hidden tests rather than taking it on trust.

## Checklist

- [ ] Ran `claude -p` with `--output-format json --json-schema` and failed the job when `structured_output` was missing
- [ ] Put review criteria, severity examples and test fixture conventions in `CLAUDE.md` and saw CI runs use them
- [ ] Split the review into per-file passes plus an integration pass, and identified which pass caught the cross-file bug
- [ ] Measured precision and recall per category against an answer key over repeated runs
- [ ] Compared explicit criteria with a "be conservative" instruction, and turned off the noisiest category
- [ ] Built an inline-comment payload from findings (and optionally posted it)
- [ ] Re-reviewed after a new commit with prior findings in context and got no duplicate comments
- [ ] Compared self-review by the generating session with an independent review using hidden tests
