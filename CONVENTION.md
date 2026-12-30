# Developing Alula.js

The [README](README.md) lists the supported formats by loader, the pinned
executables and the [verification commands](README.md#verification).

## What the SDK checks today

| API | Responsibility |
| --- | --- |
| `start(phase, event)` | Constructs the typed Kanban input. It never reads a tree or checks its version. |
| `load(tree)` | Checks the tree and its format for typed Kanban. Its result has no `describe()`. |
| `loadDecision(tree)` | Checks a named enum decision and exposes `describe()` and `explain()`. |
| `await loadNested({parent,child})` | Checks a restricted 0.38 single or group call against a typed child (str, int, bool or a flat record), including bindings, actions and joins. Single-call parents return str, int, bool or the child record. Groups return a count, homogeneous list or a summary checked against its record declaration. One checkpoint covers all instances, queues and clock. |
| `loadPausable(tree)` | Validates the expanded Pause 0.38 library for a single worker. The host owns authentication, clocks and external delivery. |
| `loadGate(tree)` | Checks one interruptible agent turn, enhanced signals and return through `@previous`. The host authorizes senders and delivers cancellations. |
| `loadLenses(tree)` | Checks one 0.38 set appeal with to_send, typed string replies and ordered completion. The host delivers requests. |
| `loadVerdict(tree)` | Checks a single agent with numeric, text and empty answer cases. Replays one trusted response without dispatch. |
| `loadKeeper(tree)` | Checks a two-signal gate, threshold fork and two guarded outcomes in 0.38. The caller authorizes the sender. |
| `loadRetry(tree)` | Checks one agent and human review, failure routing and an optional counter fork. Replays trusted checkpoints locally. |
| `loadVariants(tree)` | Checks one 0.38 agent appeal, compiles response rows and replays bounded checkpoint history without external delivery. |
| `loadEcho(tree)` | Compiles the 0.38 signal loop with ordered journal, add and assign actions. Restore clears step-local journal observations. |
| `loadAdmission(tree)` | Checks the Admission 0.38 schema and returns a start observer with structured input refusals. |
| `loadSession(tree)` | Checks a local string session and returns a factory for `create()` and `resume()`. |
| `loadLocal(tree)` | Checks compiled 0.38 local data, signal bindings, ordered automatic forks and answers. |
| `loadOperation(tree)` | Checks 0.38 automatic operations and forks. One start per instance, no checkpoint or contract. |
| `assertContract(loaded, expected)` | Checks a trusted `alula/decision/1` decision, `alula/session/1` or `alula/local/1` factory against the host's requirements. |

Only the original three loaders allow a machine/2 tree to omit `alula_version` for legacy compatibility.
An explicit unsupported value fails at load time. A supported label alone
cannot prove which compiler produced the tree. The format, machine revision,
SDK package version and CLI release are independent.

A checkpoint contains `{profile, tree, state, data}`. The tree is canonical
JSON with sorted object keys and preserved array order. Restore checks the
profile, exact tree text, state and data, then derives the answer. Different
compilers can produce identical canonical trees. The host must authenticate
records, establish that a state was reached and coordinate concurrent writes.

## Requirements for a format change

1. Record the compiler tag, source commit, executable digest and emitted
   format. Compile real sources and retain previous fixtures. Never relabel
   an old tree to claim support. Test a new CLI that emits an existing
   format separately against the same corpus.
2. Review each loader independently. Keep unsupported constructs and unknown
   formats closed. Update the README table, version matrix, CLI pins, native
   fixtures and applicable Admission corpus together. Compare Admission
   sources and scenarios after CRLF normalization and compiled bytes exactly.
3. Define consumer contracts independently of the loaded tree. Include the
   version, states used by the host and the session data it reads. Omitting
   `data` leaves that surface unchecked. An empty list requires no data.
   Exercise rule priority and answers even when the interface is unchanged.
4. Compare decisions, selected rows, transitions and snapshots with expected
   results. Cover applied self-loops, ignored signals and empty answers.
   Reject malformed inputs, unknown signals and incompatible contracts.
   Check that rejected signals leave the session unchanged.
5. Round-trip checkpoints through JSON and compare the next step. Try each
   saved record against every other supported tree. Require rejection for
   changed trees, invalid states and malformed data. Break the relevant
   check in a disposable copy and verify that the regression test fails.
6. Run the full suite with all pinned CLIs, the applicable cross-project
   Admission checks and the offline package check from a clean source archive.
   Require zero failures and skips. The package check compares two builds
   byte for byte and runs public tests against an isolated installation.
   Private shape tests run in the source suite. Review changes to the exact
   installed test count alongside the added or removed tests.

## Upgrade and rollback

Keep the previous and candidate archives separately. Record the **source
commit and archive SHA-256** for each, even if both are named
`alula-0.1.0-dev.0.tgz`. Retain the exact compiled trees, host contracts,
operation IDs and checkpoint history for each deployment.

Before rollout, install both archives in separate consumers. Save a pending
operation with the old SDK, continue it with the candidate on the original
tree, then restore the completed record with the old SDK. A repeated confirm
must be ignored. Verify that neither host dispatches a duplicate effect.
A terminal answer can remain visible across retries.

Start fresh sessions on changed trees. On rollback, route new work to the
verified prior deployment. Drain in-flight work with its compatible SDK and
original tree, or pause it until that pair is available. Never join histories
by machine name or rewrite a checkpoint to force a restore.

## Release evidence

Use [the release check](README.md#release-check) before accepting an SDK
change. Pin the last accepted archive and its source commit independently of
the candidate. Keep the report directory with the delivered archive. A failed
run can leave diagnostic files. Only a completed run writes `release.json`.
Record the browser versions and compare performance on the same host under
similar load. Investigate a regression before changing a budget or baseline.
