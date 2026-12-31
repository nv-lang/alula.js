# Canonical coverage matrix: Alula.js against the 0.38 specification

This page maps the Russian normative documents of release 0.38 to what the
original three profiles accept, restrict and refuse. The local and operation profiles
are listed separately below. A section is listed as covered when a loader accepts
the construct and a test exercises it. Nothing here is a completeness claim
for the language.

Reference documents (tag `v0.38.0`, commit `0261e48`):

| Short name | File |
|---|---|
| SPEC | `spec/alula-spec.md`, sections 1–6 |
| SPEC-7-12 | `spec/alula-spec-7-12.md`, sections 7–12 |
| EVENTS | `spec/alula-event-protocol.md` |
| CODEC | `spec/alula-value-codec.md` |

## Automatic operation profile O

`alula/operation` is an independent loader for explicit 0.38 machines with
no parties. Evidence comes from `test/operation.test.mjs`, the installed
`scripts/verify-operations.mjs` and the reference corpus in `verify-canon`.

| Reference | Supported subset | Limits |
|---|---|---|
| SPEC §§1–2 | Required scalar input, invariants, strings and literal sets, booleans, fieldless enums, signed integers with optional lower bound | Empty initial lists and string-key dictionaries of simple scalars only, no records or general codec |
| §3 | Typed comparisons, short-circuit logic, checked integer arithmetic and event.at | No general paths or decimal arithmetic |
| §§4–5 | Immediate operations, ordered forks with else or exhaustive enum cases, entry bindings, sequential assignment, push, dictionary write, journal, machine_error | Exact read sets, no external calls or waiting states, chain limit 1000 |
| §4.7 | Unconditional scalar answer, NoResult with optional transition note and machine data | Only journal and outcome exposed, no refusal text API |
| SPEC-7-12 §§8,12 | Literal constants and parameter defaults, pure scalar functions, text on strings and integers, concat and collection length | No nested user function definitions or calls between functions. Each concat result limited to 1048576 UTF-16 units by SDK |
| EVENTS, CODEC | Start and ignored pre-start signal, detached step values | No wire protocol, durable storage or general host |

The installed comparison adds 101 independent Calc inputs, three modified
machines for division by zero, overflow and chain rollback, and a wrong
answer rejected on both sides. These are separate from the reference counts.

## Local profile L, added separately in 0.38 coverage work

`alula/local` exports `loadLocal`. All K, D and S rows below describe only
the original entry points. L has the following independent acceptance rules.

| Reference | L behaviour | Boundary |
|---|---|---|
| SPEC §§1, 6 | Explicit 0.38 machine, named states and parties | No absent version, source parsing, input or general metadata |
| §2 | Safe integer, boolean, string and fieldless enum data, flat lists of int, bool or str, named signal fields | No floats, records as data, nested lists or optional values |
| §3 | Literals, enum constructors, names, integer arithmetic and ordering, min, max, length, list concatenation, typed equality and inequality, `not`, `and`, `or` | Pure expressions only |
| §§4.1–4.4 | Initial appeal, one row per globally unique signal per state, same-state actions and named bindings | Only free input and human signal declarations. Human counter names are checked, with no gate or counter execution |
| §4.5 | Operation states rejected | No tools or host calls |
| §4.6 | Acyclic immediate forks in row order, first matching condition and final else | No automatic cycles or automatic initial state |
| §4.7 | One unconditional typed answer per end | No refusal or conditional output |
| §5 | Sequential whole-variable assignment | No paths, pushes, journaling or other effects |
| §§7–12, EVENTS, CODEC | No additional implementation | Local signals and checkpoints are SDK interfaces, not the native protocol |

Evidence is in `test/local.test.mjs`, `scripts/verify-local.mjs` and the three
browser reports. On the 0.38 reference corpus the native CLI runs 113 tests.
JS compares five Admission observations and one SplitAdmission state trace.
The opt-in `alula/admission` entry handles missing capacity with a native
refusal and ordered journal parameters. Both legacy loaders still throw.
See `test/admission-result.test.mjs` for generated input errors. O compares eight Calc and Router traces including all expected fields.
The chat profile checks 39 ChatSession traces against the pinned suite, including a parallel run restored through JSON between every step. The Echo profile checks four histories (13 steps) including ignored input after close and an empty journal after restore. Its restricted row interpreter is in `src/echo.mjs`. The renamed DoubleEcho program adds two and is checked separately from the reference counts. Variants compares five agent response histories (12 steps) including retry, malformed input, failure and explicit timeout. Dispatch is an independent changed program outside those counts. Retry compares four histories (13 steps). Generated fork limits 2, 3 and 5 are additional checks. Keeper compares three histories (7 steps). The separate gatekeeper profile in `src/keeper.mjs` covers two bare signals and a threshold fork. Turnstile tests renamed signals and a different increment after restore. Verdict compares three typed responses (6 steps). The Rating program and malformed, stale, duplicate, failure and timeout controls run separately. Lenses compares three histories (8 steps). Panel, all six arrival orders, repeated names and a renamed queue control are separate. See native `src/machine_run/chain.nv` enter_appeal for the literal `to_send` rule. Gate compares five histories (16 steps). Break changes the agent, signals, states, increment, journal and refusal. The explicit test restart advances the input number. Plain JSON recovery does not. Pausable compares three histories (9 steps). Intermission, cancellation routing and restart checks run separately. The separate nested pair checks all 18 caller histories (78 steps) with parent and child observations, JSON replay and native folder tests. A changed pair and deadline boundaries are additional checks. Individual caller and callee trees remain unsupported by the single-tree loaders. Fan adds nine histories (41 steps) and Batch adds three (15 steps). Group tests also exercise both queues across restart, child deadline and modified limits. All 113 pinned examples now have comparisons of varying scope. The nested loader validates the restricted single and group contracts in src/nested-contract.mjs. Outside the corpus, test/independent.test.mjs recompiles IndexCard and Caption and compares seven histories (31 steps) with native execution after JSON recovery. Rating and Consent add 20 histories (116 steps across the originals and altered trees), including zero, false and mapped refusals outside the example count. Four further pairs (Permit, Release, Receipt and Quantity) exercise a declared record, boolean, string and integer child result across 24 histories (136 steps), including explicit delivery. Ballots, Weights, Minutes and Findings add 24 group histories (140 steps) outside the corpus, with scalar collections, projected fields, duplicate delivery and both queues across restart. Certificate, Dossiers, Survey and Archive add 19 histories (103 steps) for a whole record, lists of records and summaries containing values, failed member names and a success count. Five independent group summaries exercise schema-driven expressions (25 histories, 135 steps). Majority, Coverage and Threshold add 30 histories (174 steps) for integer ordering and boolean logic. Balance, Allocation, ReverseScale and Scoreboard add 40 histories (232 steps) for signed arithmetic and conservative rejection of possible zero divisors and unsafe intermediate values. Turnout, Remainders, Margins and Eligibility exercise conditional values and guarded division or remainder (40 histories, 232 steps). Ratio, Branches, Delegates and NestedBlock exercise lexical let expressions inside group result fields. The SDK checks initializers before binding names, tracks collection reads through aliases and rejects active shadowing. Headroom, Clamped, Share and Deficit exercise two-argument integer min and max in result fields, including negative divisors. Float overloads are outside this profile. Consensus, Tally, BallotLog and Weighted cover scalar list callbacks and a filter-to-map pipeline. The SDK checks callback bodies even for empty inputs. Widths, Pruned, Rollup and RowTotals exercise row callbacks, including nested predicates and a per-row fold. The inner operation must consume the current row directly. Only a direct row map or filter can produce a list inside the outer map. Points, Switches, Penalty and Bonus check ordered fold with boolean or additive integer accumulators, including filtered inputs. The item parameter _ creates no binding. Other accumulator types and general recurrences remain outside the profile. Earliest, Unclaimed, Marked and Locator check first_where, has and guarded require on scalar lists. FirstChoice, MissingName, Codes and Defaults check optional scalar fields in group summary records. Available, Sparse, BlankLabels and Segments distinguish optional lists from lists of optional elements in group summaries. TriState, Envelope, Depth and History cover two optional layers on scalar fields and list elements (AL-154 and AL-156). The SDK rejects a third constructor on a double optional. The 0.38 CLI preserves that extra tag when given mutated JSON directly. The Depth mismatch test checks both outcomes. Unguarded extraction is rejected. DefaultVote, FirstCode, Contact and Outer exercise lazy scalar defaults, right-associated chains and one-layer extraction from nested options. The SDK requires a typed left operand and checks the fallback even when skipped at runtime. BallotTest, NameTest, CodeTest and NestedTest exercise AL-154 equality, including reversed absence checks. The SDK requires a typed operand and rejects mixed optional depths, implicit lifting and optional ordering. OrderCheck, Repeats, NoVotes and CountsPair cover list literals and order-sensitive equality. Empty literals take their type from an output field or a comparison peer (AL-105). Partitions, Ragged, LabelsGrid and RowOrder check two-level scalar lists, empty rows in typed output literals and order-sensitive equality. Third-level lists and ordinal comparisons of lists are rejected. ChosenRow, FirstWide, RowDefault and RowGuard exercise first_where over rows, including a present empty row, no match, a typed fallback and guarded extraction. CellTotal, DebitRows, RowConsensus and UnclaimedRows cover integer and boolean row folds, inner predicates and filtered empty input. SDK tests check both safe integer boundaries for literal row counts. ExactRow, MissingRow, TwinRows and PresentRow check ordered equality of optional rows, comparison with none on either side and extraction only along a proven present branch. EmptyDefault, EmptyBranch, EmptyOption and EmptyGrid exercise typed empty fallbacks, conditional lists, optional empty payloads and grids with empty rows. VoteSlots, ScoreSlots, NameSlots and LayerSlots cover literal optional items, mixed implicit and explicit tags, empty branches and two levels of absence. FillVotes, KeepNames, CountVotes and FindGap check map, filter, guarded count and first_where over lists of optional values. A reversed predicate returns a doubly present false. AnyVote, AllNames, VoteBalance and VoteParity cover predicates and integer and boolean folds over optional elements. The CLI and SDK reject an if directly inside then and allow else-if chains. ReadVote, ReadName, ReadScore and ReadGap check separate presence proofs on two optional layers, including a changed predicate that switches only the missing score fallback. MapHeads, MapNames, MapScores and MapGap pass typed optional map results to map, filter, count and first_where. A changed fallback leaves present false values intact. VoteOrder, NameVacancy, ScoreChange and GapOrder check ordered optional lists. In NameVacancy the compiler rejects a bare empty comparison operand (AL-85) even though the direct JSON tree runs. The SDK keeps the stricter boundary. JoinVotes, JoinNames, JoinScores and JoinEmpty exercise ordered scalar list addition, empty suffixes, filtering and folding. The SDK rejects concatenation inside callbacks and doubling a local list. JoinRows, JoinWidths, JoinSlots and JoinLookup preserve nested rows and optional tags across concatenation. Empty suffixes and flattened checkpoints are tested separately. SumVotes, DebitVotes, SumJoined and SumCounts exercise integer bounds through map, filter, concatenation and fold. The SDK rejects potentially unsafe prefixes even when the final sum could be safe. BranchSum, WidthRatio, CountProduct and BranchRatio check conditional list sizes, safe division by length and count products. A filter resets the minimum length to zero. FoundShare, CheckedShare, SelectedRow and CheckedRow exercise first_where bounds through guards and fallback. PositiveHit, NegativeHit, FilteredRatios and NonemptyRows check comparisons of the bound integer or its row length with integer literals, including reversed comparisons, conjunction and negated disjunction. Facts do not transfer to unrelated bindings. ChoiceHit, ChoiceDebt, ChoiceFilter and ChoiceRows check alternatives and negated conjunctions. Each alternative starts with the same input bounds. The checker joins possible matches into one enclosing interval. A wholly impossible predicate gets no extra proof, and gaps between disjoint ranges remain conservative. Filtered lists can still be empty. FirstCode plus one is now a positive CLI control. Adding the minimum safe integer to its possible −1 fallback must still fail. SumShare, DebitShare, RowShares and BranchShares check final fold intervals separately from prefix overflow. A signed contribution uses the minimum or maximum possible list size according to the direction of the bound. RowRatios, RowSums, RowProducts and RowBranches exercise inner sizes and integer ranges across literals, branches, joins and nested callbacks. These bounds cover two levels of scalar lists. The SDK rejects potentially empty divisors and unsafe integer arithmetic before execution. The separate dashboardMismatch control tracks a divergence. On pinned CLI 0.38.0 a Dashboard integer sum assigned to a bool field compiles and runs. The SDK rejects this mismatch at load. Arbitrary child interfaces and recursive calls remain outside the profile. These counts apply
to the example corpus only. The 71 generated tests independently exercise
63 flag histories and eight combinations of typed Access inputs.

`scripts/canon-038.json` pins the paths and bytes under `spec/` and
`examples/` as one digest, plus individual top-level spec digests.
Review a new upstream commit and its actual emitted trees before changing
these pins or the expected loader acceptance sets.

## How to read the matrix

### The three profiles

| Code | Entry points | Module | What it takes |
|---|---|---|---|
| **K** typed Kanban | `load(tree)`, `start(phase, event)` | `src/machine.mjs` (`named = false`), `src/input.mjs` | One enum fork; input as `{"$variant": T, "name": Case}` values |
| **D** named decision | `loadDecision(tree)` with `explain()` and `describe()` | `src/machine.mjs` (`named = true`) | The same fork; input as bare case names |
| **S** local signals | `loadSession(tree)` with `create()` and `resume()`, `session(tree)`, `resume(tree, point)` | `src/session.mjs` | Appeal states over string signals and string data |

Shared code: `src/shape.mjs` (shape checks, data-only copy, `describeMachine`),
`src/types.mjs` (enums, input, values), `src/condition.mjs` (fork conditions),
`src/contract.mjs` (`assertContract`).

### Status words

| Word | Meaning |
|---|---|
| Covered | Accepted by the loader and exercised by a named test |
| Restricted | Accepted only in a narrower form than the section allows; the restriction is stated |
| Refused | Rejected at load or at call with a `TypeError` (`Unsupported` subclass) |
| Absent | A behaviour the SDK does not have at all |
| Outside the SDK | Belongs to the compiler, the source format or the host; the SDK takes no position |
| SDK-only | Exists in the SDK and has no normative basis in the four documents |

### SDK and host are not the same thing

The original K, D and S profiles below have no transport, timers, storage,
journal, queue, receipts, gates or effects. Separate profiles such as Variants
model logical time, queues and step observations in memory. See the timer and
effect gap matrix below for the limits of these observations. The example hosts under
`scripts/` are release-test fixtures of the repository. They are not SDK
features and are not conformance evidence for EVENTS or CODEC.

## Root of the JSON tree (SPEC §6)

All three loaders check the root with an exact key list.

| Root key | K | D | S | Note |
|---|---|---|---|---|
| `kind` | Covered | Covered | Covered | Must be `"machine"` |
| `alula_version` | Restricted | Restricted | Restricted | K: absent, `0.34`, `0.36`, `0.37`, `0.38`. D: the same plus `0.35`. S: absent, `0.34`, `0.36`, `0.37`, `0.38` |
| `machine`, `revision`, `title` | Covered | Covered | Covered | `revision` is a safe integer, at least 1 (K, D) or above 0 (S); `title` is any string |
| `types` | Restricted | Restricted | Refused | K, D: `{variants: [{name, cases: [{name}]}]}` only |
| `input` | Restricted | Restricted | Refused | `{fields: [{name, type}]}` only |
| `data` | Restricted | Restricted | Restricted | K, D: enum mirrors with `initial.from_input`. S: zero or more `str` items with a string literal `initial` |
| `parties` | Refused (must be `[]`) | Refused (must be `[]`) | Restricted | S: `free_input` and `human` only |
| `initial`, `states`, `ends` | Restricted | Restricted | Restricted | See §4 |
| any other key | Refused | Refused | Refused | Includes `constants`, `params`, `functions`, `primitives`, `includes`, common events, `format`, `version` |

Version deviations from SPEC §6:

- SPEC reads `0.32`–`0.38` and gives a tree without `alula_version` the current
  version. The SDK treats an absent key as the legacy 0.34 shape, reports
  `null` in `describe()` and refuses `0.32`, `0.33`, `0.35` (K, S) and `0.39`.
- A version label is checked, not established. A tree relabelled by hand loads
  if its shape fits.
- Tests: `test/core.test.mjs` (`version`, `0.33`), `test/session038.test.mjs`
  (`0.33`, `0.35`, `0.39`, `0.38.0`, non-string), `test/version-matrix.test.mjs`.

## SPEC — sections 1 to 6

### §1 File of the machine

| Item | Status | Detail | Code / tests |
|---|---|---|---|
| `*.alula.md` source, sections, tables, `//` comments | Outside the SDK | The SDK never reads or compiles sources. Compiled trees come from the pinned CLI | `test/kanban038/kanban.test.mjs` compiles sources with `ALULA_CLI_038` and compares bytes |
| `- revision:` integer | Covered | Checked at load; not compared with any host registry | `src/machine.mjs`, `src/session.mjs`; `test/version-matrix.test.mjs` |
| `## Параметры` overrides | Refused | No `params` key at the root | — |
| `## Вход` fields, `?T` missing field, `Инвариант` | Restricted | K: exactly two fields with distinct enum types. D: one or more enum fields. No optional fields, no invariants. S: no input at all | `src/types.mjs` `readInput`; `test/decision.test.mjs` |
| `input_rejected` and `NoResult` on bad input | SDK-only | K, D throw a `TypeError` before any change. No journal event is produced | `test/parity.test.mjs`, `test/explain.test.mjs` |
| Party kinds `agent`, `enhanced`, `gatekeeper`, `machine`, `service` | Refused | S: `party kind`. K, D: no parties | `src/session.mjs` `readSignals` |
| `свободный_ввод` (`free_input`) | Covered (S) | No counter key allowed; signals with none or one `str` field | `fixtures/move/move.json` |
| `human(итог ИсходВорот)` | Restricted (S) | `counter` key required and must not name a datum. The counter is never created or advanced. Signals are taken by name without a gate identifier | `test/lifecycle.test.mjs` |
| `настройка`, `разбор`, `профиль`, `Предел запросов` | Refused (S) | Exact party keys are `name`, `id`, `kind`, `signals` and, for `human`, `counter` | `src/session.mjs` |
| Signal with several fields, or a non-string field | Refused (S) | `one field`, `field type` | `test/session.test.mjs` |
| Same signal name on two parties | Refused (S) | `duplicate signal`. The spec and EVENTS §5 resolve by `(kind, party, signal)`; the SDK takes a bare name | `test/contract-context.test.mjs` covers only the contract diagnostic |
| Agent response codec (§1 list) | Absent | No party receives replies | — |

### §1a Language of the file and keywords

Outside the SDK. Keywords, transliteration, `## Имена`, distinctness spaces and
the glossary hash are compiler checks. The SDK sees only JSON names as they
are in the tree and checks name consistency inside the tree (duplicate state,
signal, datum, type and case names).

### §1b Canonical view for generators

Outside the SDK. The SDK does not write Alula text. Its own canonical JSON
(`canonical()` in `src/session.mjs`, sorted keys, array order kept) is a
checkpoint binding, not the generator of this section.

### §2 Types and data

| Type or rule | K | D | S | Code / tests |
|---|---|---|---|---|
| Enum without fields and without values | Covered | Covered | Refused | `src/types.mjs` `readTypes`; a `values` key, a field key or a record node is refused |
| Enum with values, enum with fields, record | Refused | Refused | Refused | `test/data/mutations.json` (`why: profile`: enum values, a record) |
| `строка` (`str`) | Absent | Absent | Covered | `src/session.mjs` `readData` |
| `число`, `число>=n`, `вещественное`, `булево`, `ид`, literal set | Refused | Refused | Refused | `data type`, `field type`. SplitAdmission uses boolean data and is refused by all three loaders: `test/admission/admission.test.mjs` |
| `?T`, `[]T`, `словарь`, `полный_словарь`, tuple | Refused | Refused | Refused | — |
| `Состояние`, `Сигнал`, `СобытиеЖурнала`, `ИсходВорот` | Absent | Absent | Absent | — |
| Ordering comparisons, strict equality of 0.29 | Restricted | Restricted | Absent | Only `==` and `!=` on case names: `src/condition.mjs` |
| Data `начальное` as `вход.<поле>` | Covered | Covered | Refused | `initial.from_input` must name the same field |
| Data `не убывает`, path rows `имя[*].поле` | Refused | Refused | Refused | `exact` on data items |
| Data lifetime: data saved with the state | N/A | N/A | Covered | `checkpoint()` stores `state` and `data`; `test/lifecycle.test.mjs`, `test/restart-matrix.test.mjs` |
| `вход` read in rows (0.36+) | Covered | Covered | N/A | `hasDirectInput`; `test/kanban036`–`038` (direct, mirrored, mixed) |
| Engine data, counters, `открытые_запросы`, `запрос_вызова`, `к_отправке` | Absent | Absent | Absent | — |

Numbers inside trees, inputs and checkpoints must be safe integers
(`dataOnlyCopy`). No Alula integer arithmetic exists in any profile.

### §3.1 Expression grammar

| Node | K | D | S | Code / tests |
|---|---|---|---|---|
| `and`, `or` | Covered | Covered | Refused | Depth limit 32 (`condition depth`): `test/core.test.mjs` |
| `==`, `!=` with a `variant` on the right | Covered | Covered | Refused | `src/condition.mjs` |
| `field` of `name input` | Covered (0.36+) | Covered (0.36+) | N/A | Direct read; excluded from `reads` |
| `name` of a data mirror | Covered | Covered | Refused | `test/parity.test.mjs` |
| `lit` string | Refused | Refused | Covered | `src/session.mjs` `literal` |
| `lit true` | Covered | Covered | Covered | Only as `when` and `else` |
| `name` of a datum | Refused | Refused | Covered | In end answers and assignments |
| Bound field name in an assignment | N/A | N/A | Covered | `bind` must name the signal's only field; the binding must not shadow a datum |
| `not`, arithmetic, `<`, `<=`, `>`, `>=`, `??`, ranges, `если`, `выбор`, blocks, `пусть`, lambdas, calls, record and list literals, `concat`, `событие.<поле>`, readable engine names | Refused | Refused | Refused | `exact` key lists and `condition op`, `expression op`; `test/core.test.mjs` (unsupported nodes), `test/session.test.mjs` |

Every node is validated at load, including branches that no input can reach
(`test/core.test.mjs`: nested `or` validates an unreachable branch). The
native `alula check` does not perform several of these checks; trees it
accepts are refused by the profiles (`test/data/mutations.json`, 29 `profile`
cases listed in `docs/parity.md`).

### §3.2 Types of expressions

Restricted (K, D). The only typed expression is equality of an enum input
with a declared case of the same enum type. A literal, a case of another
type or an unknown case on the right is refused. List concatenation, optionals,
literal sets and `ид` are absent.

### §3.3 Evaluation

| Rule | Status | Detail |
|---|---|---|
| Strict left-to-right evaluation, first matching row | Covered (K, D) | `rules.find` in `src/machine.mjs`; `test/core.test.mjs` |
| Lazy `&&`, `||` | Restricted (K, D) | Short-circuit at run time; both sides already validated at load |
| Machine errors (`overflow`, `division_by_zero`, `duplicate_key`, …) and the ОШИБКА entry | Absent | No partial operation exists in any profile, so `machine_error` and `fork_no_match` cannot occur |
| Program defects (`обязательно(пусто)`, `недостижимо`) | Absent | — |
| `строка(x)` formatting | Absent | — |
| Assignments in one row see the previous ones | Covered (S) | `readAppeal` closures run in order over the session map; `test/session.test.mjs` |

### §4.1 States, general

| Item | K | D | S | Code / tests |
|---|---|---|---|---|
| Kinds `fork` and `end` | Covered | Covered | Refused | S: `state kind` |
| Kinds `appeal` and `end` | Refused | Refused | Covered | K, D: `initial state kind` |
| Kind `operation` | Refused | Refused | Refused | — |
| Initial state | Covered | Covered | Covered | K, D: must be the only fork. S: must be an appeal (`initial appeal`) |
| First suitable row wins | Covered | Covered | Restricted | S keeps one row per signal name per state (`transition`); there is no ordering between signals |
| `reads` derived, not declared | Covered | Covered | Covered | K, D: `initial reads`. S: `checkReads` (`reads count`, `unexpected read`) |
| `Читает:` key in the tree | Refused | Refused | Refused | Exact state keys |
| `то_же` | N/A | N/A | Covered | A row whose `to` is its own state; applied, reported as `applied`: `test/lifecycle.test.mjs` |
| `предыдущее`, `возврат_подготовки` | Refused | Refused | Refused | `to` must be an existing state |
| `заново` column | Refused | Refused | Refused | — |
| `иначе` row of a fork | Restricted | Restricted | N/A | Mandatory on the last row, as `else: true`; an unconditional row with actions is refused |
| `fork_no_match` on an exhausted fork | Absent | Absent | N/A | Cannot be reached |
| Exhaustiveness by type | Absent | Absent | N/A | Not checked; `else` is always required |
| Prose, key rows with `- ` marker | Outside the SDK | | | — |

### §4.2 Appeal

| Item | S | Code / tests |
|---|---|---|
| `Сторона` (`party`) | Covered: must be a declared party, and the row's signal must belong to it (`transition`) | `src/session.mjs` `readAppeal` |
| Request table (`inputs`), `- Запрос:` as a whole expression | Refused: exact keys are `name`, `kind`, `party`, `reads`, `rows` | — |
| `Набор`, `Срок тишины`, `Правит`, `Проверка`, `Возвратов формы` | Refused | — |
| Appeal to `свободный_ввод` with no request | Covered | `fixtures/move/move.json` |
| Row `n` sequential, `to` exists | Covered | `transition` |

K and D refuse every appeal.

### §4.3 Events of an appeal

| Event | S | Code / tests |
|---|---|---|
| `signal` without fields | Covered | `event` keys `kind`, `name` |
| `signal` with one field bound to a new name | Covered | `event.bind` of exactly one key |
| `ответ`, `ответ(имя)`, `ответ: Форма`, `сбой`, `сбой(причина …)` | Refused | `event.kind === 'signal'` |
| Condition column and `иначе` rows | Refused | Row keys are `n`, `event`, `to`, `actions` |
| Machine signals (`стоп`, `отмена`, parent signals) | Refused | Not declared by any accepted party |
| Binding that shadows a datum | Refused (`binding shadows datum`) | `test/session.test.mjs` |
| Signal from another party than the state's | Refused at load (`transition`); a declared signal with no row in the current state is `ignored` at run time | `test/lifecycle.test.mjs` |
| Gate identifier of a human signal | Absent | Human signals carry no identifier |

### §4.4 On accept

Refused (S). No `on_accept` key is accepted. Nothing runs before a transition.

### §4.5 Operation

Refused in all profiles. No entry bindings, no acting calls.

### §4.6 Fork

| Item | K | D | Code / tests |
|---|---|---|---|
| One fork as the initial state | Covered | Covered | `test/core.test.mjs` |
| Rows with `event.kind === "now"`, `cond`, last row `else` | Covered | Covered | `src/machine.mjs` |
| `При входе` bindings, volatile calls in conditions | Refused | Refused | `exact` on fork and rows |
| Actions on a row, `when`, `rerun` | Refused | Refused | `test/admission/admission.test.mjs` (`actions: [{do:'send'}]`) |
| A second fork or an appeal between fork and ends | Refused (`every other state is an end`) | Refused | `test/compat.test.mjs` |
| Unreachable end | Refused (`unreachable end`) | Refused | `test/compat.test.mjs` |
| Result enum equal to an input enum | Refused (`result type`) | Refused | — |
| Chain of forks after a row | Refused | Refused | — |

S refuses forks.

### §4.7 End and `## Выход`

| Item | K | D | S | Code / tests |
|---|---|---|---|---|
| End state `{name, kind, reads}` | Covered | Covered | Covered | K, D: `reads` must be empty |
| `ends.result` | Covered: a declared enum, distinct from input types | Covered | Covered: `str` only | `src/machine.mjs`, `src/session.mjs` `readEnds` |
| One row per end, `n === 1`, `when` is `lit true` | Covered | Covered | Covered | Any other `when` is refused |
| `answer` kind `answer` | Covered | Covered | Covered | — |
| Answer value | `variant` of the result type | the same | string literal or a datum name | `test/session.test.mjs` |
| `Отказ(код, текст)` (`refusal`) | Refused | Refused | Refused | `test/data/mutations.json` (`a refusal answer`) |
| Several `когда` rows per end, `остановка в […]` | Refused | Refused | Refused | `answers.has(row.state)` |
| `Кроме` | Refused | Refused | Refused | Exact end keys |
| Entry actions and `журнал` at an end | Refused | Refused | Refused | — |
| `запись_перехода` | Absent | Absent | Absent | — |
| Answer at a terminal state | N/A | N/A | Covered: derived from data on every snapshot; `null` while waiting | `test/lifecycle.test.mjs` |

### §5 Actions

| Action | S | Code / tests |
|---|---|---|
| `assign` to a declared datum | Covered | `do === 'assign'`, `target` is a datum |
| Value: string literal, datum, bound field | Covered | `expression()` in `src/session.mjs` |
| `+=`, `.добавить`, `поле[ключ] = …`, `без_ключа`, `убрать` | Refused | `assignment` |
| `журнал`, `ошибка_машины`, `передать`, `отменить_открытые` | Refused | `test/session036`–`038` (`do = 'emit'`) |
| `пусть`, blocks, `если`, `для`, acting calls | Refused | `assignment` |
| Journal codes and `machine_data` encoding | Absent | — |

K and D refuse actions.

## SPEC — sections 7 to 12

### §7 Tools and classes

Refused in all profiles. `primitives` is not a root key, there is no host
registry, no `bind_pure`, `bind_volatile` or `bind_acting`, and no call node.
`новый_ид` is absent.

### §7a Standard tools, host contract, language codes

| Item | Status |
|---|---|
| `новый_ид()`, `событие.момент` | Absent |
| `КодСбоя`, `ИсходДекодирования(T)`, library `контракт` | Absent; no tree carries them into an accepted profile |
| Engine data `запрос_вызова`, `открытые_запросы` | Absent |
| Events `ответ`, `сбой`, `часть`, `срок` | Absent |
| Language journal codes | Absent; the SDK writes no journal |
| Service records `alula-services/1` | Outside the SDK (host registry) |

### §7b Boundary of machine, engine and host

Design alignment only, not a tested conformance:

- The machine chooses a row; the host does everything else. The SDK has no
  implicit host action (`test/package.test.mjs`: entry points work without a
  DOM or a host).
- An applied `то_же` row is reported as `applied` even without a data change
  (`test/lifecycle.test.mjs`).
- A free-input signal with no row in the current state produces no transition
  (`ignored`).
- Authenticating the sender, the logical event key, durable deduplication,
  receipt history, consistent commit and delivery confirmation are host work.
  Example hosts that rehearse parts of it: `scripts/verify-delivery.mjs`
  (SQLite outbox, lost reply, deduplication control), `scripts/verify-backlog.mjs`
  (durable queue, receiver outage), `scripts/verify-race.mjs` (two writers),
  `scripts/verify-journal.mjs` and `scripts/verify-restore.mjs` (recovery).
- `Engine.open_request` and `Engine.open_requests` have no counterpart: the
  SDK holds no open requests.

### §8 Functions, constants, parameters

Refused. No `functions`, `constants` or `params` root key. No author function
body is evaluated.

### §9 Libraries

The separate `alula/pausable` profile accepts the expanded English Pause
library in `test/pausable/pausable.alula.json`. It validates the metadata
and executable rows, interprets common signals, optional values and
@previous, and checks cancellation against the standalone call ID.
The SDK does not resolve source includes or execute arbitrary libraries.
Nested calls, general machine errors and time progression are outside this
profile. See `src/pausable.mjs` and `test/pausable.test.mjs`.

### §10 Table checks

Outside the SDK (compiler). The SDK runs its own load checks: exact key sets,
versions, names, duplicates, types of expressions, derived `reads` against
declared `reads`, reachability, one end row per end. It does not check
keywords, transliteration, journal templates, `новый_ид` placement or party
registries.

### §11 Tests

Outside the SDK. The SDK does not read `<имя>.alula.test.json`. Native test
files are used only by the CLI in `test/native-session` and `test/admission`
to obtain reference answers.

### §12 Catalogue of built-in functions

None is implemented. A call node is refused in every profile. For the record,
the absent entries are: `есть`, `обязательно`, `обязательно_непустое`, `строка`,
`текст_записи`, `вещественное`, `число`, `длина`, `a..b`, `a..=b`, `склеить`,
`наибольшее`, `наименьшее`, `ключи`, `значения`, `без_ключа`, `убрать`,
`событие_журнала`, `конец`, `фильтр`, `отобразить`, `любой`, `все`, `количество`,
`первый_где`, `словарь`, `свёртка`, `время_в_текст`, `текст_во_время`,
`декодировать`, `новый_ид`.

## EVENTS — event lifecycle protocol

The document calls itself an experimental candidate with no production
backend. The SDK implements none of its normative sections. The rows below
record the nearest SDK behaviour so that a reader does not mistake it for
conformance.

| Section | Status | Nearest SDK behaviour / host work |
|---|---|---|
| §1 Scope and correspondence | Absent | — |
| §2 Contract, build, open actions (`contract_id`, `artifact_id`, `instance.describe`) | Absent | `describe()` (SDK-only) lists names of the loaded tree; it is not a manifest and has no identifier. `assertContract` (SDK-only) compares that list with a host-owned expectation |
| §3 Typed data in the envelope | Absent | S accepts a string payload for a signal with one field, nothing else |
| §4 Envelopes (`event_id`, `instance_id`, `contract_id`, `event_kind`, `data`) | Absent | `feed(name, input)` and `transition(name, input)` take a signal name and an optional string |
| §5 Trust and admission, resolution by `(kind, party, signal)` | Absent | Resolution is by bare signal name, unique across parties. An undeclared name or a wrong payload throws a `TypeError` before any change (`test/lifecycle.test.mjs`) |
| §6 Receipt statuses and transitions | Absent | `transition()` returns `applied` or `ignored` for one call. It is a return value, not a stored receipt; there is no `queued`, `accepted`, `rejected`, `superseded` or `cancelled` |
| §7 Arbitration, order, commit, gates, candidates, two windows | Absent | Each call is synchronous and single-threaded. No queue, no selection version, no outbox |
| §8 Dedup and storage | Absent | Host work. A repeated signal after an end is `ignored` with the previous answer still visible; the host must not repeat an effect (`README.md`, `CONVENTION.md`) |
| §9 Operations, errors and bindings (`event.submit`, `event.status`, JSON-RPC, HTTP, WS, stdio) | Absent | Host work |
| §10 Admission to production | Absent | The mandatory probes are not run against the SDK because the profile is not implemented |

Checkpoint (`alula/session/1`, SDK-only): `{profile, tree, state, data}` with
the canonical JSON text of the whole tree. It stores no queue, gate, receipt or
counter. Restore checks the profile, the exact tree text, the state and the
data (`src/session.mjs` `restore`; `test/lifecycle.test.mjs`,
`test/factory.test.mjs`, `test/version-matrix.test.mjs`). Native `restart` is
compared with a JSON round trip of this record in
`test/native-session/native-session.test.mjs` and `test/restart-matrix.test.mjs`.

## CODEC — typed values and JSON codec

| Section | Status | Detail |
|---|---|---|
| Scope and two levels | Absent | The SDK has no typed value domain and no typed canonical bytes |
| Typed representation table | Restricted | Only two rows have a counterpart: `str` as a JSON string (S data), and a fieldless enum as the runtime form `{"$variant": T, "name": Case}` with an optional `fields: {}` (K). The common-contract form `{"case", "fields"}` is refused (`test/data/codec-cases.json`). `bool` appears only as the literal `true` in `when` and `else` |
| Schema grammar | Absent | No descriptors, no declaration table |
| `f64` | Absent | No floating value can be loaded; JSON numbers in copied data must be safe integers |
| Typed canonical bytes | Absent | — |
| Canonical `f64` | Absent | — |
| Canonical manifest and identities | Absent | `describe()` keys (`profile`, `machine`, `revision`, `alula_version`, `input`, `ends`, `types`, `parties`, `initial`, `states`, `data`) differ from the manifest keys (`types`, `parties`, `signals`, `queries`, `codec`, `event_envelope`) |
| Test vectors | Absent | None of the listed bytes or digests is produced or checked |
| Boundary of checks | Absent | No encoder, decoder or digest exists to probe |

Input validation in K and D is a type check before canonicalisation in the
sense of CODEC "Typed representation": a value outside the declared enum, an
unknown case, an extra key or a non-object is refused (`checkValue` in
`src/types.mjs`; `test/parity.test.mjs`). D takes a bare case name and builds
the same wire value itself; a native test passes `{"$variant": …}` where the
JavaScript call rejects it (`README.md`, "Named decision inputs").

## Known differences from the native runner

These are measured and deliberate. They are not conformance.

| Case | SDK | Native 0.34–0.38 runner | Evidence |
|---|---|---|---|
| Unknown signal name | `TypeError`, state unchanged | Step accepted, state and data unchanged | `test/native-session/README.md` |
| Field signal without `input`, or `null` | `TypeError` | Empty string written in an active row | same |
| Object or array as `input` | `TypeError` | JSON text written | same |
| Fieldless signal with an extra `input` | `TypeError` | Row applied | same |
| Extra input field in a scenario | Refused | Top-level reader ignores it (`allowed`) | `test/admission/README.md` |
| Missing `alula_version` | Legacy 0.34 shape | Current version | `src/machine.mjs`, `src/session.mjs` |
| Trees accepted by `alula check` but outside a profile | Refused at load | Accepted | `test/data/mutations.json` |
| Restore format | `alula/session/1` checkpoint | Native `restart` | `test/restart-matrix.test.mjs` |

## Consolidated gaps in K, D and S

1. Only fieldless enums (K, D) and strings (S) exist as values.
2. No composite values, numbers, booleans as data, optionals, records, lists or maps.
3. No operation states, no chains of forks, no fork without `else`.
4. No conditions on signal rows, no `иначе` rows, no common events.
5. No entry work, on-accept blocks, journals, machine errors or the ОШИБКА end.
6. No `Отказ`, no conditional output rows, no `Кроме`.
7. Parties: only `free_input` and `human` with a required counter name but no counter updates (S); none (K, D).
8. No tools, no host bindings, no author functions, no catalogue functions.
9. No general library resolver. Expanded Pause has a separate restricted profile.
10. No event protocol: envelopes, receipts, arbitration, dedup, storage.
11. No value codec: no typed bytes, digest, manifest or vectors.
12. Source compilation, keyword and table checks, and test files stay with the CLI.

## Evidence index

| Area | Tests | Fixtures |
|---|---|---|
| K and D against Nova 0.34.1 | `test/parity.test.mjs`, `test/compat.test.mjs` | `fixtures/kanban/task.json`, `test/data/*.json` |
| K and D against 0.36, 0.37, 0.38 compilers | `test/kanban036`, `test/kanban037`, `test/kanban038` | `test/kanban*/task.alula.json`, `mirror`, `mixed` |
| Decision tree shape, `explain`, `describe` | `test/core.test.mjs`, `test/decision.test.mjs`, `test/explain.test.mjs`, `test/describe.test.mjs` | — |
| Admission corpus (one enum fork, contract before the call) | `test/admission/admission.test.mjs`, `test/admission/contract.test.mjs` | `test/admission/fixtures-036`…`038` |
| S against 0.34.1, 0.36, 0.37, 0.38 | `test/session.test.mjs`, `test/session036`…`038.test.mjs`, `test/native-session/native-session.test.mjs` | `fixtures/move`, `test/native-session/fixtures/note` |
| Transition status, checkpoint, resume | `test/lifecycle.test.mjs`, `test/factory.test.mjs`, `test/empty-data.test.mjs`, `test/restart-matrix.test.mjs` | — |
| Data-only boundary (getters, depth 64, sharing budget, cycles) | `test/data-only.test.mjs` | — |
| Host contract | `test/contract.test.mjs`, `test/contract-context.test.mjs`, `test/session-data-contract.test.mjs` | — |
| Versions and rollback | `test/version-matrix.test.mjs` | — |
| Host examples (release check only) | `scripts/verify-*.mjs` | `examples/kanban` |

Release-check scale for the S profile, from `README.md`: 2,400 generated Move
and Note scenarios on eight retained trees plus 160 invalid inputs, with the
native interpreter checked after each step. These scenarios use strings,
signals and assignments only; they add no coverage to the rows marked Absent.

### Variants logical clock

The Variants profile models one outstanding agent request and a FIFO of
responses admitted against that request. The 28 generated deadline histories in `scripts/variant-cases.mjs`
exercise 5000 and 250 ms deadlines, both arrival orders, retry, repeated
pump and JSON restore. They do not increase the official example count.
The 22 inbox histories add 15/16/17 boundaries, immediate feed races and two pumps across restart on both programs. The 4096-entry history boundary is an SDK resource limit. This profile
does not model concurrent requests, real-time scheduling or a general inbox.

### Variants staged effects

Twenty additional histories in `scripts/variant-cases.mjs` exercise
accept and dispatch on both programs. CLI observations cover restored
queues, cancellation, stale input and repeated dispatch. These tests
measure local queue semantics only. External receipts, persistence and
duplicate prevention across independent writers belong to the host.

### Timer and effect gap matrix

The generated TimerEffects suite adds 34 histories and 574 steps across
Variants (5000 ms) and Dispatch (250 ms). These are separate from the
113 upstream examples. See `scripts/variant-cases.mjs`, `test/variants.test.mjs`
and the installed consumer reports in `verify-canon` and `verify-browsers`.

| Boundary | Evidence | Remaining gap |
|---|---|---|
| Logical time | At −1, 0 and +1 ms, advance alone leaves the request open. An empty pump expires it at 0 and +1. | The host supplies elapsed time and wakes the machine. No wall-clock scheduler is tested. |
| External answer | Two queued answers for the active ID compete. The first matching answer in the pump batch wins even at +1. A late feed after timeout is ignored. Late delivery is rejected atomically. | No transport authentication or arbitrary concurrent requests. A reply beyond the current batch can miss the deadline. |
| Retry | A new ID gets a fresh deadline. A stale first reply cannot complete the second request. Negative CLI controls change the winner, cancellation or send count. | The host scopes IDs to the instance and keeps the selected program stable. |
| Dispatch | JSON restart before and after sending preserves the live queue and cumulative local receipts. Step journals appear on the step and clear on restore. `scripts/verify-timer-upgrade.mjs` crosses two installations in both directions. | Checkpoint persistence and journal capture are host work. Restoring an earlier checkpoint can reproduce a send. |
| Receiver commit | `scripts/timer-host.mjs` and `timer-worker.mjs` kill a test process before send, inside SQLite, after commit, after local dispatch and after saving. Each program also runs with deduplication disabled and detects two effects. Conflicting payloads preserve the receipt. | This fixture covers a single sender and file rename. CLI checks the machine trace only. |
| Concurrent writers | `scripts/timer-writers.mjs` and `timer-writer.mjs` race processes with the same revision. A SQLite transaction serializes receipt lookup and effect insertion. A separate conditional update commits the sender checkpoint. Both programs recover a retry send and two queued answers at the deadline. The delayed first writer cannot replace revision 3. | A single local SQLite file, one active request per instance and a trusted instance identity. The first accepted payload wins. No remote service, power-loss, distributed consensus or exactly-once guarantee. |
| Repeated failure | For each request, two competing workers die after the receiver commit, then a replay dies there again and another dies inside the sender transaction. A crash after the second sender commit leaves both answers durable. Conflicting payloads preserve all saved rows. | The host retains receipts throughout replay and supplies logical time. Automatic scheduling and durable clock management remain open. See the separate receipt fixture below. |
| Negative controls | On separate database copies, disabling deduplication creates a third effect despite a stale sender update. Removing the revision check instead regresses the finished queue to revision 1. | The SDK provides neither safeguard. CLI checks the surviving machine steps, including the explicit restarts in `writer recovery`. It does not execute the host transactions. |
| First payload conflict | `scripts/timer-receipts.mjs` and `receipt-worker.mjs` use two staged programs for the same instance and send ID. Compare one concurrent race and both forced commit orders with a killed winner. Only the original payload gets its saved answer. The other receives a conflict. | First commit wins in this SQLite fixture. The receiver cannot determine which caller was authorized. The CLI checks the successful SDK replay only. |
| Receipt expiry | A host clock sets a 100-unit response lifetime. Replay at 99 returns the same answer without extending it. Two delayed submissions at 100 and two fresh processes at 101 fail closed for the retired key. A distinct instance can use the same request ID. Removing the key reproduces a duplicate. | The fixture retains retired keys indefinitely and keeps a separate effect log for assertions. This time-based fixture does not bound key storage. See the ordered alternative below. |
| Bounded replay | `scripts/receipt-window.mjs` and `window-worker.mjs` test a separate ordered receiver policy. For each pre-provisioned stream the receiver stores one high-water mark and up to three recent payloads and answers. Eight sends leave 6–8 replayable. Request 5 is retired, conflicting 6 is rejected, and an unknown stream or a gap cannot start a send. | Requires trusted stream identity, contiguous numbering starting at 1 and durable non-reused high-water marks. This basic window alone cannot handle arbitrary IDs, skipped sends, cancellation gaps, stream recycling, bounded stream count or receiver database rollback. |
| Pruning crash | At 4 and 8, kill a writer before and after the transaction committing effect, sequence and pruning. Race two restored senders per request. A writer held at 1 until after 8 cannot repeat it. Disabling the sequence check duplicates 1. Disabling the gap check accepts 2 first. | SQLite tests process failure. The effect log is an unbounded test oracle, never queried by the receiver. Archived checkpoints are test inputs. Neither SDK storage nor total disk use is bounded by the receipt policy. CLI checks the two 34-step successful chains only. |
| Superseded sends and cancellation | `scripts/receipt-skip.mjs` extends the ordered fixture with explicit skip records. The receiver replays one accepted event from a trusted staged point and checks the recovered point against the supplied successor. In each program 1 and 2 are superseded, 3–6 are sent, and 7 times out before dispatch. Restart drops the obsolete send and retains the cancellation. Each skip survives crashes before and after commit. | The host supplies authentic checkpoints from the same instance and serializes decisions. A missing number alone is insufficient. CLI checks the two 29-step SDK traces, not receiver authority. |
| Competing send and skip | A live race and both forced commit orders select one decision per request. The loser conflicts, the winner can replay. Disabling evidence checks permits an unrelated successor to suppress a valid send. | A skip cannot undo an effect already committed by a competing sender. Resolving such conflicts, compensating a real service and authorizing the sender remain host work. |
| Reconcile a cancellation | `scripts/reconcile.mjs` and `reconcile-worker.mjs` model a reversible reservation for the first request. The sender restores a queued cancellation after losing the original response. A matching send yields a release and a durable decision in one receiver transaction. A confirmed skip needs no release. Missing, retired or conflicting evidence keeps the sender pending. A matching recorded decision survives receipt pruning. | One trusted instance and program per database. The receiver can reverse this particular effect. Irreversible operations, remote compensation, identity checks and manual resolution of held requests remain outside the test. |
| Compensation restart | Race two processes before resolution and again after repeated receiver crashes. The sender acknowledges the decision in a separate conditional write. Compare recovery after losing the acknowledgment. A local-only acknowledgment leaks the reservation. An unguarded second release creates a second debit. | CLI checks the two ten-step traces, including the late reply. A local cancellation and an empty sent list alone give no evidence of the receiver balance. |

### Signed divisors in group summaries

SignedHit, SignedMap, SignedRem and SignedIf cover 44 histories with 252 steps. A comparison can exclude zero inside an integer interval. A union preserves this fact only if both inputs exclude zero. Division checks the inner endpoints −1 and 1 when signs differ. Remainder magnitude is strictly below the largest absolute divisor and its sign follows the dividend. The previous refusal for a choice between −1 and 1 now has a CLI comparison. A choice between −1 and zero must still fail before dispatch.

The Gaps extension below retains additional interior exclusions.

### Interior gaps in group summaries

GapHit, GapMap, GapRem and GapProduct test search fallback, reversed subtraction, shifted remainder and two roots of a product. Each program covers 11 histories and 63 steps. The loader normalizes overlapping or adjacent integer intervals and checks every pair of segments for each arithmetic operation. Any possible zero divisor or unsafe intermediate rejects the program.

Each expression retains at most eight intervals. Above this limit the loader fills gaps, keeping negative and positive ranges separate if zero was excluded. This bounds a binary operation to 64 pairs. Widening can reject a safe program. Gaps inside a single product interval remain outside the proof.

### Repeated operands in group summaries

SameDelta, SameSquare, SameUnit and SameResidue cover 44 histories and 252 steps. The loader compares canonical expression trees in the same scope after validating each integer operand. Equal trees imply a zero difference and a nonnegative square. Self-division yields one and self-remainder yields zero only after every segment excludes zero. Squaring 94,906,265 and its negative is safe. Increasing either magnitude by one exceeds the safe integer range.

Different trees with equal ranges still use independent bounds. The Offset extension below handles a limited class of equivalent expressions.

### Literal shifts in group summaries

ShiftDelta, ShiftReverse, ShiftSum and ShiftChain cover 44 histories and 252 steps. After validating both integer subtrees, the loader follows additions and subtractions with an integer literal on either side. It records the sign and total offset with BigInt. The remaining expressions must match canonically within the same scope. Opposite terms cancel in sums and like terms cancel in differences. Equal signs and offsets allow the repeated operand checks for products, division and remainder.

Each intermediate must fit the safe integer range even when the final answer is small. This proof does not rearrange products or infer relationships between unrelated names.

### Literal factors in group summaries

ScaleDelta, ScaleReverse, ScaleSum and ScaleChain cover 44 histories and 252 steps. The Affine extension follows literal multiplication on either side in addition to the shifts above. It tracks an exact coefficient and offset for one common expression. Equal coefficients cancel in differences, opposite coefficients cancel in sums, and identical coefficients and offsets allow the repeated operand checks.

When the coefficient would exceed the safe integer range, the loader stops decomposition at that product and compares the remaining trees directly. The original operands must still pass every type, divisor and intermediate range check. The proof does not combine unrelated variables or distribute products of two variable expressions.

### Multiple integer terms in group summaries

LinearOrder, LinearExpand, LinearSigns and LinearProduct cover 44 histories and 252 steps. After checking both original operands the loader collects signed terms across sums, differences, negation and multiplication by literals. A product of two variable expressions remains one term with interchangeable integer factors. Matching terms must cancel exactly to prove a constant. Equal operands for division or remainder still require a nonzero divisor.

This extra analysis visits up to 64 nodes across the operands per comparison and limits each propagated coefficient to the safe integer range. If either limit is exceeded the partial proof is discarded and interval checks apply. Linear analysis leaves products of sums to the bounded quadratic check below.

### Products of sums in group summaries

QuadDist, QuadDiff, QuadSquare and QuadMixed cover 44 histories and 252 steps. When linear reasoning is inconclusive, the loader can distribute products of integer sums and differences. It compares exact coefficients of constant, single and paired terms. Calls, divisions and remainders remain opaque. Each original intermediate must be safe before any cancellation.

This extra check permits up to 64 visited expression nodes including the comparison root and 64 term multiplications in total. It discards the proof on a larger expansion, a term with more than two variable factors or a product coefficient outside the safe integer range. Ordinary interval checks still apply. The limit can cause a conservative refusal.

### Dependent integer factors in group summaries

PairDelta, PairReverse, PairScaled and PairSkew cover 44 histories and 252 steps. When two affine factors share the same integer expression and both scales are nonzero, the loader intersects their inverse integer ranges for each pair of segments. It evaluates both endpoints and the integers around the quadratic vertex using BigInt. The original operands must pass every intermediate safety check. Inputs with unrelated bases retain independent bounds.

For integers from −4 through 4, (v + a)(v − a) fits at a = 94906265 and exceeds the safe range at 94906266. The shifted product (v + a)(v − a + 1) still fits at 94906266. Tests enumerate every input and compare 36 signed coefficient combinations against exhaustive extrema. A range can still include unattainable intermediate values.

### Discrete roots and dependent quotients

RootOdd, RootSplit, RootRatio and RootReverse cover 44 histories and 252 steps. For two affine expressions with a shared integer base and nonzero scales, the loader splits each common range at the integer roots and immediately above each root. On each resulting segment the quotient is monotone wherever defined. Truncation toward zero preserves this ordering. The loader checks both endpoints and rejects reachable denominator zeros. Products retain the vertex checks above.

A sign change between consecutive integers need not cross an attainable zero. Conversely, a nonzero numerator can still yield a zero quotient after truncation. Inputs with unrelated bases retain conservative bounds. The segment limit still applies.

### Independent integer dividends

DivFixed, DivRemainder, DivCount and DivSigned cover 44 histories and 252 steps. The loader can exclude zero from a divisor of the form m × v + b when the integer offset is not divisible by the nonzero integer scale. It splits the validated range at the nearest possible values on each side of zero. This applies to division and remainder even with a constant or unrelated dividend.

The check cannot rule out every zero for nonlinear divisors. A valid divisor also gives no guarantee that the resulting quotient or remainder can safely serve as another divisor. The changed RootRatio test compares 17 / (2 × v + 1) and 17 / (2 × v + 3) against the CLI after restart.

### Nonlinear integer divisors

ModSquare, ModSign, ModConsecutive and ModTwo cover 44 histories and 252 steps. When a divisor range includes zero, the loader can try residues modulo 4, 3, 5 and 7. It excludes zero only if one modulus rules it out for every assignment. Repeated occurrences of the same expression share a value. Distinct expressions vary independently. Only integer literals, addition, subtraction, multiplication and negation are evaluated directly. Calls, quotients and remainders are opaque integer inputs.

The extra check stops at 32 visited nodes or more than two distinct inputs. Ordinary range checks remain in force when the proof is inconclusive. For example, 21 is a square residue for all four moduli, so this check cannot exclude zero from v × v − 21. Overflow and invalid child expressions still fail before cancellation.

### Integer roots of quadratic divisors

DiscPlus, DiscMinus, DiscNeg and DiscReverse cover 44 histories and 252 steps. The RootRatio test also changes the original tree in eight ways, covering division and remainder with both signs of the linear term and both signs of the whole divisor. Each variant rejects the original checkpoint and replays against CLI.

If residue enumeration is inconclusive, a single integer input can be checked as a polynomial of degree at most two within the same 32-node budget. Exact BigInt coefficients and the integer square root of the discriminant distinguish non-square discriminants, fractional roots and either integral root. For a named local, each integral root must lie outside every inferred interval. Widened domains and opaque inputs can still cause conservative refusals. Distinct inputs remain separate, and each original intermediate still has to be safe.

### Restricted domains of polynomial divisors

DomainPlus and DomainMinus use roots just beyond −4…4. DomainNeg and DomainReverse exclude an interior root with a filter. The four programs exercise division and remainder in 44 histories and 252 steps. The test grid compares 336 polynomial variants with direct enumeration, including repeated roots and both endpoints. A single reachable root blocks loading even if the other root lies outside the domain. Narrowing uses the local binding at the operation, without inferring constraints for arbitrary calls.

### Finite divisor domains

FinitePlus and FiniteMinus check cubes and fourth powers. FiniteNeg and FiniteReverse combine a power with the remainder of an independent collection length. The four programs cover 44 histories and 252 steps. The test grid compares 244 constants against direct enumeration.

When earlier proofs are inconclusive, the loader checks at most 256 combinations over distinct integer expressions within the 32-node arithmetic walk. It uses validated interval unions, including gaps, and treats different expressions as independent. Identical pure expressions share a value. The existing modular evaluator uses modulus 2^53 here because prior checks bound every intermediate strictly inside that magnitude. A zero in the overapproximation, missing bounds or an oversized product prevents this proof. A safe program can still be refused. No enumeration occurs during dispatch.

### Products of integer domains

ProductSquare, ProductCube, ProductFourth and ProductReverse exercise three or four inputs, including independent vote and absence counts. Each has 11 histories and 63 steps. The loader tries complete residue products for moduli 4, 3, 5 and 7, skipping any product above 256 combinations. The final interval product has the same limit. Each proof must cover all combinations. A zero for an impossible combination can therefore still block loading. Identical expressions share their input slot. The 32-node budget, intermediate overflow checks and runtime arithmetic are unchanged.

### Correlated integer quotients and remainders

TruncDivision, TruncRemainder, TruncSigned and TruncReverse cover 44 histories and 252 steps. When the preceding checks are inconclusive, a second finite pass can evaluate a named integer divided by a nonzero integer literal, or its remainder, using the same input slot as the original variable. The pass uses BigInt truncation toward zero. It never evaluates division on modular residues. Both operands count toward the 32-node limit and the full product stays capped at 256 assignments per pass. Other forms remain opaque. Every intermediate must independently pass inference.

The Product grid now derives the signed remainder from the mapped value. The vote and absence counts still vary independently. The Truncate grid checks 544 combinations of signed constants and targets plus four refusals of an inner zero divisor.

### Local integer expressions

Ledger and Balance exercise the local interpreter on two compiled programs. The test generator supplies 170 histories with two updates, two JSON restarts and a terminal transition each. It compares all 1,020 steps with native expectations and checks terminal recovery separately in the SDK. These cases are separate from the 113 examples. A wrong answer must fail in the native runner.

Local integers use safe JavaScript numbers at the API boundary. Arithmetic uses BigInt, including signed division truncated toward zero and remainder with the dividend's sign. Each intermediate must fit the safe range. Division by zero and overflow raise TypeError when evaluated. Failed assignments, guards or final answers leave the pre-event state intact. This is a local SDK error contract, with no claim of native diagnostic equivalence or support for the full native integer width.

### Local scalar lists

Scores, Labels and Switches cover 108 generated histories with 648 steps. Each compares a start, two updates, two restarts and an answer against native expectations. Terminal restoration and malformed inputs are checked separately in the SDK. Single-field native input takes the value directly. The JS transition takes a named record.

List values are homogeneous and limited to 65,536 elements in this SDK profile. Concatenation, literals, decoded fields and restored data enforce the same bound. Ordered equality includes duplicates. A typed empty data initializer or right operand is allowed. A bare empty answer is rejected (AL-85). Integer min and max take two operands. Length accepts one list. Enum lists and nested lists remain outside this local profile.

### Local list callbacks

Map returns a scalar list. Filter preserves order and duplicates. Count, any, all and filter require boolean predicates. Any and all stop at the first decisive item and return false and true respectively on empty input. Fold processes items from left to right with a scalar seed and an accumulator of the same type. On empty input it returns the seed.

Chains are supported. A body can read outer values and list lengths. Named parameters cannot shadow bindings. The underscore discards an argument. Nested callbacks, list literals, concatenation and list equality inside a body are outside the profile. A failed operation leaves the previous checkpoint intact.

Totals, Poll and Tokens exercise 108 histories with two restarts each in scripts/verify-local.mjs. The SDK takes a named values field where the native scenario supplies a single raw list.

### Local integer ranges

Both endpoints must be safe integers. The compiler lowers an inclusive upper bound to addition of one, which must also stay safe. A half-open range is empty when its upper bound is at or below its lower bound. The SDK checks the exact span before allocating. It uses the native range budget of 10,000 elements. The existing 65,536 limit for other local list operations remains a separate SDK limit and can exceed the native budget.

Ranges can feed callbacks and use folds as endpoints. Constructing a range inside a callback is outside this profile. Window, Fence and Offsets cover 108 histories with restart, including reversed and equal bounds. The local tests cover the budget boundary, overflow and atomic refusal.
