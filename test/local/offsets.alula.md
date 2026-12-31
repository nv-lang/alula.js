# Machine: Offsets

- machine: Offsets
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
| items.count{\|_\| true } == 0 | | Empty |
| items.any{\|v\| v < 0 } | | Debit |
| else | | Credit |

### Debit — end

### Credit — end

### Empty — end

## Output

- Result: []int

| end | when | response |
|---|---|---|
| Debit | true | Response((-items.count{\|_\| true }..items.count{\|_\| true }).filter{\|v\| v != 0 }.map{\|v\| v * v }) |
| Credit | true | Response((-items.count{\|_\| true }..items.count{\|_\| true }).filter{\|v\| v != 0 }.map{\|v\| v * v }) |
| Empty | true | Response((-items.count{\|_\| true }..items.count{\|_\| true }).filter{\|v\| v != 0 }.map{\|v\| v * v }) |
