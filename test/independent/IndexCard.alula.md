# Machine: IndexCard

- machine: IndexCard
- revision: 1
- alula_version: 0.38
- language: en

## Input

| name | type | note |
|---|---|---|
| accession | str | archive identifier |

## Data

| name | type | initial | non_decreasing |
|---|---|---|---|
| accession | str | input.accession | — |
| proof | ?CallOutput | none | — |
| fault | str | "" | — |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| writer | writer | machine Caption | — | — | "catalog" | — | assignments |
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

- Initial state: Commission

### Commission — appeal
- Party: writer
- Request:

| request_field | expression |
|---|---|
| label | accession |
| count | 6 |

| Event | Condition | Actions | To |
|---|---|---|---|
| response(card) |  | journal("worked", text: card.answer)<br>proof = card | Published |
| failure(problem) |  | journal("work_lost", reason: text(problem))<br>fault = text(problem) | Unavailable |

### Published — end

### Unavailable — end

### Halted — end

### Errored — end
- On entry:
  - journal(transition_note);
  - journal(all_data)

## Output

- Result: str

| end | when | response |
|---|---|---|
| Published | true | Response(concat(require(proof).answer, text(require(proof).score))) |
| Unavailable | true | Refusal(FailCode.NoResult, fault) |
| Errored | true | Refusal(FailCode.NoResult, "index fault") |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Halted | Refusal(FailCode.StoppedByHuman, "stopped") |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Cancelled | Refusal(FailCode.Cancelled, "withdrawn") |
