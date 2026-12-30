# Machine: Certificate

- machine: Certificate
- revision: 1
- alula_version: 0.38
- language: en

## Input

| name | type | note |
|---|---|---|
| prompt | str | inspection subject |

## Data

| name | type | initial | non_decreasing |
|---|---|---|---|
| prompt | str | input.prompt | — |
| reply | ?Finding | none | — |
| fault | str | "" | — |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| writer | writer | machine Inspect | — | — | "inspection" | — | assignments |
| enhanced | enhanced | enhanced(result GateOutcome) | — | — | — | continue { human_word str, author str, source str }, halt | enhanced_attempt |

- Request limit: 1

## Includes

### Pause
- File: libs/pause.en.alula.md
- Hash: 4aff70efe097

| parameter | value |
|---|---|
| halt_signal | "halt" |
| nested | ["Inspect"] |
| request_cancel | "mechanics" |
| reentry | "nothing" |

## States

- Initial state: Check

### Check — appeal
- Party: writer
- Request:

| request_field | expression |
|---|---|
| label | prompt |
| count | 0 |

| Event | Condition | Actions | To |
|---|---|---|---|
| response(item) |  | reply = item<br>journal("worked", text: item.detail) | Recorded |
| failure(cause) |  | fault = text(cause)<br>journal("work_lost", reason: text(cause)) | Declined |

### Recorded — end

### Declined — end

### Halted — end

### Errored — end
- On entry:
  - journal(transition_note);
  - journal(all_data)

## Output

- Result: Finding

| end | when | response |
|---|---|---|
| Recorded | true | Response(require(reply)) |
| Declined | true | Refusal(FailCode.NoResult, fault) |
| Errored | true | Refusal(FailCode.NoResult, "invalid inspection") |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Halted | Refusal(FailCode.StoppedByHuman, "inspection stopped") |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Cancelled | Refusal(FailCode.Cancelled, "inspection cancelled") |
