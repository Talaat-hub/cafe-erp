# Handoff — <DATE> <SESSION>

**From:**
**To:** next session (builder or TD)
**Purpose:** allow a fresh session to resume with no chat history.

---

## 1. Repository state

```text
Branch:      <name>
Head:        <full SHA>
Remote:      <origin/main SHA>
Working tree: <clean | files listed below>
```

Uncommitted files:

| File | State | Owner |
|---|---|---|
| <path> | <modified/untracked, why> | <name> |

## 2. Last green state

```text
Slice:   <phase>.<n>
Commit:  <SHA>
CI:      <link on that SHA>
Result:  <tests passed, build, coverage>
```

## 3. What is done

- <...>

## 4. What is next (ordered)

1. <...>
2. <...>
3. <...>

## 5. Must not do

- Force-push or rewrite history.
- Add runtime dependencies without an ADR.
- Change scope without a change request.
- Import or copy `UniversalHardware.js`.
- <slice-specific restriction>

## 6. Next gate

| Gate | Needs | Signer |
|---|---|---|
| <gate> | <evidence> | <principal> |

## 7. Open defaults awaiting confirmation

| ID | Default | Confirm by |
|---|---|---|
| <D-NNN> | <value> | <gate> |

## 8. Open blockers / conflicts

| ID | Summary | Owner | Deadline |
|---|---|---|---|
| <B-NNN / C-NNN> | <...> | <...> | <...> |

## 9. Environment notes

<OS, Node/Electron versions, local DB state, how to start, known local quirks.>

## 10. First three commands for the next session

```text
1. git status && git log -1 --oneline
2. <verify one claim, e.g. npm test>
3. <open the next slice brief>
```
