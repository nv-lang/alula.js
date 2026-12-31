# Machine: Switches

- machine: Switches
- revision: 1
- alula_version: 0.38
- language: en

## Data

| name | type | initial | non_decreasing |
|---|---|---|---|
| items | []bool | [] | — |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| ui | ui | free_input | — | — | — | add { values []bool }, finish | — |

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
| items != [false, true] | | Debit |
| else | | Credit |

### Debit — end

### Credit — end

### Empty — end

## Output

- Result: []bool

| end | when | response |
|---|---|---|
| Debit | true | Response([true, false]) |
| Credit | true | Response(items) |
| Empty | true | Response(items) |
