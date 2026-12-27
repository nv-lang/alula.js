# Alula.js

A browser and Node.js interpreter for compiled Alula machine/2 JSON.
The named decision profile runs ordered enum rules for interactive applications.
The session profile handles local signals and state transitions.
The named decision profile accepts the checked enum-only subset of
nova-alula 0.34 and 0.35. The typed loader and local signal sessions keep
their 0.34 contract. Unsupported constructs fail at load time.
No DOM, network, source evaluation or implicit host actions in the interpreter.

The root entry point exports `loadDecision`, `load` and `start`. Keep the
last two for the typed Kanban profile. For a local install, run `npm pack`
then install the resulting archive in the consumer. No publication is needed.
For native browser modules, serve the contents of `src/` together and
import the relative modules `./index.mjs`, `./session.mjs` and `./contract.mjs` as needed.
With Node 24 and `ALULA_CLI` set to the Alula 0.34.1 executable, run
`npm run verify:package` from the source checkout. It compares two tarballs,
installs the package offline in a fresh directory and runs the contract,
description and session tests through the public exports. The final JSON
reports the archive digest, total tests and skipped tests.

Run `node --test` with Node 24. Set `ALULA_CLI` to the Alula 0.34.1
executable to include the native comparisons. For the restart matrix alone,
run `node --test test/restart-matrix.test.mjs`. It checks all 243 five-signal
histories of Move and 16 string inputs. Before each signal JS restores a JSON
checkpoint and the native test runner restarts its own instance. Both
implementations check state, pending data and the answer against the same
fixture rules. Each checkpoint format stays local to its implementation.

## Native Admission gate

To include all native tests set `ALULA_CLI` to 0.34.1 and
`ALULA_CLI_035` to 0.35.0 before running `node --test`.
For the strict cross-project gate use a checkout of nova-alula
`674e907c3923e6b4d1fd387d31b3cd33d48ca5dc` or its source archive.

```sh
ALULA_SRC=/path/to/nova-alula ALULA_CLI=/path/to/alula-0.35.0 \
  node scripts/verify-admission.mjs
```

The gate compares all eight source files, runs both compiles and six
native scenarios, checks the JS decisions and emits one JSON line.
Missing inputs, a different corpus, a skipped test or a mismatched result
fail the gate. It consumes a single queue snapshot for each call.
See [Admission and profile boundaries](test/admission/README.md).

## Verify the installed package

Use Node 24 and npm with both native CLIs available. This runs two offline
builds and compares their bytes, installs the tarball into a fresh consumer,
checks all three public entry points and rejects private imports. The 35
consumer checks cover decisions, contracts, 0.34 signal sessions, native
restarts and the 0.35 Admission corpus. Missing CLIs and skipped tests fail
the check. The package stays local.

```sh
ALULA_CLI=/path/to/alula-0.34.1 ALULA_CLI_035=/path/to/alula-0.35.0 \
  npm run verify:package
```

The fixtures and verification scripts live in the repository and are
excluded from the package. The final JSON line includes its SHA-256.

## Inspect the application interface

Call `describe()` on the result of `loadDecision(tree)` or on a
`loadSession(tree)` factory before using it. The nested records and
arrays are frozen. A session factory also lists the names and types of its
data in `describe().data`. Values remain private to each session. Pass an
explicit `data` list to `assertContract` when reading those names from a
snapshot. An empty list requires a session with no data. Omitting this
requirement preserves existing contracts.

The method is non-enumerable. Existing calls to
`load`, `start`, `session` and `resume` keep their API.

```js
import {loadDecision} from 'alula'

const decide = loadDecision(tree)
const spec = decide.describe()
if (spec.profile !== 'alula/decision/1' || spec.machine !== 'Task' ||
    spec.ends.result !== 'Decision') throw TypeError('Unexpected decision')
const fields = spec.input.fields.map(({name,type}) => [name,type])
```

Check all expected fields, variants and signals in your host. The example
shows where to start. The name and revision alone cannot establish
compatibility. See [описание интерфейса машины](docs/describe.ru.md).

## Check the consumer contract

Use `assertContract` with a trusted decision or factory before accepting commands.
Keep the expected interface in the consumer. Define the complete named sets
for its input, result and enum types or its states, parties and signals.

```js
import {assertContract} from 'alula/contract'

const checked = assertContract(decide, expectedInterface)
```

A mismatch raises a `TypeError` with the path. The return value is the original
loader result. Two machines can have the same interface and different rules.
Keep behavioral tests and call `resume` to validate a checkpoint.
See the [contract example and required fields](docs/contract.ru.md).

## Local sessions

For many instances of the same machine, import `loadSession` from
`alula/session`. Load the compiled JSON once and keep the factory.
Each instance has its own state. The API works in Node and the browser.

```js
import {loadSession} from 'alula/session'

const approvals = loadSession(tree)
const left = approvals.create()
const right = approvals.create()
left.feed('drop', 'A')
right.feed('drop', 'B')
const copy = approvals.resume(JSON.parse(JSON.stringify(left.checkpoint())))
copy.feed('confirm').answer  // 'A'
right.feed('confirm').answer // 'B'
```

The factory and the one-shot calls below accept each other's checkpoints
for the same tree. A checkpoint binds the tree, state and data. The host
must also bind the operation, authorization and attempt identity.

Use a session for sequential signals and a decision table for a single
question. The Move fixture at `fixtures/move/move.json` illustrates the
signal profile. Supply the compiled tree from your application.

```js
import {session, resume} from 'alula/session'

const approval = session(tree)
const event = approval.transition('drop', '7') // applied, Ready to Waiting
const saved = JSON.stringify(approval.checkpoint())
const restored = resume(tree, JSON.parse(saved))
restored.feed('cancel') // Ready, pending = ""
restored.feed('drop', '8')
const {answer} = restored.feed('confirm') // "8"
restored.transition('confirm').status // "ignored"
```

`snapshot()` and `feed()` return detached {state, data, answer} values.
A known signal outside its current appeal leaves the session unchanged.
Unknown signals and invalid payloads throw. An end is terminal. The same
answer remains visible in later snapshots, so a host must dispatch a
side effect only once per completed operation.

| Feature | Alula machine role | Host role |
|---|---|---|
| `transition` | Select a signal row, apply its assignments and enter its target | Read `{status, from, row, snapshot}` and distinguish an applied self-loop from ignored input |
| `checkpoint` | Supply state, string data and the canonical text of the compiled tree | Persist the full record with its profile, including the tree text |
| `resume` | Check tree and state compatibility and derive the terminal answer from data | Supply a trusted record, validate its origin and control concurrent writes |

The 0.34 subset includes free_input and human signal rows, globally unique
signal names, zero or one string field, string assignment and unconditional
string answers. The host owns transport, request identity, timers, human
interaction, history, deduplication and persistence. Only checkpoints
from this JS profile can be restored. The host must establish that a
saved state was actually reached. See [session lifecycle](docs/lifecycle.ru.md).

Session trees, checkpoints and named decision trees and inputs use plain
JSON records and dense arrays. Numeric fields require safe integers.
The JS copy accepts up to 64 nested containers. Decision conditions keep
their separate 32-level limit. Shared object references have an extra
work budget described in the lifecycle guide. Avoid proxies. The original
`load` and `start` entry points keep their existing behavior.

## Named decision inputs

Use `loadDecision(tree)` for a single decision fork with one or more enum
fields. Fields may share an enum type. Pass a plain object with the exact
field names and case names from the compiled tree. The result retains its
typed wire representation.

For this named decision profile, `phase: 'Todo'` is a JavaScript input
field. A native CLI test starting that machine uses
`"phase": {"$variant":"Phase","name":"Todo"}` in `start.input` when
the declared type is `Phase`. The JavaScript call rejects such an object
as an input field. Both return a tagged result. These examples cover
enum cases without payloads. Other profiles have their own codecs.

```js
import {loadDecision} from 'alula'
const decide = loadDecision(taskTree)
const input = {phase: 'Todo', input_event: 'Start'}
const {fork, row, end, result} = decide.explain(input)
decide(input) // {$variant: 'Decision', name: 'InProgress'}
```

| Feature | Alula machine role | Host role |
|---|---|---|
| Decision | Evaluate ordered fork rows and return a typed end value | Supply named enum cases |
| [Explanation](docs/explain.ru.md) | Return the first matched row and its typed end value | Keep the tree revision with the explanation |
| Quorum | Select a verdict from counts encoded as enum cases | Validate role identity, deduplicate votes and commit effects |

Each field must be mirrored in data. The existing condition and terminal
restrictions still apply. The result enum must be distinct from input types.
The original `load` and `start` contract remains available for typed Kanban input.
