# Machine: QuadSquare

- machine: QuadSquare
- revision: 1
- alula_version: 0.38
- language: en

Collect bool values from Decide in completion order. Failed reviews
count toward completion and do not contribute a value.

## Types

```
Reviewer { name str, attempt int>=0 }
SquareReport { missed int, shares []int }
```

## Constants

| name | type | value |
|---|---|---|
| SEATS | int>=1 | 2 |

## Input

| name | type | note |
|---|---|---|
| panel | []str | distinct reviewer names |

## Data

| name | type | initial | non_decreasing |
|---|---|---|---|
| panel | []str | input.panel | — |
| to_send | []str | [] | — |
| reviewers | map[str, Reviewer] | input.panel.dict(\|key\| key, \|member\| Reviewer { name: member, attempt: 0 }) | — |
| votes | []bool | [] | — |
| absent | []str | [] | — |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| reviewer | — | machine Decide | — | — | "panel:" + party | — | reviewers[*].attempt |
| enhanced | enhanced | enhanced(result GateOutcome) | — | — | — | continue { human_word str, author str, source str }, halt | enhanced_attempt |

- Request limit: SEATS

## Includes

### Pause
- File: libs/pause.en.alula.md
- Hash: 4aff70efe097

| parameter | value |
|---|---|
| halt_signal | "halt" |
| nested | ["Decide"] |
| request_cancel | "without_return_to_send" |
| reentry | "requests_from_to_send" |

## States

- Initial state: Seat

### Seat — operation

| Actions | To |
|---|---|
| to_send = panel | Quorum |

### Quorum — fork

| Condition | Actions | To |
|---|---|---|
| length(panel) == 0 |  | Report |
| else |  | Poll |

### Poll — appeal
- Party: reviewer
- Set: panel
- Request:

| request_field | expression |
|---|---|
| label | party |
| count | 2 |

| Event | Condition | Actions | To |
|---|---|---|---|
| response(vote) |  | journal("job_answered", party: party, answer: text(vote))<br>votes.push(vote) | Tally |
| failure(problem) |  | absent.push(party)<br>journal("job_lost", party: party, code: text(problem)) | Tally |

### Tally — fork

| Condition | Actions | To |
|---|---|---|
| length(votes) + length(absent) >= length(panel) |  | Report |
| else |  | Poll |

### Report — end

### Halted — end

### Errored — end
- On entry:
  - journal(transition_note);
  - journal(all_data)

## Output

- Result: SquareReport

| end | when | response |
|---|---|---|
| Report | true | Response(SquareReport { missed: length(absent), shares: [-4, length(votes) - 2, 4].filter{\|n\| n >= -4 && n <= 4 }.map{\|v\| 73 / (((v + (length(votes) % 5)) * (v + (length(votes) % 5)) + 4) - (v * v + 2 * v * (length(votes) % 5) + (length(votes) % 5) * (length(votes) % 5))) } }) |
| Errored | true | Refusal(FailCode.NoResult, "invalid panel") |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Halted | Refusal(FailCode.StoppedByHuman, "stopped") |
| Halted | has(Pause.reason) && require(Pause.reason) == PauseReason.Cancelled | Refusal(FailCode.Cancelled, "cancelled") |
