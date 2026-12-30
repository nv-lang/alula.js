# Parity tests

`node --test` runs `test/parity.test.mjs` against `src/index.mjs` (`load`, `start`) on the tree of
`fixtures/kanban/task.json`. The expected values are data under `test/data/`; the test file holds no
decision of its own and no fallback import. The reference is Nova-Alula 0.34.1.

## Data

| File | What it holds |
|---|---|
| `kanban-matrix.json` | the 12 pairs (3 phases × 4 events) and the decision of each one: `Todo Start`, `InProgress Complete`, `InProgress Return`, `Done Reopen` are allowed, the other 8 are `Deny` |
| `codec-cases.json` | 25 values of one input field: 2 accepted (the plain value, the value with `fields: {}`), 23 rejected (another variant type, an unknown case, a key more, `fields` with a key, `null` or an array, the typed-contract form `{"case","fields"}`, a bare string, a number, `null`, an array, a deleted field). Every case also runs as its twin on the second field |
| `mutations.json` | 75 changes of the tree, one per line, by a path in the fixture: 16 accepted (the decisions of all 12 pairs, 2 of them equivalent to the fixture) and 59 rejected (`why: nova` — `alula 0.34.1 check` refuses the tree too; `why: profile` — Nova accepts the tree, the profile does not) |
| `nova-reference.json` | what Nova answered: the tool and its build, the SHA-256 of the fixture tree, the 12 answers, the answers for the 16 accepted mutants, the ids of the 30 trees `alula check` refuses, the ids of the 23 values `alula run` refuses |

## What the tests check

1. `start(phase, event)` builds the input of exactly two fields, a new object on every call.
2. `load` reads the tree once: a later edit of the tree object does not reach the decision function;
   neither `load` nor a call changes the tree or the input.
3. The matrix is the full product of the phases and the events taken from the tree itself.
4. The 12 pairs: the answer is exactly `{"$variant":"Decision","name":…}`, also in another order,
   repeated, and on a frozen input.
5. An input that is not the record of the two fields is rejected (not an object, a field missing or
   `undefined`, a key more, a `Map`).
6. The codec: a value outside the type of its field throws, `fields: {}` is accepted, on both fields.
7. The rejected mutants throw at `load`; a rejected tree leaves the loaded decision function intact.
   Every mutant really changes the fixture (the path is checked to exist).
8. The accepted mutants decide as the tree says: the first matching row wins (spec 4.1), the `else`
   row catches the rest, the answer of an end is the row of `## Выход` for that end. A mutant is
   marked `equivalent` exactly when its 12 decisions equal those of the fixture.
9. The data agree with Nova: the fixture is the tree Nova compiled (SHA-256), the 12 answers, the
   answers for the accepted mutants, the verdict of `alula check` against `why`, the verdict of
   `alula run` against `accept`.
10. A decision touches no `fetch`, timer, `queueMicrotask`, `Function`, `WebSocket`,
    `XMLHttpRequest`: each one is replaced by a failing function for the load and the call.

A rejection is asserted as `Error`. The prototype `fixtures/kanban/machine.mjs` throws `TypeError`;
the README does not fix the class, so the tests do not either.

## The reference

Nova-Alula `v0.34.1` (`e381abb27fc96932aacb33257841f09364d47f2c`), the program `alula` built from
that tag with Nova Oracle `oracle-v0.1.15` (`2f7a5f279756398d2e557f8d05f75e74e64f3f09`) on Linux,
`clang`. The sources were exported into a scratch directory; nothing was changed in the checkouts.

- `alula compile task.alula.md` gives a tree byte-equal to `fixtures/kanban/task.json`
  (SHA-256 `fed5079c…a211b`); `alula check fixtures/kanban/task.json` is `ok`.
- 12 test files of one `start` step each: all 12 answers equal `kanban-matrix.json`, in the same
  `{"$variant":"Decision","name":…}` form.
- Compiling `текущая_фаза != Фаза.План \|\| команда == Событие.Начать` in the first
  table row produces binary `or` with `!=` and `==` children. Each comparison has a
  field name on the left and a variant of its declared enum on the right. Both branches
  contribute to `reads`. The two operator mutations were checked separately with
  `alula 0.34.1 check` and `run` on all 12 pairs using a local 0.34.1 binary.
- The 16 accepted mutants: `alula run` agrees on all 12 pairs of each one. One expectation written by
  hand was wrong (`cond-event-row-2`), Nova corrected it.
- The 59 rejected mutants: `alula check` refuses 30, with the messages of the table checks (a
  condition or `else`, not both; the state is declared twice; the end has no row; the number of the
  row is used twice; the type is not declared; `alula_version` 0.35; …). The other 29 are trees Nova
  accepts and the profile does not (`why: profile`): actions on a row, a literal for a
  condition, a comparison with a variant of another type or an unknown case, a transition to the
  fork itself, `else` without `true`, `restart`, `entry`, `reads` naming no field, rows or `reads` on
  an end, a `refusal` answer, `alula_version` 0.33, the sections `primitives`, `signals`,
  `definitions`, `invariants`, an answer of another type, a datum taken from another field or from an
  expression, the swapped types of the fields, enum values, a record, a party, `n` of an end row.
- The codec: `alula run` refuses the same 23 values (`refusal:NoResult`) and answers the 2 accepted
  ones, on both fields.

To capture the reference again: for every pair, write a test of one step
`{do: "feed", event: {kind: "start", input}, expect: {outcome: "PENDING"}}` and read `got answer:…`
from the report of `alula run <tree> <test>`; run `alula check <tree>` for the rejected mutants.

## Mutation run of the suite

36 changes of the prototype (`fixtures/kanban/machine.mjs`) were put in place of `src/index.mjs`
one by one; the suite has to fail on each. 31 are killed, among them: the last match instead of the
first, `or` for `and`, `!=` for `==`, an unchecked input (`$variant`, case, extra keys, `fields`),
an unchecked `else`, `n` of a row, the kind of an event, `alula_version`, parties, `reads`, the
target of a row, the answer with another key or a key more, `start` with swapped fields or a shared
object, an unchecked `when`, the type of an answer, `reads` on an end, a loose `true`, a loose shape
of a row or an end, the crossed initial values. The 5 survivors are `cond-name-unchecked`,
`end-row-unique-unchecked`, `end-dup-allowed`, `end-count-unchecked` and `initial-not-checked`: read
in the prototype, each removes a check that another one makes redundant on this tree (the count of
the ends against the answers and the presence of each target, the keys of the initial state, the
type lookup of a name that is no field), so they are taken as equivalent; that was not proven for
each one by a separate case.

## Limits and open points

- The integrated suite runs on the packaged interpreter. The mutation data above
  were first collected with the prototype.
- Additional cases in `test/compat.test.mjs` cover the omitted version (0.34)
  and unreachable Finish and Reject ends. Nova-Alula 0.34.1 accepts the
  first tree and rejects the latter two. In the single-fork profile each end
  needs an incoming edge. No attempt is made to prove guard satisfiability.
- `alula check` does not compare the types of a condition and of an answer: `row-cond-variant-type`,
  `row-cond-variant-unknown`, `row-cond-cross-field`, `end-answer-type`, `end-answer-unknown` and
  `field-order` pass there and are rejected by the profile alone.
- `root-party` is marked `profile`: Nova refused that mutant only for the missing counter of the
  party, not for the party itself.
- The checks 1 (a new object on every call), 2 (the tree is read at `load`), 5 and 10 are read from
  the README and the prototype, not from a written contract.
- Node 24. The reference is stored offline; the tests compare the data with it, they do not run Nova.

## Alula 0.36

With `ALULA_CLI_036` set, `node --test test/kanban036/kanban.test.mjs`
compiles direct, mirrored and mixed inputs and checks the same twelve
Kanban transitions for each representation. See the Admission and native
session suites for decisions, signals and restart coverage.

## Alula 0.37

With `ALULA_CLI_037` set, `node --test test/kanban037/kanban.test.mjs`,
`test/session037.test.mjs` and the Admission suite repeat the same checks
against the v0.37.0 compiler. Its trees equal the 0.36 trees except for
`alula_version`. The version is kept as compiled: a 0.37 tree is refused by
a contract or a checkpoint of 0.36 and the other way round
(`test/version-matrix.test.mjs`).

## Alula 0.38

Use the CLI from tag `v0.38.0` (commit `0261e48`) for `ALULA_CLI_038`.
The SDK accepts the checked enum and local signal subsets. The CLI
also runs SplitAdmission, which uses boolean state outside these profiles.
All three JS loaders reject that tree. See the Admission cases in `test/admission/README.md`
in the source repository.

The version matrix checks the original artifacts in both directions.
For example, Move compiled with 0.37 cannot resume a 0.38 checkpoint,
even when both machines have the same revision and state names.
A newer CLI still emitting 0.38 can be tested separately with the same
suite. A new format needs its own fixtures and explicit loader support.

### Admission start observations

The separate `alula/admission` entry covers the five Choose scenarios
in 0.38. The CLI also checks generated missing and mistyped fields before
fork selection. Reordering the refusal parameters or changing the reason
must break native replay. See `test/admission-result.test.mjs`.
