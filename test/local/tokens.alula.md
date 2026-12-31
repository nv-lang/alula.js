# Machine: Tokens

- machine: Tokens
- revision: 1
- alula_version: 0.38
- language: en

## Data

| name | type | initial | non_decreasing |
|---|---|---|---|
| items | []str | [] | — |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| ui | ui | free_input | — | — | — | add { values []str }, finish | — |

## States

- Initial state: Draft

### Draft — appeal
- Party: ui

| Event | Condition | Actions | To |
|---|---|---|---|
| signal(add { values: incoming }) | | items = items + incoming | same |
| signal(finish) | | | Check |

### Check — fork

| Condition | Actions | To |
|---|---|---|
| items.count{\|_\| true } == 0 | | Empty |
| items.any{\|v\| v == "" } | | Debit |
| else | | Credit |

### Debit — end

### Credit — end

### Empty — end

## Output

- Result: []int

| end | when | response |
|---|---|---|
| Debit | true | Response([items.count{\|v\| v == "" }]) |
| Credit | true | Response(items.map{\|v\| v == "a" }.map{\|v\| !v }.filter{\|v\| v }.map{\|_\| 1 }) |
| Empty | true | Response([0]) |
