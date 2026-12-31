# Executable Alula semantics in JavaScript

Base e5a1cbfe57cc526e90541a35066e8d111fd309ab. Reference v0.38.0,
0261e48beb5b87afe04dc3f2f96348b4c718c6bc. Russian specification,
event protocol and value codec are the reference. Keep unsupported
features explicit. A language label is not a completeness claim.

1. Map the reference sections to evidence, restrictions and gaps. Detect
   upstream document changes independently of a tag change.
2. Introduce a separate local machine profile for compiled 0.38 trees.
   Prove signal handling, typed data, assignment, ordered forks, typed
   results, checkpoint identity and restart on SplitAdmission. Keep all
   existing loader refusals. Include negative and differential controls.
3. Extend the matrix incrementally to composite values, the remaining
   expressions and built-ins, operation and interaction semantics, timers,
   host events and side effects. Prove each addition against native traces.
4. Gate later formats on reviewed spec and fixture changes, verified
   behavior, upgrade and rollback. Source compilation remains separate.

Use installed packages, browser tests, exact CLI pins and a review bundle.
Do not enable 0.39 by label. Report only measured coverage.

Review follow-up. Distinguish an absent result from false and the empty
string in native comparisons. Check both after a JSON restart on compiled
0.38 machines. Keep these controls separate from upstream coverage counts.

## Automatic operations and data

Base c4f0f101e2304619a9bb35d90797996fb539b5c2. Exercise the official
Calc machine, all four upstream scenarios and generated variants. Add
an independent operation profile for typed start inputs, constants and
defaults, checked integers, collections, pure functions, immediate rows,
ordered actions, journals and explicit refusal paths. Compare native
results, errors and data. Preserve existing profile boundaries and
track remaining primitives, services and interactions separately.

Acceptance includes Router, exhaustive enum forks and error journals,
101 generated Calc inputs, three native fault traces and a wrong answer.
At the operations milestone the corpus had 99 unsupported cases and one different
refusal. Follow up with records and nested data, then child machines,
timers and the event protocol. Keep each boundary independently tested.

## ChatSession and structured data (base 3767d308)

Run all 39 reference scenarios against the pinned native interpreter and
the installed SDK in Node, Chromium, Firefox and WebKit. Compare every
declared expectation and the complete observable snapshots of two runs,
one continuously live and one restored through JSON between every step.
Include accepted but undispatched requests, late progress, cancellation,
deadline boundaries, Unicode and repeated delivery. Reject incompatible
checkpoints and malformed nested values. Exercise deliberate faults in
queue persistence and timer handling before crediting this profile.
Keep existing loaders closed to these trees. Track unsupported features
separately, including external delivery guarantees beyond the interpreter.

The [AlulaJsGoal workflow](../tools/alula/development/README.md) tracks acceptance of each batch.

Compare all eight observable fields of the 126 official steps against native
execution, including previously unspecified fields. Repeat with 36 extra
histories. Pump drains at most 16 arrivals before evaluating silence. Test
cancellation between acceptance and dispatch and a custom 17 ms timer.
Keep one different refusal and the 60 remaining cases visible.

## AlulaJsGoal on the standard executor

Base 8da5807671369eecf29365be5dcda1809ed4a9d9. Keep the eight revision 2
machines and the public 0.38 SDK gates unchanged. Use the separate executor
8321253381f58742042aca0e404ba7c9960d8d20 for orchestration.

- [x] Exercise the six input waits, refusal of direct approval, independent
  review tied to the snapshot and ordered reports, observed Git fast-forward,
  refusal after report mutation and replay without repeated admission.
- [x] Lose a child settlement with missing, foreign and torn snapshots.
  Require four byte-stable passes, retained capacity and exactly one
  admission per call after recovery.
- [x] Run a real batch through release validation, a parent decision from
  BB, observed merge and cleanup. Keep the old adapter for prior journals.
  Archive workers only after acceptance and integration.
- [x] Next SDK batch: reproduce the remaining NoResult mismatch against
  the native 0.38 runner. Track the 60 unsupported scenarios independently.
  Require a versioned upstream diff, explicit refusal cases and rollback
  evidence before admitting any new format.

The [operator procedure](../tools/alula/development/standard/README.md)
distinguishes test doubles from live evidence. A successful batch alone
does not establish complete parity or a performance advantage.

## Admission input refusals on the standard executor

The first standard batch closed on 3bd3efc51c3fda2339138f201a9d65c2669ae938
with Continue / NextBatch. The next instance reached Implement from this
base. BB wakes the same integrator thread every 15 minutes. An owner
directory per accepted base prevents duplicate batches. An explicit
independent decision and an observed Git update remain mandatory.

- [x] Reproduce the 0.38 mismatch for missing and mistyped backlog and
  capacity. Both legacy APIs throw TypeError on the four inputs.
- [x] Add a separate structured profile for supported Admission input.
  Compare state, outcome, open requests, sends and ordered journal fields
  against native execution. Preserve valid answers and legacy exceptions.
- [x] Cover the installed package, browsers, negative controls and rollback.
  Credit only verified examples in the canon audit. Preserve older pins.
- [x] Require independent review, clean release confirmation and closure
  before selecting the next uncovered scenario.

## Echo 0.38 journal and recovery

Base 17dabdda091824f1f3fb5bf89b2fd471e41453ac. Admission finished
Continue / NextBatch after independent review and a clean release merge.
Two queue reads preserved the journal, events and snapshot.

- [x] Compare all four Echo traces with CLI 0.38.0, including journal order,
  message count, last content, immediate close and the final integer answer.
- [x] Restore at every boundary. Reject inconsistent checkpoints and ensure
  replay never re-emits a previously recorded journal entry.
- [x] Verify installed package, three browsers, rollback and old loader refusals.
  Submit the bundle and reports for independent review before merging.

Review retry after ba98481. The initial implementation matched one tree
and ran fixed transitions. Compile the two supported rows from the supplied
program, including bindings, ordered writes, journal and integer answer.
DoubleEcho changes names, journal code and stride. Compare both programs
to CLI 0.38, reject foreign checkpoints and catch a deliberately wrong count.
Keep the generated program outside the reference corpus totals.

## Variants 0.38

Base 5780cd8acb41f25df1349bc58a2b208a7291159a. Echo completed
Continue / NextBatch with a clean merge receipt and two stable queue reads.

- [x] Interpret typed agent responses, acceptance actions, retries,
  failures, explicit timeout and terminal results from the supplied tree.
- [x] Compare all five scenarios and a changed program to the native CLI.
  Test malformed answers, stale requests, damaged and foreign checkpoints.
- [x] Restore at every boundary, verify installed packages, rollback and
  three browser engines. Submit evidence before any merge.

## Variants deadlines and bounded history

Base e06558576f2f13ab915e1a3b78eeab2f8fb28903. Merge confirmed,
Continue / NextBatch observed twice without changes to the journal.

- [x] Compare logical time at deadline minus one, exactly due and plus one
  with native 0.38, including retry, restart and response ordering.
- [x] Preserve old checkpoints. Bound history at 4096 entries and reject
  entry 4097 atomically. Stale replies must not exhaust the history.
- [x] Repeat installed package, rollback, browser and release checks.

## Variants inbox and scheduling quantum

Base 11bcac75d89a017e7822a0c96b89d4661c6a1af3. Merge confirmed and
two stable queue reads after Continue / NextBatch.

- [x] Verify 15/16/17 queued events, deadline ordering and two pumps.
- [x] Exercise both feed/deliver races and restart on both native programs.
- [x] Select negative controls by suite kind, check old snapshots and
  verify rollback, browsers, installation and the full release gate.

## Variants accept and dispatch

Base 1e783ecac01ddd089f23e9da08357344e865ee08. Merge receipt confirmed,
Continue / NextBatch observed twice without repeating effects.

- [x] Compare acceptance, queued sends and cancellations against CLI 0.38.
- [x] Restart before and after dispatch, repeat dispatch and check stale
  replies on both programs. Keep external delivery responsibility explicit.
- [x] Verify checkpoint migration, browser and release checks before review.

## Retry 0.38

Base e77c07cc4ce25c6fa7665704fe4939402d5d059d. Merge confirmed and
two stable queue reads. No temporary workers.

- [x] Interpret Retry from the tree and compare all four official histories.
- [x] Check human gate rerun, failure filtering, refusal, bounded retry
  exhaustion in a changed native program, and recovery after every step.
- [x] Verify installed package, rollback, browsers and the full release gate.

## Keeper 0.38

Base a80feb3c6cf269d07e1c75fb693a064c8d93d590. Merge confirmed and
two stable queue reads. No temporary workers.

- [x] Interpret signal rows, ordered effects, threshold fork and guarded ends.
- [x] Compare three native histories and a changed program, including
  foreign signals before and after restart, terminal events and refusals.
- [x] Verify checkpoint rejection, installed packages, rollback and browsers.

## Verdict 0.38

Base ad7136e46885fb1a023aa6bc162a12213b66186b. Keeper closed with
two stable queue reads. No temporary workers.

- [x] Compile typed agent answers, refusal and string concatenation.
- [x] Compare the three histories and a changed program with CLI and restart.
- [x] Verify installed package, rollback, browsers and the full release gate.

## Lenses 0.38

Base 4ffb4bfc1c5761cf280429b1892e66937b802c71. Verdict closed with
two stable queue reads. No temporary workers.

- [x] Compile set appeals, ordered responses, failure and the length fork.
- [x] Compare three native histories, changed program and restart controls.
- [x] Verify installed package, rollback, browsers and the full release gate.

## Gate 0.38

Base 292c5f223dee78d29ccb4db72c82ccda4cec16df. Lenses closed with
two stable queue reads. No temporary workers.

- [x] Interpret common stop, cancellation, resume and guarded outcomes.
- [x] Check five histories, a changed program, stale replies and restart.
- [x] Verify installed package, rollback, browsers and the full release gate.

## Pausable 0.38

Base e89cc07b161c279691df70f9dea5e5e7b913a58c. Gate closed with
two stable queue reads. No temporary workers.

- [x] Interpret expanded Pause rows, optional values and guarded ends.
- [x] Verify native histories, changed program, controls and restart.
- [x] Verify installed package, rollback, browsers and the full release gate.

## Nested 0.38

Base 8bba5ffb41d646d49d5271cf8f6484d57d08bb7d. Pausable closed
with two stable queue reads. No temporary workers.

- [x] Execute one nested call with a typed result and separate queues.
- [x] Verify parent and child recovery, modified program and controls.
- [x] Verify installed package, rollback, browsers and the full release gate.

## Groups and Batch 0.38

Base 0b3f8dd9a9e833408b2f9dccfae28c74f0bc66f9. Nested closed with
two stable queue reads. No temporary workers.

- [x] Execute group calls, bounded dispatch, joins and Batch empty input.
- [x] Compare native histories and changed programs, restart both queues.
- [x] Verify installed package, rollback, browsers and the full release gate.

## Semantic validation and independent programs
Base d488ff387028f65734b51c98bdcf85fda788d6af. Both queue reads stable.

- [x] Replace normalized structure SHA admission with semantic validation
  of scope, types, bindings, reachable actions and parent/child contracts.
- [x] Compile independently authored programs with the pinned CLI, compare
  full observations after restart and reject invalid programs. Keep exact
  checkpoint identity separate from validation of executable semantics.

## Typed parent results and refusals
Base b860177f87183ef028a4458b990e532beb902f6e. Both queue reads stable.

- [x] Compile independent single-call machines with integer and boolean
  responses. Bind each result type to its supported expression.
- [x] Compare refusal, timeout, false, zero, pending reply and restart
  with native execution and check wrong answers and foreign checkpoints.

## Child result contracts
Base 1ad378ccf14305a6af511b15c8766ae9fdbb4351. Both queue reads stable.

- [x] Derive child result contracts from typed declarations and expressions.
  Validate parent imports, storage, projections and delivered values.
- [x] Compare independent machines with the native CLI, including restart,
  rejection of incompatible trees, false results and package rollback.

### Review correction for fcf7ad7
- [x] Check raw integer tokens and duplicate decoded keys before JSON
  conversion for Finding and CallOutput. Require atomic SDK rejection,
  replay rejection, native malformed-event controls and browser coverage.

## Group result contracts
Base 2fc1012ea977c98e0c6eececfec58c7276ed75c3. Both queue reads stable.

- [x] Validate typed member results, collection writes and completion order.
- [x] Compile independent programs and compare CLI observations, restart
  both queues, test type drift, browser replay and installed upgrades.

## Composite results
Base 8c1faa01ecfedd20a7b72af2e70ea8ae9b081330. Both queue reads stable.

- [x] Return complete child records and collect records in completion order.
- [x] Compare independent programs with CLI on restart, refusal, duplicate
  delivery, type mismatch and rollback across installed packages.

## Schema-driven group result expressions
Base 968d1652927daaf11c5bcffe8ef9adf7d24efdde. Both queue reads stable.

- [x] Check each constructed field against its declared type and actual reads.
- [x] Compile independent layouts, compare CLI results, reject malformed
  expressions, replay both queues and verify installed upgrades.

## Group summaries — §3 logic and ordering
Base 175b2dc25b73c26e884cab4a49b0171d5c27ec16. Both queue reads stable.

- [x] Check both operands of boolean operators and ordered integer
  comparisons. Exercise empty, tied and mixed outcomes against CLI.
- [x] Isolate the Dashboard mismatch as a named control and retain the
  strict SDK boundary through installation, browser replay and rollback.

## Group summaries — §3 signed arithmetic
Base c0813fad3e2b810478dd8f63f142b1c320b4b4f8. Both queue reads stable.

- [x] Validate signed bounds at every arithmetic node before starting work.
  Reject potential zero denominators and unsafe intermediate values.
- [x] Exercise negative quotients, remainders and computed divisors on
  independent programs, CLI, replay, browsers and installed rollback.

## Group summaries — §3 conditional expressions
Base 4ea00937768abed190a4e827d2099a47a714c7a0. Both queue reads stable.

- [x] Validate both branches, evaluate only the selected branch and
  narrow bounds only under matching integer guards.
- [x] Check empty and mixed groups, unsafe guards, canonical CLI outcomes,
  restart, installed rollback and browser parity.

## Group summaries — §3 expression blocks
Base b11c4758e738d117d9373de1fd2dc9a62742f6bb. Both queue reads stable.

- [x] Validate ordered local bindings and isolate nested scopes and guard facts.
- [x] Exercise independent programs with CLI, invalid references, replay,
  browsers and installed upgrade and rollback.

## Group summaries — integer bounds
Base 7c0e0b086e506fa23581383f0ad335db8d2f9da2. Both queue reads stable.

- [x] Check integer min/max, strict operands, safe divisors and arithmetic bounds.
- [x] Compare four independent formulas with native 0.38, replay, browsers and installed rollback.

## Group summaries — scalar list operations
Base e19d570c09cc205d89199a93385c00e7400c2e0a. Both queue reads stable.

- [x] Validate typed callbacks, capture, order, empty lists and pipeline semantics.
- [x] Compare native programs, negative controls, recovery, browsers and installed rollback.

## Group summaries — ordered folds
Base aa65c4e7979a8f134dbe644af147f908c4dcda0e. Both queue reads stable.

- [x] Check integer accumulation across all iterations, boolean order and empty seeds.
- [x] Compare four independent programs, refusals, recovery, browsers and installed rollback.

## Group summaries — first match and presence
Base 1c7f7877bcf3e1aa6f4fcf9ad1db41b92f2d3b32. Both queue reads stable.

- [x] Check typed first_where, has and guarded require, including false, zero and empty text.
- [x] Compare native programs, invalid guards, recovery, browsers and installed rollback.

## Group summaries — optional scalar fields
Base 6f5486e1a3db3b1f5e8a9309111ac5a5244b51cd. Both queue reads stable.

- [x] Verify native encoding for absent and present scalar fields, including false, empty text and zero.
- [x] Check independent programs, schema errors, replay, browser parity and installed rollback.

## Group summaries — list presence
Base bcbd0c90086ed3748ac361a717cd9df0db63d391. Both queue reads stable.

- [x] Distinguish an absent list, a present empty list and missing scalar elements.
- [x] Compare four independent programs, schema errors, replay, browser parity and installed rollback.

## Group summaries — explicit optional layers (AL-154 and AL-156)
Base b3412d95a00859e4fecca483a94cb9871cce52d2. Both queue reads stable.

- [x] Distinguish none, present none and nested values in fields and mapped elements.
- [x] Compare native programs, invalid constructors, replay, browsers and installed rollback.

## Group summaries — lazy coalescing
Base 0c63d68b5e96442a7d0735dc3cf8a59b8a07c080. Both queue reads stable.

- [x] Check typed defaults, right association, single-layer unwrapping and short circuit.
- [x] Compare native programs, invalid operands, replay, browsers and installed rollback.

## Group summaries — strict optional equality (AL-154)
Base 8e4d78cd1bea3a64796e6f063f2592e45ffbecae. Both queue reads stable.

- [x] Compare typed options, none and present none without implicit lifting or ordering.
- [x] Verify guarded extraction, native parity, invalid operands, replay, browsers and rollback.

## Group summaries — scalar sequences (AL-105)
Base a8d29b2c4cbf183b6a8e42ee94f014d85960b18a. Both queue reads stable.

- [x] Validate typed list literals and equality with ordered, repeated and empty items.
- [x] Verify native programs, invalid operands, replay, browsers and installed rollback.

## Group summaries — two-level scalar lists
Base 62229fddeeb76d8da7ccfe42c67acbbdc63bbcce. Both queue reads stable.

- [x] Validate typed rows, empty rows and outer lists, unequal widths, repeated values and order.
- [x] Compare native programs, invalid nesting, replay, browsers and installed rollback.

## Group summaries — row callbacks
Base 053937f48b6f35e6e62d5a888a4602eec46c00af. Both queue reads stable.

- [x] Check row-local traversal and reject unrelated inner sources and deeper callbacks.
- [x] Verify native programs, malformed callbacks, replay, browsers and installed rollback.

## Group summaries — first matching row
Base 0693a8645b5b636d13e57108a7e2083b810520b9. Both queue reads stable.

- [x] Distinguish missing and present empty rows, validate optional list defaults and guards.
- [x] Cross-check four native machines, invalid expressions, replay, browsers and installed rollback.

## Group summaries — reducing rows
Base d485aa34791b6661b87e135b7bd20c7e1fe660ac. Both queue reads stable.

- [x] Bound integer accumulation by outer literal size, keep row-local traversal and boolean seeds.
- [x] Check empty reductions, unsafe prefixes, replay, four native programs, browsers and rollback.

## Group summaries — comparing optional rows
Base 8906ec44526bbf6b3d141b7353524ea63e876eec. Both queue reads stable.

- [x] Compare tagged rows and absence, reject ambiguous, mixed and unguarded inputs.
- [x] Check order, empty rows, four native programs, replay, browsers and installed rollback.

## Group summaries — contextual empty lists
Base db8c0d1031a9d69def3d58d4810270cff7ed0bb1. Both queue reads stable.

- [x] Resolve empty lists only from a typed context and reject mismatched or ambiguous elements.
- [x] Check empty and absent values, four native programs, replay, browsers and installed rollback.

## Group summaries — optional list items
Base de24baed1756b0695d80078aaa912185fe9e6fc2. Both queue reads stable.

- [x] Check each literal item against its declared optional scalar type and tag depth.
- [x] Verify missing and present values, malformed tags, replay, four native programs, browsers and rollback.

## Group summaries — traversing optional items
Base e8ef909a0ca93b1074381396a751be527fa325c7. Both queue reads stable.

- [x] Infer homogeneous typed optional scalar lists for map, filter, count and first_where.
- [x] Distinguish no match from a matched absence, check guards, replay, native programs, browsers and rollback.

## Group summaries — reducing optional items
Base 1a30c858815003171d62545f412db30592c99d81. Both queue reads stable.

- [x] Verify any, all, integer and boolean fold on optional scalar lists, including empty inputs.
- [x] Reject unguarded access and unsafe accumulators. Verify native results, replay, browsers and rollback.

## Group summaries — independent optional layer guards
Base d75d5bc51ee7b95903be367453c2885bf899780a. Both queue reads stable.

- [x] Validate each require against its own presence proof for two optional scalar layers.
- [x] Check absence at both levels, false, zero, unsafe extraction, native results, replay, browsers and rollback.

## Group summaries — intermediate optional map results
Base 560a44ee4100becc83e9e64472311f74dacea0fc. Both queue reads stable.

- [x] Infer a single optional scalar layer from typed map bodies before map, filter, count and first_where.
- [x] Check row-local searches, guarded extraction, absent matches, native programs, replay, browsers and rollback.

## Group summaries — equality of optional lists
Base 3be12c13523469995d9da8a31524a6cdeeff86c9. Both queue reads stable.

- [x] Compare homogeneous lists of optional scalars in order, preserving tags, length and empty context.
- [x] Check missing versus false, reversed order, mismatched types, native programs, replay, browsers and rollback.

## Group summaries — concatenating lists
Base 12ff013db510258add757253d62e3d0889856921. Both queue reads stable.

- [x] Check typed list addition, empty operands and downstream operations without implicit string conversion.
- [x] Reject mismatched elements and unsafe expansion, verify native results, replay, browsers and rollback.

## Group summaries — joining rows and optional items
Base 87bb74d46d61747de3d515e527f0854e404f8d82. Both queue reads stable.

- [x] Join typed rows and lists of optional scalars, preserving row boundaries, order and tags.
- [x] Test type and depth mismatches, empty operands, native programs, replay, browsers and rollback.

## Group summaries — integer list bounds
Base 20a8603ef7142acfa2dd7e69e3e51ca1cb2ec813. Both queue reads stable.

- [x] Propagate integer ranges and size bounds through literals, map, filter and addition for safe folds.
- [x] Check every prefix, unsafe arithmetic, native programs, replay, browsers and installed rollback.

## Group summaries — conditional list sizes
Base 5fc19c5c65123644593e6db0db6a719a4f528b40. Both queue reads stable.

- [x] Track lower and upper sizes through literal lists, map, filter, addition and conditional branches.
- [x] Validate bounded count, division and fold with native programs, unsafe controls, replay, browsers and rollback.

## Group summaries — bounds inside rows
Base de09d3fd6246409ed93740ad05036b466387b9f8. Both queue reads stable.

- [x] Track inner sizes and integer ranges across row literals, branches, joins and nested callbacks.
- [x] Check empty inner filters, division, overflow, replay, native programs, browsers and installed rollback.

## Group summaries — final integer fold bounds
Base 61ee8b387690b2dcacb673116006def5d82d68ea. Both queue reads stable.

- [x] Distinguish the final interval from prefix safety for addition and subtraction with signed contributions.
- [x] Test empty filters, zero crossing, overflow, branches, rows, CLI parity, replay, browsers and installed rollback.

## §3 — timers, external replies and staged effects
Base 0e7ee897439b0e6cd47b79239f4f179225d3c0c2. Both queue reads stable.

- [x] Compare both Variants programs with CLI at deadline −1/0/+1, duplicate replies, retry, cancellation and repeated restarts around dispatch.
- [x] Exercise process loss around receiver commit, rollback, scoped deduplication and a broken receiver. Separate SDK and host guarantees in the gap matrix.

## §3 — concurrent TimerEffects writers
Base 22181fd02232626e41df8e1b91f3f4f5747f352f. Both queue reads stable.

- [x] Race independent installed SDK consumers on the same saved revision. Reopen after repeated receiver and sender commits.
- [x] Verify conflict isolation, stale replay, outgoing retry and duplicate inbox recovery. Prove the checks detect missing host safeguards.

## §3 — first receipt and retention
Base 0959b47e225ed5e4c19fdc215c0080a1a130ba76. Both queue reads stable.

- [x] Race different first payloads and recover both winner orders after a committed receiver crash.
- [x] Check expiry −1/0/+1, delayed writers, independent instance keys and replay after pruning. Separate receiver policy from SDK time.

## §3 — bounded receipt window
Base 9cc8b8067f3ecd552c72b7ece6af93bd871352e0. Both queue reads stable.

- [x] Keep a contiguous receiver sequence and three recent answers per provisioned instance. Reject gaps and retired sends.
- [x] Compare retry chains with CLI, restart across pruning commits, race delayed and live writers, and demonstrate failures without the sequence fence or gap check.

## §3 — explicit decisions for unsent requests
Base f2c700819a68d0633f15aca010d96932b81fbf6f. Both queue reads stable.

- [x] Replay supersession and cancellation before dispatch on two programs. Never infer a skip from a missing number.
- [x] Race a send against retirement, test both commit orders, crash around retirement, stale replay and invalid evidence.

## §3 — reconcile cancellation with a prior send
Base 13c0282c600f937dbe696ad56bd6563136a1c588. Both queue reads stable.

- [x] Resolve a cancellation against committed sends and skips. Refuse missing, conflicting and retired evidence without acknowledging the sender.
- [x] Check repeated receiver crashes, competing compensators, rollback and lost acknowledgments. Distinguish CLI observations from host compensation.

## §3 — bounded selection in group summaries
Base ea055ec70896ebc41dfe4a21021436d389e3c6a1. Both queue reads stable.

- [x] Preserve integer and row bounds for first_where through guarded require and typed fallback. Check both fallback and match.
- [x] Exercise independent programs, unsafe branches, replay, CLI, browsers and rollback.

## §3 — predicate bounds for search and filtering
Base a7b90b5ab56b6fa2ed7041de4019e2beea82ae64. Both queue reads stable.

- [x] Refine matched integer values and retained row lengths on guaranteed predicate edges. Keep filtered collections potentially empty.
- [x] Verify independent programs, unsafe alternatives, changed conditions, CLI, browser replay and installed rollback.

## §3 — alternative predicate bounds
Base 8a95034d2b2597ade0d44d125bd2ef40dfce899c. Both queue reads stable.

- [x] Join ranges from alternative predicates without carrying facts between siblings. Handle negation, conjunction and excluded endpoints.
- [x] Compare independent machines with CLI and browsers, reject unsafe alternatives and verify upgrade and rollback.

## Nonzero 0.38

Base 2b1e1fb6c093e44cf745109a8b76119c10d7baf4. Both queue reads stable.

- [x] Preserve zero exclusion across signed alternatives, search fallback and filter. Bound division and remainder separately.
- [x] Reclassify the safe ±1 conditional against CLI and retain an unsafe branch with zero. Exercise overflow and loss of facts after arithmetic.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Gaps 0.38

Base a5f053485bf9c90bd06df8e1c7900bbadec01749. Both queue reads stable.

- [x] Preserve internal exclusions through integer arithmetic with bounded widening.
- [x] Exercise translated divisors, two roots, branch order, fallback identity, overflow and widening with independent 0.38 machines.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Repeated 0.38

Base f1e3594b5cd9d818ae2c448cd597978cbdd760c1. Both queue reads stable.

- [x] Infer differences, squares, quotients and remainders for identical operands after validating both inputs.
- [x] Check both square limits, zero, unsafe intermediates, changed operands, native replay and checkpoint identity.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Offset 0.38

Base b09dc34e91c40b1e8c20c6fabf355a46ab2deeea. Both queue reads stable.

- [x] Compare integer expressions with a common base and signed literal shifts after checking both intermediates.
- [x] Exercise reversed subtraction, multi-step shifts, independent bases, zero and overflow, CLI replay and changed checkpoint identity.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Affine 0.38

Base 5de56a904cff87040e774ee3d46c0607a28838a2. Both queue reads stable.

- [x] Compare integer expressions with a common base, literal factors and shifts after validating the original operations.
- [x] Exercise reversed subtraction, negative and zero factors, nested scaling, bounded coefficient growth, overflow and changed checkpoints.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Linear 0.38

Base 096f1448383a3947f31ea50778e0ed1ef85e70f4. Both queue reads stable.

- [x] Check cancellation across multiple integer terms and commuted products after validating the original operations.
- [x] Exercise lost terms, signs, changed coefficients, overflow, zero divisors, exhausted analysis budget and checkpoint identity.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Quadratic 0.38

Base 6aed977f2f4567342cace03342b13118f989113f. Both queue reads stable.

- [x] Check bounded products of sums, differences of squares, cross terms and signed products.
- [x] Exercise lost terms, signs, overflow, zero divisors, the 64/65 product boundary, CLI replay and changed checkpoint identity.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Dependent 0.38

Base df9e8197d9b01893e7c7f14ad97715fae936e682. Both queue reads stable.

- [x] Reproduce the conservative refusal on the previous SDK. Check both factor orders for 94906265 and 94906266 over all integers from -4 through 4.
- [x] Verify signed slopes, interior vertices, gaps, unrelated bases, safe skewed products, changed checkpoints and native replay.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Roots 0.38

Base d5c9e75be862890ff02d3b9c6cee386ff2adddba. Both queue reads stable.

- [x] Separate integer roots from changes of sign between integers for dependent products and quotients.
- [x] Check reachable endpoints, filtered gaps, signed truncation, changed poles, CLI replay and exhaustive bounds over 64 coefficient combinations.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Divisor 0.38

Base ee6e4a9fbf328efa80a880cad0432dfe322c48a4. Both queue reads stable.

- [x] Reproduce the RootRatio refusal with a constant numerator. Compare changed trees and checkpoints against CLI.
- [x] Exercise independent dividends, signed remainder, overflow, nested zero, endpoints and 42 signed coefficient combinations.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Residues 0.38

Base 3781f1a46a277f6efbea2ebda7e58ddcfcb60f34. Both queue reads stable.

- [x] Check nonlinear integer divisors with bounded residue enumeration after validating every intermediate.
- [x] Exercise square offsets, consecutive integers, two independent inputs, opaque quotient and remainder, reachable zeros, conservative refusal, CLI replay and changed checkpoint identity.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Discriminant 0.38

Base 2f08ad2d12be7e4383d152ee3c17c2f2b546c9f4. Both queue reads stable.

- [x] Reproduce all eight RootRatio refusals on the base. Check division and remainder for both linear signs and both divisor signs after restart against CLI.
- [x] Check fractional, integral and double roots, negative coefficients, large discriminants, unrelated inputs and intermediate overflow.
- [x] Independent acceptance of CLI, installed package, browsers and adjacent rollback.

## Domain 0.38

Base 07f53a6417db00f4c09867940562fcc676533b17. Two stable queue reads after merge.

- [x] Reproduce four conservative refusals and compare independent programs with CLI across restarts.
- [x] Check filtered gaps, exterior roots and reachable roots against direct enumeration.
- [x] Independent acceptance of installed archives, browsers, CLI and rollback.

## Finite 0.38

Base 747c076647734171d26c8c901078e4870655896e. Two stable queue reads after merge.

- [x] Reproduce conservative refusals for cubic, quartic and two-input divisors.
- [x] Check direct enumeration, correlated subexpressions, reachable zeros and the 256-combination budget.
- [x] Independent acceptance of CLI traces, package, browsers and adjacent rollback.
- [x] Preserve two timed out attempts. Allow 480 seconds for source, package and browser suites, including up to 420 seconds for the installed tests.

## Product 0.38

Base 1ddbcfcc6070133f36a8a818519c419dd61e9a79. Resumed after Finite acceptance.

- [x] Reproduce conservative refusals and verify three and four inputs across restarts against native 0.38.
- [x] Compare 244 target values against direct enumeration. Check a modular proof beyond the finite budget and refuse reachable zeros.
- [x] Independent acceptance of CLI traces, package, browsers and adjacent rollback.

## Truncate 0.38

Base 4210a9f687ba76c7d622180f451351240df0696c. Product completed with two stable queue reads.

- [x] Reproduce four refusals and check signed quotients and remainders against CLI across restarts.
- [x] Check 544 targets with signed divisors, reject zero intermediates and derive the Product remainder from the same input.
- [x] Independent acceptance of CLI traces, package, browsers and adjacent rollback.

## Integers 0.38 and parity roadmap

Base a8d1a9b4883bfd6bd127d79ca61b9f35f0fe015f. Continue from the accepted Truncate batch.

- [x] Interpret integer literals, signal bindings, arithmetic, ordering and results in the local interpreter without machine-specific branches.
- [x] Generate 170 signed histories and exercise arithmetic failure before commit, checkpoint isolation and recovery.
- [x] Independent acceptance with pinned 0.38, isolated 0.39 RC (format 0.38), installed pair and three browsers.
- [ ] Extend the shared evaluator to composite data and built-ins with differential programs.
- [ ] Close event protocol, journal and value codec gaps with native replay and failure coverage.
- [ ] Run differential compatibility checks on every candidate compiler before any pin change.

## Vectors 0.38

Base 367cdb4616bfc0e9e5acb3d8ae8abc55e376e470. Integers completed with two stable reads.

- [x] Interpret flat scalar lists, typed equality, concatenation, length and integer min/max.
- [x] Compare 108 histories against native expectations, including empty inputs, signed integers, order, duplicates and two restarts.
- [x] Test isolation of records and answers, malformed trees and atomic refusal at the local list limit.
- [x] Independent acceptance with installed archives, browsers, pinned 0.38 and published 0.39.0 (format 0.38).
- [x] Record the previously verified public v0.39.0 tag in the reviewed inventory after reproducing the live new-tag refusal. The peeled SHA matches the isolated source archive used for Integers. Test missing and moved 0.39, annotated tags and unknown 0.40. Keep the 0.38 machine format and five strict CLI pins.

## Callbacks 0.38

Base f3ba1bd50ae70fed2844a79015f239dad631f538. Vectors completed with two stable reads.

- [x] Compile typed list callbacks and ordered folds with scoped bindings.
- [x] Exercise empty lists, predicate short circuit, overflow rollback and foreign checkpoints.
- [x] Compare 108 histories on Totals, Tokens and Poll with pinned CLI 0.38.
- [x] Independent acceptance with public CLI 0.39, three browsers and installed archive rollback.

## Ranges 0.38

Base ec57a433368a3ffd0276f283f0cada24926301fa. Callbacks completed with two stable reads.

- [x] Interpret half-open and inclusive integer ranges including empty and reversed bounds.
- [x] Check callback chains, size limits, overflow and atomic failure across restarts.
- [ ] Compare independent machines with both CLIs, browsers and installed archive rollback.
