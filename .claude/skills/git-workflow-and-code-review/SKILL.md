---
name: git-workflow-and-code-review
description: Procedure for branches, commits, PRs, evidence, self-review, and independent review in Cafe ERP. Adds no authority.
---

# Git Workflow and Code Review

## When to use

Every slice, from branch creation to merge.

## Governing documents (authoritative)

- `docs/09-DEVELOPER-PLAYBOOK.md` §5, §7, §14, §15, §19
- `docs/00-INDEX.md` §2.3 (reviewer reading order)
- `.github/pull_request_template.md`

If this skill conflicts with a document, the document wins.

## Procedure

1. Branch from `main`: `slice/<phase>.<n>-<slug>`.
2. One logical change per commit. Message: `type(area): summary [REQ-ID]`.
3. Never mix refactor with behavior change.
4. Run the full local gate before pushing.
5. Self-review the diff with `09-PLAYBOOK` §14; fix what you find.
6. Update `docs/15-PROGRESS.md`, `CHANGELOG.md`, and add an ADR if a decision was made.
7. Open a PR with the slice report as the description and the evidence block filled.
8. Require CI green on the exact head commit; no merge otherwise.
9. Reviewer reads `00-INDEX` §2.3, the brief, the report, and the diff on that commit.
10. Merge only after TD acceptance. Do not start the next slice before its gate.

## Verification

```text
git status
git log -1 --oneline
git diff main...HEAD --stat
```

- Commit SHA in the report matches the CI run.
- No unrelated files in the diff.
- No secrets, data, backups, or `node_modules` committed.

## Forbidden

- Force-push or history rewrite.
- Merging with failing checks.
- Committing generated data, databases, or secrets.
- Reformatting unrelated files.
- "Works on my machine" as evidence.
- Self-signing a gate.

## Output

Return branch, head SHA, PR link, CI link on that SHA, and the review verdict.
