# Machine: Move

- machine: Move
- revision: 1
- alula_version: 0.34
- language: en

## Data

| name | type | initial |
|---|---|---|
| pending | str | "" |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| ui | ui | free_input | — | — | — | drop { card str } | — |
| reviewer | reviewer | human(result GateOutcome) | — | — | — | confirm, cancel | reviewer_attempt |

## States

- Initial state: Ready

### Ready — appeal
- Party: ui

| Event | Condition | Actions | To |
|---|---|---|---|
| signal(drop { card: picked }) |  | pending = picked | Waiting |

### Waiting — appeal
- Party: reviewer

| Event | Condition | Actions | To |
|---|---|---|---|
| signal(confirm) |  |  | Applied |
| signal(cancel) |  | pending = "" | Ready |

### Applied — end

## Output

- Result: str

| end | when | response |
|---|---|---|
| Applied | true | Response(pending) |
