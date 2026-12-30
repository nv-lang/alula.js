# Machine: Rating

- machine: Rating
- revision: 1
- alula_version: 0.38
- language: en

## Input

| name | type | note |
|---|---|---|
| sample | str | review subject |

## Data

| name | type | initial | non_decreasing |
|---|---|---|---|
| sample | str | input.sample | — |
| reply | ?CallOutput | none | — |
| fault | str | "" | — |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| writer | writer | machine Caption | — | — | "review" | — | assignments |
| enhanced | enhanced | enhanced(result GateOutcome) | — | — | — | continue { human_word str, author str, source str }, halt | enhanced_attempt |

- Request limit: 1

## Includes

### Pause
- File: libs/pause.en.alula.md
- Hash: 4aff70efe097

| parameter | value |
|---|---|
| halt_signal | "halt" |
| nested | ["Caption"] |
| request_cancel | "mechanics" |
| reentry | "nothing" |

## States

- Initial state: Rate

### Rate — appeal
- Party: writer
- Request:

| request_field | expression |
|---|---|
| label | sample |
| count | 3 |

| Event | Condition | Actions | To |
|---|---|---|---|
| response(item) |  | reply = item<br>journal("worked", text: item.answer) | Recorded |
| failure(cause) |  | fault = text(cause)<br>journal("work_lost", reason: text(cause)) | Declined |

### Recorded — end

### Declined — end

### Halted — end

### Errored — end
- On entry:
  - journal(transition_note);
  - journal(all_data)

## Output

- Result: int

| end | when | response |
|---|---|---|
| Recorded | true | Response(require(reply).score) |
| Declined | true | Refusal(FailCode.ModelRefused, fault) |
| Errored | true | Refusal(FailCode.NoResult, "invalid review") |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Halted | Refusal(FailCode.StoppedByHuman, "review stopped") |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Cancelled | Refusal(FailCode.Cancelled, "review cancelled") |
