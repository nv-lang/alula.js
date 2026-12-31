# Machine: Balance

- machine: Balance
- revision: 1
- alula_version: 0.38
- language: en

## Data

| name | type | initial | non_decreasing |
|---|---|---|---|
| total | int | 0 | — |
| divisor | int | 1 | — |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| ui | ui | free_input | — | — | — | add { amount int, scale int }, finish | — |

## States

- Initial state: Draft

### Draft — appeal
- Party: ui

| Event | Condition | Actions | To |
|---|---|---|---|
| signal(add { amount: delta, scale: factor }) | | total = total - delta * 2<br>divisor = factor | same |
| signal(finish) | | | Check |

### Check — fork

| Condition | Actions | To |
|---|---|---|
| divisor != 0 && total / divisor >= 2 | | Empty |
| total <= 0 | | Debit |
| else | | Credit |

### Debit — end

### Credit — end

### Empty — end

## Output

- Result: int

| end | when | response |
|---|---|---|
| Debit | true | Response(-total) |
| Credit | true | Response(total + 1) |
| Empty | true | Response(total - divisor) |
