# Machine: Note

- machine: Note
- revision: 1
- alula_version: 0.34
- language: en

## Data

| name | type | initial |
|---|---|---|
| note | str | "" |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| ui | ui | free_input | — | — | — | edit { text str }, send | — |
| reviewer | reviewer | human(result GateOutcome) | — | — | — | confirm, cancel | reviewer_attempt |

## States

- Initial state: Draft

### Draft — appeal
- Party: ui

| Event | Condition | Actions | To |
|---|---|---|---|
| signal(edit { text: typed }) |  | note = typed | Draft |
| signal(send) |  |  | Review |

### Review — appeal
- Party: reviewer

| Event | Condition | Actions | To |
|---|---|---|---|
| signal(confirm) |  |  | Done |
| signal(cancel) |  | note = "" | Draft |

### Done — end

## Output

- Result: str

| end | when | response |
|---|---|---|
| Done | true | Response(note) |
