# Machine: Negative

- machine: Negative
- revision: 1
- alula_version: 0.38
- language: en

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| ui | ui | free_input | — | — | — | finish | — |

## States

- Initial state: Ready

### Ready — appeal
- Party: ui

| Event | Condition | Actions | To |
|---|---|---|---|
| signal(finish) | | | Done |

### Done — end

## Output

- Result: bool

| end | when | response |
|---|---|---|
| Done | true | Response(false) |
