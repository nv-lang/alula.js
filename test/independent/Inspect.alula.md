# Machine: Inspect

- machine: Inspect
- revision: 1
- alula_version: 0.38
- language: en

## Types

```
Finding { ready bool, points int>=0, detail str }
```

## Input

| name | type | note |
|---|---|---|
| label | str | accession |
| count | int>=0 | starting rank |
| profile | str | style |

## Data

| name | type | initial | non_decreasing |
|---|---|---|---|
| label | str | input.label | — |
| count | int>=0 | input.count | — |
| profile | str | input.profile | — |
| note | ?str | none | — |
| issue | "" \| "late" \| "missing" | "" | — |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| editor | editor | agent(result str) | — | — | — | — | edits |
| enhanced | enhanced | enhanced(result GateOutcome) | — | — | — | continue { human_word str, author str, source str }, halt | enhanced_attempt |

- Request limit: 1

## Includes

### Pause
- File: libs/pause.en.alula.md
- Hash: 4aff70efe097

| parameter | value |
|---|---|
| halt_signal | "halt" |
| nested | [] |
| request_cancel | "mechanics" |
| reentry | "nothing" |

## States

- Initial state: Evaluate

### Evaluate — appeal
- Party: editor
- Idle term: 350
- Request:

| request_field | expression |
|---|---|
| prompt | label |

| Event | Condition | Actions | To |
|---|---|---|---|
| response(draft) |  | journal("worked", text: draft)<br>note = draft | Filed |
| failure(problem in [FailCode.Timeout]) |  | issue = "late"<br>journal("work_lost", reason: text(problem)) | Halted |
| failure(problem) |  | issue = "missing"<br>journal("work_lost", reason: text(problem)) | Halted |

### Filed — end

### Halted — end
- Except: issue in [""]

### Errored — end
- On entry:
  - journal(transition_note);
  - journal(all_data)

## Output

- Result: Finding

| end | when | response |
|---|---|---|
| Filed | true | Response(Finding { ready: require(note) == "clear", points: count + 3, detail: require(note) }) |
| Errored | true | Refusal(FailCode.NoResult, "invalid note") |
| Halted | issue == "late" | Refusal(FailCode.Timeout, issue) |
| Halted | issue == "missing" | Refusal(FailCode.NoResult, issue) |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Halted | Refusal(FailCode.StoppedByHuman, "editor stopped") |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Cancelled | Refusal(FailCode.Cancelled, "job withdrawn") |
