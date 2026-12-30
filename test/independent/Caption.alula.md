# Machine: Caption

- machine: Caption
- revision: 1
- alula_version: 0.38
- language: en

## Types

```
CallOutput { answer str, score int>=0 }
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
| caption | ?str | none | — |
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

- Initial state: Describe

### Describe — appeal
- Party: editor
- Idle term: 240
- Request:

| request_field | expression |
|---|---|
| prompt | label |

| Event | Condition | Actions | To |
|---|---|---|---|
| response(draft) |  | journal("worked", text: draft)<br>caption = draft | Printed |
| failure(problem in [FailCode.Timeout]) |  | issue = "late"<br>journal("work_lost", reason: text(problem)) | Halted |
| failure(problem) |  | issue = "missing"<br>journal("work_lost", reason: text(problem)) | Halted |

### Printed — end

### Halted — end
- Except: issue in [""]

### Errored — end
- On entry:
  - journal(transition_note);
  - journal(all_data)

## Output

- Result: CallOutput

| end | when | response |
|---|---|---|
| Printed | true | Response(CallOutput { answer: require(caption), score: count + 2 }) |
| Errored | true | Refusal(FailCode.NoResult, "invalid caption") |
| Halted | issue == "late" | Refusal(FailCode.Timeout, issue) |
| Halted | issue == "missing" | Refusal(FailCode.NoResult, issue) |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Halted | Refusal(FailCode.StoppedByHuman, "editor stopped") |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Cancelled | Refusal(FailCode.Cancelled, "job withdrawn") |
