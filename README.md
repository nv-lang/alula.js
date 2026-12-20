# Alula.js

A browser and Node.js interpreter for compiled Alula machine/2 JSON.
The named decision profile runs ordered enum rules for interactive applications.
The session profile handles local signals and state transitions.
The reference is nova-alula 0.34.1. Reject unsupported constructs explicitly.
No DOM, network, source evaluation or implicit host actions in the interpreter.

The root entry point exports `loadDecision`, `load` and `start`. Keep the
last two for the typed Kanban profile. For a local install, run `npm pack`
then install the resulting archive in the consumer. No publication is needed.
For native browser modules, serve the contents of `src/` together and
import the relative entry module `./index.mjs` or `./session.mjs`.
Run `node --test` with Node 24.

## Stateful Move profile

Import `session` from `alula/session` and pass the compiled tree from
`fixtures/move/move.json`. Each instance starts in the initial appeal.
The host supplies signal names and optional string values.

```js
const approval = session(tree)
approval.feed('drop', '7') // Waiting, pending = "7"
approval.feed('cancel')    // Ready,   pending = ""
approval.feed('drop', '8')
const {answer} = approval.feed('confirm') // "8"
```

`snapshot()` and `feed()` return detached {state, data, answer} values.
A known signal outside its current appeal leaves the session unchanged.
Unknown signals and invalid payloads throw. An end is terminal. The same
answer remains visible in later snapshots, so a host must dispatch a
side effect only once per completed operation.

The 0.34 subset includes free_input and human signal rows, globally
unique signal names, zero or one string field, string assignment and
unconditional string answers. The host supplies human input. There is
no request transport, counter lifecycle, wait addressing, clock, replay
log or durable snapshot restore. The CLI test also advances time and
pumps events. JS compares the unchanged snapshots at those checkpoints.

## Named decision inputs

Use `loadDecision(tree)` for a single decision fork with one or more enum
fields. Fields may share an enum type. Pass a plain object with the exact
field names and case names from the compiled tree. The result retains its
typed wire representation.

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
