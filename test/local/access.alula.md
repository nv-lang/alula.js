# Machine: Access

- machine: Access
- revision: 1
- alula_version: 0.38
- language: en

## Types

```alula
Role enum Guest | Member
Result enum Approve | Review | Deny
```

## Data

| name | type | initial | non_decreasing |
|---|---|---|---|
| verified | bool | false | — |
| role | Role | Role.Guest | — |
| reason | str | "" | — |

## Parties

| name | id | kind | setting | parse | profile | signals | counter |
|---|---|---|---|---|---|---|---|
| ui | ui | free_input | — | — | — | set { valid bool, mode Role, note str }, submit | — |

## States

- Initial state: Draft

### Draft — appeal
- Party: ui

| Event | Condition | Actions | To |
|---|---|---|---|
| signal(set { valid: ok, mode: selected, note: message }) | | verified = ok<br>role = selected<br>reason = message | same |
| signal(submit) | | | Check |

### Check — fork

| Condition | Actions | To |
|---|---|---|
| verified && role == Role.Member | | Accepted |
| !verified \|\| reason != "" | | Verify |
| else | | Refused |

### Verify — fork

| Condition | Actions | To |
|---|---|---|
| reason == "" | | Refused |
| else | | Pending |

### Accepted — end

### Pending — end

### Refused — end

## Output

- Result: Result

| end | when | response |
|---|---|---|
| Accepted | true | Response(Result.Approve) |
| Pending | true | Response(Result.Review) |
| Refused | true | Response(Result.Deny) |
