# Developer convention for Alula.js

Rules for changing this repository. The version matrix, environment variables and exact commands live in [README](README.md). The facts describe the code in `src/`, `scripts/` and `test/`; the requirements are what a change must keep true. Verify each fact against the code before relying on it.

## Facts: profiles and versions

| Entry point | Profile | Rejects |
| --- | --- | --- |
| `alula`: `loadDecision` | `alula/decision/1` | Parties, a second fork, actions, non-enum input |
| `alula`: `load`, `start` | typed Kanban; no `describe()`, no contract | The same tree rules; named input |
| `alula/session`: `loadSession`, `session`, `resume` | `alula/session/1` | Non-string data, more than one signal field, duplicate signal names |
| `alula/contract`: `assertContract` | the two profiles above | Unknown or missing requirement keys; `load` results |

- A construct outside a profile fails at load time with a `TypeError`. Nothing is negotiated, repaired or skipped at run time. No DOM, network, source evaluation or host action; a decision is a pure function of its tree and input.
- `load` and `loadDecision` share `src/machine.mjs` and one `select()` path. `loadDecision` takes plain enum case names, exposes `explain()` and a non-enumerable `describe()` with frozen records, and alone accepts 0.35.
- `loadSession` returns a frozen factory; `session(tree)` is its `create()`, `resume(tree, c)` its `resume(c)`.
- A tree is `machine/2`. `alula_version` is optional: a tree without it loads, a tree with an unsupported value is refused by every loader. A loader accepts any supported version; only `assertContract` ties a tree to one version.

## Facts: contracts and checkpoints

- `assertContract(loaded, expected)` takes the host's record and a trusted loader result, returns it unchanged, and throws a `TypeError` with the path. Each named collection is a closed set, in both directions. Extra descriptive metadata in `describe()` is harmless.
- A session contract: an explicit `data` list requires exactly that data; an empty list requires a session without data; omitting it keeps older contracts.
- `checkpoint()` returns `{profile, tree, state, data}`; `tree` is the canonical JSON text of the loaded tree (keys sorted, array order kept). `resume` compares that text: any change to the tree is refused, an identical tree from whatever CLI is accepted. Only JS session checkpoints load. The terminal answer is recomputed from data, never read from the checkpoint.
- The host binds operation, authorization and attempt identity, must establish that a saved state was actually reached, and owns concurrent writes.

## Facts: package

- `npm run verify:package` packs twice offline, requires byte-equal archives and prints the `sha256` of the archive. npm adds `README.md` and `package.json` regardless of `files`; the archive must not contain `scripts/`, `test/` or `fixtures/`.
- The installed copy must resolve `alula`, `alula/session` and `alula/contract` under `node_modules/alula/src/`; `alula/src/*` and `alula/package.json` stay unresolvable. Only the data-only suite, which imports private helpers, is excluded from the installed run. `installedTests` in `scripts/verify-package.mjs` is an exact count.

## Requirements

Versions:
- Support a version only with its native compiler pinned in a test. Adding one touches the loader check, the fixture directory, the per-version suite, `test/version-matrix.test.mjs`, the corpus pin in `scripts/verify-admission.mjs` and the README table.
- Compare native corpora byte for byte after CRLF folding. Never edit a copied corpus to make it pass.
- Always check the version through `assertContract`: a tree with another supported version stamped on it passes the loaders by itself.

Contracts: the consumer owns its expected interface (see `scripts/admission-interface.mjs`). Never derive it from the tree being checked. Name and revision alone do not establish compatibility: add a behavior test for every rule a host depends on.

Checkpoints: keep the original tree with its checkpoints. No migration exists.

Every change proves, with exact values:
- A decision returns `{$variant, name}`; `explain()` gives the first matched row, the last row being the unconditional `else`.
- A session returns `{status, from, row, snapshot}`; an applied self-loop is `applied`, a known signal outside its appeal is `ignored`.
- A checkpoint survives `JSON.parse(JSON.stringify())`, resumes, and gives the same checkpoint and the same next step.
- A contract built from `describe()` accepts its own machine.

And refutes, each with `assert.throws(..., TypeError)`:
- A tree outside the profile and an unknown version, at load time; the loader and the loaded function stay usable after a rejection.
- An input with a missing, extra or wrongly typed field; a variant object passed to `loadDecision`.
- An unknown signal or invalid payload, leaving the session unchanged.
- A contract with a missing, extra or renamed name, or a wrong version.
- A checkpoint of a changed tree, an unknown state or missing data.
- A decision touching `fetch`, a timer, `Function`, `WebSocket` or `XMLHttpRequest`.

Package, update and rollback:
- Record the printed `sha256` of each accepted archive. Nothing is published.
- A skipped test, a missing executable or a changed `installedTests` fails the check. Update that count with the test change it belongs to.
- Keep the previous archive, its `sha256`, its source tree and the checkpoints produced under it: they are the rollback.
- To roll back, reinstall the kept archive and resume against the kept tree of that version. Never resume a checkpoint of the new tree with the old package.
- To change versions, recompile with the new CLI and start a fresh session. Editing a version header migrates nothing.
