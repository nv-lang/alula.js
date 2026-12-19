# Alula.js

A browser and Node.js interpreter for compiled Alula machine/2 JSON.
The initial profile covers the task transitions used in NovaUI Kanban.
The reference is nova-alula 0.34.1. Reject unsupported constructs explicitly.
No DOM, network, source evaluation or implicit host actions in the interpreter.

The public entry point src/index.mjs exports load(tree) returning a decision
function and start(phase, event) constructing its input. See fixtures/kanban.
Run node --test with Node 24.

## Stateful Move profile

Import `session` from `src/session.mjs` and pass the compiled tree from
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
