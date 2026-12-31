# Machine: Scores

- machine: Scores
- revision: 1
- alula_version: 0.38
- language: en

## Data

| name | type | initial | non_decreasing |
|---|---|---|---|
| items | []int | [] | — |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| ui | ui | free_input | — | — | — | add { values []int }, finish | — |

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
| items == [] | | Empty |
| length(items) >= 3 | | Debit |
| else | | Credit |

### Debit — end

### Credit — end

### Empty — end

## Output

- Result: []int

| end | when | response |
|---|---|---|
| Debit | true | Response([min(length(items), 5), max(1, length(items) - 2)]) |
| Credit | true | Response(items) |
| Empty | true | Response(items) |
