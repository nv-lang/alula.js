# Alula.js

A browser and Node.js interpreter for compiled Alula machine/2 JSON.
The named decision profile runs ordered enum rules for interactive applications.
The session profile handles local signals and state transitions.
Supported machine/2 versions by entry point

| Entry point | Versions |
| --- | --- |
| Typed Kanban `load` and `start` | 0.34, 0.36, 0.37, 0.38 |
| Named decisions `loadDecision` | 0.34, 0.35, 0.36, 0.37, 0.38 |
| Admission start observations `loadAdmission` | 0.38, revision 1 |
| Local signals `loadSession` | 0.34, 0.36, 0.37, 0.38 |
| Automatic operations `loadOperation` | 0.38 |
| Single and group calls `await loadNested` | 0.38, revision 1 |
| Expanded Pause library `loadPausable` | 0.38, revision 1 |
| Interruptible agent turn `loadGate` | 0.38, revision 1 |
| Group of agents `loadLenses` | 0.38, revision 1 |
| Typed verdict `loadVerdict` | 0.38, revision 1 |
| Gatekeeper signals `loadKeeper` | 0.38, revision 1 |
| Agent retry and review `loadRetry` | 0.38, revision 1 |
| Agent responses `loadVariants` | 0.38, one agent appeal, revision 1 |
| Echo `loadEcho` | 0.38, typed signal loop, revision 1 |
| ChatSession `loadChat` | 0.38 |
| Stateful local tables `loadLocal` | 0.38 |

These are restricted profiles. Unsupported constructs fail at load time.
For named decisions, sessions and local tables, `describe()` reports the tree version.
Use that exact version in `assertContract`. To resume a checkpoint, retain
the original tree. Recompile sources with the new CLI and start a fresh
session when changing versions. Editing a version header alone cannot
migrate source syntax or preserve checkpoint identity.
No DOM, network, source evaluation or implicit host actions in the interpreter.

The root entry point exports `loadDecision`, `load` and `start`. Keep the
last two for the typed Kanban profile. For a local install, run `npm pack`
then install the resulting archive in the consumer. No publication is needed.
For native browser modules, serve the contents of `src/` together and
import the relative modules `./index.mjs`, `./session.mjs`, `./local.mjs`, `./operation.mjs` and `./contract.mjs` as needed.

See the [SDK convention](CONVENTION.md) for format changes and rollback.
For component lifecycle and writes, see [NovaUI integration](#novaui-integration).

## ChatSession

Use the compiled tree in `test/chat/chat.alula.json`. The host supplies
events and elapsed time. The SDK models dispatch in memory.

```js
import {loadChat} from 'alula/chat'

const factory = loadChat(tree)
const chat = factory.create({startAt: 1000})
chat.accept({kind: 'signal', name: 'user_message', input: 'Hello'})
const saved = JSON.stringify(chat.checkpoint())
const resumed = factory.restore(JSON.parse(saved))
resumed.dispatch()
console.log(resumed.snapshot().sent) // ['agent-1']
```

`accept` leaves effects queued. `dispatch` processes the queue. Use
`deliver` to queue a reply, `advance` to move the clock in milliseconds
and `pump` to process waiting events. `feed` combines these steps for
immediate handling of a single event. Restore only trusted snapshots
of the same tree. A send receipt describes the simulated host. A real
service needs its own durable delivery and deduplication mechanism.

## Automatic operations

Use the compiled 0.38 Calc example from `test/operations/calc.alula.json`.

```js
import {loadOperation} from 'alula/operation'

const calc = loadOperation(calcTree)
const run = calc.create({startAt: 1000, params: {'calc.step': 2}})
const step = run.feed({kind: 'start', input: {start: 0, label: 'abc'}})
// step.outcome === 'answer:4', step.data.table.k === 4
// step.journal lists started, stepped and reached_limit in order.
```

Each instance runs once. Project overrides use declared keys. Time defaults
to zero. A named signal before start is ignored and journaled. A later feed
after termination returns an empty journal. `snapshot()` copies the latest
step. Journal entries are data for the host. There is no effect dispatch,
checkpoint, `describe()` or contract API for this profile.

Pass safe integer Numbers or signed 64-bit BigInts. Results outside the safe
range stay BigInts in data and decimal text in outcomes. Use a lossless parser
and serializer for those values. Ordinary JSON.parse can lose precision.
Unsupported trees and unsafe JS values throw TypeError. Invalid start fields
and machine faults instead produce `refusal:NoResult` with a journal.
See [profile O](docs/canon.md) for limits.

## Stateful local tables

Use `loadLocal` from `alula/local` for explicitly versioned 0.38 machines
with signals and automatic forks. The [coverage matrix](docs/canon.md)
lists the exact boundaries. Existing loaders keep their previous limits.

```js
import {loadLocal} from 'alula/local'

// Compile examples/admission/flags.alula.md with Alula 0.38.0.
const machine = loadLocal(flagsTree)
const run = machine.create()
run.transition('work_waiting')
const saved = JSON.stringify(run.checkpoint())
const restored = machine.resume(JSON.parse(saved))
restored.transition('slot_available')
const {path, snapshot} = restored.transition('decide')
// path = [{state:'Collect',row:3}, {state:'Choose',row:3}]
// snapshot.answer = {$variant:'Plan',name:'Reserve'}
```

This example is intentionally a counterexample. Two observations collected
at different times do not guarantee that a slot and work were available
together. The host still needs to check its current revision before acting.

Pass named signal fields as one record, for example
`run.transition('drop', {card:'7'})` on Move. Omit the record for a
fieldless signal. A known signal without a matching row returns
`status: 'ignored'` and an empty path. A malformed or unknown signal throws
before any change. An applied step follows all immediate forks and returns
the selected rows in order. Checkpoints use `alula/local/1` and cannot be
exchanged with `alula/session/1`, even for the same tree. Keep the original
SDK, tree and record for rollback.

The local interpreter also supports [safe integer expressions](docs/canon.md#local-integer-expressions).
For example, Ledger accumulates signed amounts, then uses a fork to select
division, remainder or a zero answer. An invalid arithmetic step leaves
the previous checkpoint intact. Older SDKs can reject integer trees even
when both packages have the same development version.

[Local scalar lists](docs/canon.md#local-scalar-lists) support `[]int`, `[]str` and `[]bool`.
For example, Scores appends `run.transition('add', {values:[4,7]})` to its
list and branches on the length at finish. The SDK limits each list to
65,536 elements. A rejected update leaves the last checkpoint intact.
Local machines also support map, filter, count, any, all and left fold on these lists.
For example, Totals folds [1,2] from 7 with s*2+v to get 32. Reversing the input gives 33.
See [callback limits](docs/canon.md#local-list-callbacks).


[Integer ranges](docs/canon.md#local-integer-ranges) produce at most 10,000 elements.
For example, `-1..1` yields [-1,0] and `-1..=1` also includes 1.

## Verification

Use Node 24 and npm. Set all five executables for the native comparisons.

```sh
export ALULA_CLI=/path/to/alula-0.34.1
export ALULA_CLI_035=/path/to/alula-0.35.0
export ALULA_CLI_036=/path/to/alula-0.36.0
export ALULA_CLI_037=/path/to/alula-0.37.0
export ALULA_CLI_038=/path/to/alula-0.38.0
node --test
npm run verify:package
```

The package check compares two offline builds and tests the installed
archive through its public exports. Missing executables and skipped
tests fail the package check.

### Single and group calls

```js
import { loadNested } from 'alula/nested'
const factory = await loadNested({parent:callerTree, child:calleeTree})
const call = factory.create({startAt:1000})
call.step({do:'feed',event:{kind:'start',request:'root-1',input:{task:'hello'}}})
call.step({do:'feed',on:'callee-1',event:{kind:'answer',request:'agent-1',input:'hi'}})
const back = factory.restore(JSON.parse(JSON.stringify(call.checkpoint())))
back.step({do:'pump'}).parent.outcome // answer:hi
```

The async loader checks a restricted 0.38 pair in memory. It validates the
child interface, scope, typed expressions, Pause expansion, response rows,
journal arguments, queue counters, joins and output guards. Both complete
trees identify the checkpoint. A change to either tree requires a new run.

The independent IndexCard and Caption programs in `test/independent/`
illustrate a single request. Caption adds two to a count of six and returns
a CallOutput. IndexCard combines its text and score into `blue8`. Rating
returns the integer score. Consent compares the answer to a string literal
and returns a boolean. The step view encodes zero as `answer:0` and false
as `answer:false`. A refusal has its own `refusal:CODE` outcome. Group
calls support a bounded queue with a list or count result. The child
interface and supported control flow remain restricted to this profile.

Single and group calls accept a child result declared as `str`, `bool`, `int` or one
flat record with `str`, `bool` and `int>=0` fields. Single callers can return
the entire record. Groups collect scalars, selected fields, whole records
or member names in completion order. Dossiers returns a list of Finding
records. Archive wraps this list in a Portfolio with the names of failed
members and the number of successes. Survey wraps boolean answers in
the same layout. Group summaries check each field by name against the
declared record. Expressions can read the success and failure lists, use
scalar literals, length, signed integer arithmetic, equality and inequality, integer ordering
(`<`, `<=`, `>`, `>=`), boolean not, and, or, text and two-string concat.
The loader checks the exact read set in data declaration order. It rejects
a boolean field initialized with an integer sum even when CLI 0.38.0 accepts
that Dashboard mutation.

Both branches of `if` must have the same type. The loader checks both
branches, and execution evaluates only the selected branch. The right
operand of `and` or `or` is evaluated only when needed. A comparison with
zero can narrow the range of the exact expression tested, only where the
comparison guarantees that range. For example, Turnout returns zero on an
empty panel and divides by the panel size on the other branch. Group result fields also support ordered local bindings. Each initializer runs once in its enclosing scope. A name can be reused in separate fields, but cannot hide an active local or machine datum. Locals never enter saved machine data. Integer min and max take two safe integer expressions. For example, max(1, length(votes)) is a safe divisor even for an empty group. Both operands must be safe before the call. Group summaries support any, all, count, filter and map over lists of booleans, strings and safe integers. On an empty list, any returns false and all returns true. Pipelines preserve input order. Group summaries accept homogeneous bool, int and str list literals. Equality checks element order and repetition. A two-level list such as `[][]int` may contain rows of different lengths. Empty rows are supported directly in a typed output literal. An empty outer literal requires a declared list field or a typed comparison peer. Third-level lists remain outside this profile. On a list of rows, `first_where` returns the first matching row. An empty match is present, so `??` supplies its typed fallback only when no row matches. Use `has` before `require` on the same optional row. With two optional scalar layers, each `require` needs a separate presence check. For example, `has(hit) && has(require(hit))` checks both layers while keeping false and zero distinct from absence. An intermediate `map` can produce a list of optional scalars when its body has a known type, for example a `first_where` lookup within each row. A bare `none` cannot establish that type. Group results can concatenate matching lists of scalars, rows or optional scalars with `+`. The operation preserves row boundaries and optional tags. One empty operand takes its type from the other. At least one operand must be a list literal or an original group collection. Concatenation inside a callback is outside this profile. Lists of optional scalars compare in order when both sides have the same inferred type. Use a typed empty result rather than a bare `[]` in these comparisons. For traversal, a nonempty list of uniformly typed optional scalars supports `map`, `filter`, `count`, `first_where`, `any`, `all` and boolean or bounded integer `fold`. A search that matches an absent element returns `?none`. A search without a match returns `none`. A group result can contain a literal list of optional scalars. Each item takes its type from the field. With two optional layers, `none`, `?none` and `?(?0)` remain distinct after restart. An empty list can take its type from a declared list result, including conditional branches, rows and optional lists. The fallback in `hit ?? []` takes its element type from the optional list on the left. Group summaries compare explicitly tagged rows of the same scalar element type in order. A present empty row differs from `none`. Bare rows never acquire a tag through equality. Group summaries compare optional scalars of equal type and depth with `==` or `!=`. A comparison with `none` can guard extraction on the branch that proves presence. Compare `hit == ?false` for a present false value. Comparing `hit == false` is rejected. In group results, `hit ?? fallback` evaluates the fallback only for absence. A present value loses exactly one optional layer, including a present absence. Both operands must type-check. Integer matches use conservative safe-integer bounds. Use has(hit) to test presence and require(hit) only on a path that proves presence for that same expression. False, zero and empty text are present values. Group summary fields of type `?bool`, `?int` or `?str` accept a matching search result, a matching scalar expression or an explicit `none`. Every declared field must be supplied. For scalar T, `?[]T` permits an absent list and `[]?T` permits missing items. For example, `null`, `{"$some":[]}` and `[null]` mean absent list, present empty list and one missing item respectively. For a nested scalar field write `? ?bool` in Markdown (`??bool` in JSON). The explicit constructor `?none` denotes a present absence, encoded as `{"$some":null}`. The result encodes absence as `null` and wraps a present value once, for example `{"$some":false}`. Ordered fold returns its seed on an empty list. A fold over rows can combine boolean tests or add and subtract integer contributions such as row lengths. The checker uses integer comparisons in `filter` and `first_where` to narrow the range of retained integers and row lengths. For example, filtering with `n > 0` makes each retained number a safe divisor. Alternatives such as `n == 1 || n >= 3` also prove a positive divisor. The result list can still be empty. When a search succeeds, `first_where` preserves known integer ranges and row lengths. A guarded `require` can use those bounds. A fallback must be safe for both a hit and a miss. For example, dividing by a selected positive integer with a positive default is allowed, but a zero default is rejected. Integer folds check every intermediate sum or difference for overflow. The final result also accounts for the minimum number of terms. For example, summing positive integers from a nonempty row gives a safe divisor, but filtering the row can remove that guarantee. For two-dimensional scalar lists, the checker keeps separate bounds on row lengths and integer entries. Joining grids adds their row counts, while each row retains the range of possible lengths from either grid. A filter may empty a row, so division by its length requires a guard. The checker tracks integer element ranges and minimum and maximum list lengths through literals, map, filter, list addition and conditional branches. A filter can remove every element. A count ranges from zero to the maximum input length. Division by length requires a nonzero bound or a guard. Unknown lengths use the JavaScript array limit. Every intermediate sum must stay within the safe integer range, even if later terms could cancel it. Boolean accumulators accept boolean expressions. Integer steps must add or subtract a delta independent of the accumulator. The SDK checks all prefixes up to the array length limit, so it can reject a formula that is safe only for small groups. Callbacks can read outer bindings without shadowing them. On two-level lists, map, filter, count, any and all can process each row. An inner traversal must use the current row directly. Only a direct map or filter on that row can return a list from the outer map.

Summaries support unary minus and `+`, `-`, `*`, `/`, `%`. Integer division
truncates toward zero. Remainders follow the dividend sign. Before starting
work the SDK checks each intermediate against the safe JS integer range
and requires divisor bounds to exclude zero. It treats collection lengths
independently, so a safe expression with correlated operands may be
refused. These load-time checks cover a subset of native int semantics.

Failures contribute to completion without adding a result. For example,
Ballots preserves a false vote, and Weights preserves a zero.
The original `CallOutput` name retains its exact schema. The child
can return the agent text, compare it with a string literal, or produce a
nonnegative safe integer from a literal or count plus a constant. For
example, Inspect returns a Finding with ready, points and detail. Permit
reads its ready field. A delivery carries a string directly for str and
JSON text for other types (canonical decimal for integers). Records use `$record` and `fields`. The loader
checks the import and each field access before the first request.
Record integer fields require integer tokens in the safe range. Fractional
and exponent forms and duplicate decoded keys fail before enqueueing,
including during replay. Numeric text inside a string remains text. In
the 0.38 CLI the malformed examples reach pump, log event_malformed
and consume the request. The SDK throws TypeError and leaves it open.

Use accept for the initial commit before dispatch. A parent restart step
requeues an open request with its original ID. Dispatch reuses the child
and can return its saved result again. Pump consumes up to 16 queued
responses. Advance the child clock with an advance step followed by pump.
Plain restore replays up to 4096 commands in memory and preserves the
last observations. Store the joint checkpoint in trusted storage. The
host owns external delivery, authorization and durable deduplication.
Recursive calls and arbitrary library expansions are outside this profile.

For fan, use a unique list of ASCII member names beginning with a letter
and containing only letters, digits, underscores or hyphens. Batch uses
the same restriction. The parent starts at most the configured number of
children. A completed child frees a slot when the parent consumes its
response. The joint checkpoint covers queued sends and incoming replies.

```js
const group = await loadNested({parent:fanTree, child:calleeTree})
const m = group.create({params:{'проект.предел':2}})
m.step({do:'feed',event:{kind:'start',request:'root-2',input:{order:['a','b','c']}}})
m.step({do:'feed',on:'b-1',event:{kind:'answer',request:'agent-1',input:'ok'}})
m.step({do:'pump'}).parent.open // ['a-1','c-1']
```

Batch takes `input.names`, uses the tree's LIMIT constant, and returns
the number of successful jobs. Fan returns names in response order.
The 113 pinned examples exercise restricted profiles. Passing this corpus
does not establish support for arbitrary 0.38 programs.

### Expanded Pause library

```js
import { loadPausable } from 'alula/pausable'
const factory = loadPausable(pausableTree)
const worker = factory.create()
worker.feed({kind:'start'})
worker.feed({kind:'signal',name:'human_stop',
  input:{human_word:'stop',author:'ann',source:'console'}})
const paused = factory.restore(JSON.parse(JSON.stringify(worker.checkpoint())))
paused.feed({kind:'signal',name:'halt'}).outcome // refusal:StoppedByHuman
```

This profile validates the expanded English Pause tree with its fixed
include metadata, one agent and no nested calls. It reads no library files.
Human signals with fields take a record. Single-field parent and cancellation
signals take a raw string ID. The standalone call ID is empty. The host must
authorize these signals, store trusted checkpoints and handle delivery.
Only explicit answers and failures close worker requests through the
response API. The deadline uses the fixed start time of this profile.
History is limited to 4096 steps including stale events and explicit
restart() steps. Plain restore consumes no step and sends nothing.

### Interruptible agent turn

```js
import { loadGate } from 'alula/gate'
const gate = loadGate(gateTree)
const m = gate.create()
m.feed({kind:'start'})
const input = {author:'ann',source:'console'}
m.feed({kind:'signal',name:'stop',input}) // cancels agent-1 locally
const back = gate.restore(JSON.parse(JSON.stringify(m.checkpoint())))
back.feed({kind:'signal',name:'continue',input})
back.feed({kind:'answer',name:'answer',request:'agent-1'}).open // ['agent-2']
back.feed({kind:'answer',name:'answer',request:'agent-2'}).outcome // answer:1
```

This profile covers the expanded Gate shape with a common stop signal,
an enhanced pause, return through @previous and guarded refusals. The
previous field has a fixed name in 0.38. Plain restore clears the journal
without consuming an input number. Call restart() only to account for an
explicit restart step in a native test sequence. The host authenticates
signals, stores trusted checkpoints and dispatches sends and cancellations.
A local cancellation cannot guarantee an external worker has stopped.

### Group of agents

```js
import { loadLenses } from 'alula/lenses'
const group = loadLenses(lensesTree)
const m = group.create()
m.feed({kind:'start',input:{order:['a','b']}})
m.feed({kind:'answer',name:'answer',request:'b-1',input:'ok'})
const back = group.restore(JSON.parse(JSON.stringify(m.checkpoint())))
back.feed({kind:'failure',name:'failure',request:'a-1',code:'Timeout'}).outcome
// 'answer:["b","a"]'
```

The supported 0.38 shape sends one simulated request per nonempty string
in the input list. Duplicate names get separate attempt numbers. An empty
list stays in the appeal. The result records response order including
failures. Only text answers and explicit failures are supported. The host
handles deadlines, trusted storage and transport. Use pending() for the
remaining requests and deduplicate external sends across recovery.
The native engine drains the field named to_send. The loader rejects
renamed queues because those can cause repeated sends on re-entry.

### Typed verdicts

```js
import { loadVerdict } from 'alula/verdict'
const judge = loadVerdict(verdictTree)
const m = judge.create({startAt:1000})
m.feed({kind:'start'})
const back = judge.restore(JSON.parse(JSON.stringify(m.checkpoint())))
back.feed({kind:'answer',name:'answer',request:back.pending().id,
  input:{case:'Accepted',fields:{score:0}}}).outcome // answer:accepted with 0
```

The profile supports one request with a literal prompt, three ordered
cases (nonnegative safe integer, string, no fields) and one failure row.
The tree defines bindings, journal parameters, concatenation and refusals.
An invalid answer to the current request consumes it with event_malformed.
A foreign request leaves it open. The host provides trusted storage,
dispatch and explicit timeout events. Restore replays the saved response
locally and clears the step journal. Outcomes expose the refusal code.

### Keeper signals

```js
import { loadKeeper } from 'alula/keeper'
const gate = loadKeeper(keeperTree)
const m = gate.create()
m.feed({kind:'start'})
m.feed({kind:'signal',name:'allow'})
const saved = JSON.stringify(m.checkpoint())
const next = gate.restore(JSON.parse(saved))
next.feed({kind:'signal',name:'halt'})  // event_unknown, still one vote
next.feed({kind:'signal',name:'allow'}).outcome // answer:2
```

This profile accepts a single gatekeeper with two bare signals, a positive
integer increment, a threshold fork and an explicit refusal. It follows
the tree's action order. Arithmetic must stay within safe integers.
The initial appeal is active at creation. The CLI reports start as an
unknown event here. Known signals after completion are ignored.
Restore checks the exact tree and reachable data and clears the step journal.
Store checkpoints in trusted storage. The host resolves the gatekeeper
setting and authorizes each signal. Repeating an authorized signal can
count twice. Deduplicate deliveries before calling feed.

### Retry and human review

```js
import {loadRetry} from 'alula/retry'
const factory = loadRetry(retryTree)
const live = factory.create({startAt:1000})
live.feed({kind:'start'})
live.advance(5000)
live.pump() // cancels agent-1 and sends agent-2
const back = factory.restore(live.checkpoint())
back.feed({kind:'answer',name:'answer',request:'agent-2',input:'draft'})
back.feed({kind:'signal',name:'accept'}).outcome // 'answer:draft'
```

This profile interprets a string agent reply, one human review appeal,
signal bindings, monotonic increments, journal entries and guarded ends.
The reference program retries Timeout without a language-level cap.
An optional two-row fork compares the agent attempt counter to a positive
literal and can stop on exhaustion. An explicit timeout or a due pump
records cancellation. A failure carrying code Timeout does not.

The pinned CLI reports zero for reviewer_attempt even on review rerun.
The SDK mirrors those observations and does not issue human gate tokens.
The host owns authorization, delivery and trusted storage of checkpoints.
The SDK replays up to 4096 recorded operations locally, clears the step
journal on restore and throws on overflow. This resource limit is separate
from the machine's retry policy. Input to an answer must be a string.

### Variants and agent retries

```js
import {loadVariants} from 'alula/variants'
const factory = loadVariants(variantsTree)
const live = factory.create({startAt:1000})
live.feed({kind:'start'})
const request = live.pending()
live.feed({kind:'answer', name:'answer', request:request.id,
  input:{case:'Retry',fields:{}}})
const back = factory.restore(JSON.parse(JSON.stringify(live.checkpoint())))
back.pending().id // agent-2
```

This profile interprets one agent appeal with typed responses (empty or
one string field), counted acceptance, explicit failure codes, retry rows,
an explicit timeout event, journal entries and string answers or refusals.
The host supplies catalog validation and actual delivery. Logical time
starts at startAt in milliseconds. Use `advance(ms)` to move it without
processing events. Use `pump()` to process a delivered answer or failure
before checking whether the open request is due (now >= deadline).
A retry arms its deadline from the current time. A valid immediate `feed`
can therefore win even after the clock reaches the deadline, until pump
processes the timeout. A completed timeout cancels the request once.

```js
back.advance(5000)
back.deliver({kind:'answer', name:'answer', request:'agent-2',
  input:{case:'Done', fields:{text:'ready'}}})
factory.restore(back.checkpoint()).pump().outcome // 'answer:ready'
```

Each `deliver` must target the currently open request. A stale delivery
throws TypeError. Each pump takes up to 16 responses in arrival order,
then checks silence even if the inbox still contains responses. When a
request closes, queued responses for it become stale and still count
towards the next batch of 16. Immediate feed bypasses the inbox. A stale immediate response
clears the journal of the last step. It consumes no history unless feed also drains queued effects.
An invalid answer closes its matching request without incrementing the
counter. A stale response leaves the active request unchanged.

Use `accept(event)` to commit one step while leaving sends and cancellations
queued. `dispatch()` drains those local effects, preserving the inbox.
`feed(event)` accepts and drains in one call. A pump drains pending effects
before processing the inbox and checking deadlines.

```js
const staged = factory.create()
staged.accept({kind:'start'}).queue // ['send agent-1']
const recovered = factory.restore(staged.checkpoint())
recovered.dispatch().sent // ['agent-1']
recovered.dispatch().sent // still ['agent-1']
```

Restore removes queued sends for requests already closed and retains
pending cancellations. The SDK simulates these changes in memory.
No network call or durable delivery is performed. Two copies of a
pre-dispatch checkpoint can both report a send. The host must persist
dispatch progress and deduplicate effects across crashes and writers.
For example, key a receiver receipt by stable instance ID, operation and
request ID, check the payload on replay and commit the effect and receipt
together. A local `sent` entry cannot prove remote delivery.
With multiple writers, condition checkpoint writes on the revision read before
sending. A stale sender can reach the receiver even if its later checkpoint
write fails. Keep receiver deduplication active across that entire interval.
If the original reply expires while an old checkpoint can still be replayed,
keep a retired key and reject further sends for that key. The host chooses
the retention period independently of the machine deadline.
For a trusted, gap-free sequence, a receiver can instead keep the last
committed number and a short window of answers. Reject older requests
whose answers are gone. Never reset that number under a reused identity.
The SDK does not enforce this receiver policy.
If a request was superseded before dispatch, a host can explicitly record
the unused number after verifying the transition and the restored queue.
A gap alone gives no authority to skip a send. If the receiver already
committed it, reconcile the conflict before proceeding.
For a reversible reservation, a receiver can record the release and its
decision atomically. Retry that decision after a lost acknowledgment.
Keep cancellation pending if the receipt and decision are both missing.
An empty local sent list cannot prove that the receiver did nothing.

At the deadline, `advance` only moves the logical clock. A matching reply
already in the batch processed by `pump` wins. Pumping first with an empty
inbox times out the request. Capture the step journal before saving or
restoring because restore does not emit it again. See the
[timer and effect gap matrix](docs/canon.md#timer-and-effect-gap-matrix).

Store checkpoints privately. Untimed feed-only checkpoints retain alula/variants/1.
Clock operations and single deliveries use alula/variants/2. Once two
responses coexist, replay requires alula/variants/3 even after draining.
Separate acceptance requires alula/variants/4, including after dispatch.
Keep a pre-upgrade checkpoint for rollback. The limit is
4096 recorded operations including start, positive advances, accepted
deliveries, separate acceptance, nonempty dispatches and effective pumps. Reserve space to finish the request.
Once full, further operations throw without mutation. Restore replays that history locally and verifies the recorded view
against it. The journal after restore is empty. Sent IDs are cumulative
observations, never instructions to repeat delivery. The profile uses safe
JS integers and rejects unsupported program structures and excess events.

### Echo journal and restart

```js
import {loadEcho} from 'alula/echo'
const factory = loadEcho(echoTree)
const live = factory.create()
live.feed({kind:'start'})
live.feed({kind:'signal', name:'message', input:'hello'})
const resumed = factory.restore(JSON.parse(JSON.stringify(live.checkpoint())))
resumed.snapshot().journal // []
resumed.feed({kind:'signal', name:'close'}).outcome // 'answer:1'
```

This 0.38 profile interprets one free-input appeal with two signal rows.
A single string binding feeds a journal parameter and a string assignment.
The same row adds a positive literal to a monotonic counter and stays in
the appeal. The empty signal journals a code, assigns the closed tag and
enters an end answering with the counter. Names, journal codes, actions,
increment and destination come from the validated tree. The host supplies
a native-validated program and journal catalog. The SDK checks the action
shapes, not catalog membership.
Feed one start before signals. The CLI records that start as event_unknown.
Each observation includes only the last step's journal. After close, message
and close produce event_ignored. A restored instance keeps the count and
last string without repeating any journal entry. Checkpoints require
trusted storage. Structural checks cannot prove a plausible count was
actually observed. Delivery and deduplication belong to the host.

### Admission start observations

```js
import {loadAdmission} from 'alula/admission'
const observe = loadAdmission(chooseTree)
const observation = observe({backlog: {$variant:'Backlog', name:'Waiting'}})
// Choose, refusal:NoResult, input_rejected with reason missing and field capacity
```

Only Admission revision 1 in format 0.38 with the Choose enum schema is
supported here. Each call returns state, outcome, open, sent and journal.
Missing or mistyped fields are reported in declaration order before any
fork row runs. Pass typed variants with optional empty fields. Extra input
keys, non-record inputs and values outside the SDK data boundary throw
TypeError. The strict load and loadDecision APIs keep their exceptions.

For the strict Admission checks, point each run at its matching native
source tree. The default remains 0.36. The 0.37 and 0.38 corpora are from
the release tags at commits `0828740` and `0261e48`.

```sh
ALULA_SRC=/path/to/source-038 node scripts/verify-admission.mjs 0.38
ALULA_SRC=/path/to/source-037 node scripts/verify-admission.mjs 0.37
ALULA_SRC=/path/to/source-036 node scripts/verify-admission.mjs 0.36
ALULA_SRC=/path/to/source-035 node scripts/verify-admission.mjs 0.35
```

## Release check

Run from a clean Git checkout with Node 24, npm, Git, tar and the five CLI
variables above. The previous archive must match the source commit and SHA-256
in `scripts/release-baseline.json`. Keep that archive outside the checkout.
The output directory must be new.

Install the pinned browser toolchain once, separately from the SDK. On Linux
use a host with the [Playwright browser dependencies](https://playwright.dev/docs/browsers).
The following example uses a POSIX shell.

```sh
export PLAYWRIGHT_ROOT="$HOME/alula-browser-tools"
npm install --prefix "$PLAYWRIGHT_ROOT" --no-audit --no-fund --save-exact playwright@1.66.1
node "$PLAYWRIGHT_ROOT/node_modules/playwright/cli.js" install --only-shell chromium firefox webkit
npm run verify:release -- /path/to/previous.tgz /path/to/new-report
```

The check extracts the current commit with Git, runs source and installed
tests, and compares the delivered tarball with both offline builds. It then
tests an upgrade and rollback between isolated installations, exercises the
installed modules in Chromium, Firefox and WebKit and compares performance
against the previous installation. The setup downloads tools. Package builds
and consumer installs run offline with lifecycle scripts disabled.

Keep `release.json`, the per-stage reports and the candidate archive together.
A missing success report means the run did not finish successfully. Preserve
failed reports for diagnosis. Run the separate Admission checks above when
updating the native corpora. See the [SDK convention](CONVENTION.md).

### Application rollout rehearsal

Run `npm run verify:rollout` for application acceptance. This runs the
entire release check, then requires all additional stages before
writing `release.json`. Check its `application` field. The standalone SDK
check above does not certify applications.

Prepare the NovaUI test toolchain (including Python, Nova and its standard
library), and a Canopus repository containing commit
`bcc6b5fb7d19e664dbca670511ee9d4637c4f62b`. Use the reviewed NovaUI commit
from the locally accepted 012 bundle. The archive is verified before use.

```sh
export CANOPUS=/path/to/canopus
# Clean export of nova-alula v0.38.0 with spec/ and examples/
export ALULA_CANON_ROOT=/path/to/nova-alula-0.38.0
export ALULA_NOVA_UI_ARCHIVE=/path/to/novaui.tar
git -C /path/to/nova-ui archive --format=tar 497db13d4bf55339a32208f7799cbc856e31950e > "$ALULA_NOVA_UI_ARCHIVE"
npm run verify:rollout -- /path/to/previous.tgz /path/to/new-report
```

- `canon.json` compares the reviewed specification and example file hashes,
  runs the 113 reference tests and records JS coverage separately. Native
  success does not imply JavaScript support. See [coverage](docs/canon.md).
- `novaui.json` requires all 895 Node tests in each layout with the 0.36.0
  CLI. Separate TAP logs cover the SDK checkout and installed candidate.
  Kanban proposals cross installations in both directions. Only the Node
  application suite runs here. Native UI builds are outside this check.
- `fallback.json` records a temporary CLI and SDK selector. A real 0.37
  compiler, a false 0.38 label over 0.39 trees and a wrong native result
  each trigger rollback. A clean run must then reopen the saved work and
  commit once. This test never changes the active system compiler.
- `backlog.json` requires a minute of loopback unavailability, durable
  storage, retries across installations and 100 effects in order. With
  receiver deduplication disabled the lost reply must cause a 101st write.
  These are controlled local failures. They cannot establish availability
  or deduplication guarantees for an external service.

### Checking new Alula releases

Run `npm run verify:upstream` to compare public Git tags from v0.34.0
onward with [the reviewed list](scripts/alula-tags.json). This reads
references only. A new, removed or moved tag fails the check. Review the
commit and its generated trees before changing the list. An observed tag
does not by itself grant SDK support or change the five strict CLI pins.

Release verification performs this lookup automatically. For an offline
replay set `ALULA_TAGS_FILE` to a previous report's `upstream.tags`.
The report identifies the snapshot and records its SHA-256. A snapshot
cannot establish that the remote is still current.

To compare a trusted additional compiler, set `ALULA_CLI_CANDIDATE`
to its executable path before running `npm run verify:release`.
The stable and additional compilers run separately against the same
installed package. A preview CLI emitting 0.38 trees is checked as 0.38.
The SDK continues to reject trees marked 0.39.

### Diagnosing a compiler before accepting a new release

A new tag blocks release until reviewed. To inspect an executable you trust
without changing the reviewed tag list, run this from a clean SDK checkout.

```sh
npm run verify:compat -- /path/to/alula /path/to/new-report
```

This command uses Node 24, npm, Git and tar. It packs the checkout from
its commit, installs the package offline and runs the supplied compiler
locally. It does not download tools, require browsers or write `release.json`.
Record the compiler source commit and build inputs alongside the executable
digest. An executable's self-reported version cannot establish its origin.

Read `compatibility.json` first. The check stops at the first failing stage.
`assess.json` covers the seven compiled trees, `probe.json` checks behavior
and refusals of the original profiles, `local.json` checks 71 stateful
cases, and `diff.json` compares generated scenarios. A nonzero
exit requires review even when the SDK can load a changed tree.
Compare the exact emitted format, the loader and the path of a change
before deciding which fixtures, contracts or interpreter code to update.
Successful comparison is evidence for the tested corpus only.

### Reproducing a generated scenario

The release check runs 2,400 generated Move and Note scenarios on eight
retained trees and 160 invalid inputs. A small independent model supplies
the expected rows and snapshots. JS also runs without restarts as a control.
The native interpreter checks state, data and outcome after each step.
The report requires one result per file and the exact batch summary.

`diff.json` and, when requested, `candidate-diff.json` record the seed
and a digest of the scenario files. Use the same checkout and install the
reported archive into a separate consumer. To replay case 18, run

```sh
node scripts/verify-diff.mjs /path/to/consumer "$ALULA_CLI_038" 1592598566 18
```

Case IDs 1–2400 cover valid inputs, 2401–2560 cover refusals. A failed
batch can identify a case or just a range if the process stopped early.
Omit the last argument to reproduce every case for a seed.

`endurance.json` counts 2,016,000 measured Move transitions after warmup.
It includes GC samples, an intentional retention control and process
termination before and after a simulated host write. The journal models a
single writer with persistent operation IDs. This does not test concurrent
writers, a remote service or loss of power.

### Reducing failures and testing overlapping upgrades

For a reproducible discrepancy on a valid generated case, the differential
check removes blocks of commands and recomputes expectations. It keeps
the same failing operation and diagnostic, then checks every remaining
single deletion. The start event stays fixed. This establishes local
minimality, not a globally shortest trace. An incomplete batch or an
infrastructure error can still fail without a reducible example.

Inspect `reduction` in the failed differential report. A verified example
is also saved as `diff.minimal.alula.test.json` or
`candidate-diff.minimal.alula.test.json`. Use the reported tree and CLI
with `alula run TREE EXAMPLE`. For a JS-only error the native replay should
succeed. Reproduce the SDK failure using the original seed and case ID.
The `shrink.json` and `reduction.json` controls exercise deliberate faults.

`overlap.json` covers two running consumers, both transfer directions and
64 concurrent exchanges. The host checks a revision even when two pending
checkpoints are byte-for-byte identical. To additionally test against the
pre-0.37 SDK, set `ALULA_LEGACY_ARCHIVE` to the archive pinned under
`legacy` in `scripts/release-baseline.json`. Check `legacy-overlap.json`
for refusal of newer trees and continued work on shared versions.

`race.json` tests two independent processes writing to one SQLite database
using Node 24. It covers conflicting revisions and termination immediately
before and after commit. The host writes the completed checkpoint and
an effect record in one transaction. This is a local test fixture. Delivery
to an external system still needs a durable operation ID and deduplication
by that system. The check does not simulate power failure.

### Lost replies and damaged checkpoints

`delivery.json` exercises a host with a SQLite outbox and a separate HTTP
receiver on loopback. The sender saves the action and final checkpoint
together. The receiver commits, then dies before replying. Another SDK
installation retries the saved operation. The receiver must return the
original answer and reject different content under that ID. Disabling
deduplication must produce extra records in the receiver database.

`journal.json` exercises recovery of Move and Note from a verified backup
and a journal. The host needs independent evidence of the last committed
revision. A valid older checkpoint alone cannot establish that the tail
is complete. Recovery must preserve the damaged input, check the tree
and reconstruct state without repeating external actions. For example,
changing a pending value from `order-123` to `order-124` still gives a valid
string. Both values pass the session shape check. A host should compare
against a separately protected digest or replay committed inputs before
trusting the saved value.

`restore.json` rebuilds a damaged 0.38 journal prefix in a separate file.
The full chain must match the pinned head and replay must reproduce every
checkpoint after the backup. A torn or missing tail blocks recovery.

These are release tests of example hosts. The SDK provides neither a
delivery service nor durable storage. The checks cover local process
failure and accidental corruption. A remote provider must enforce its own
operation IDs. An attacker able to replace both the data and its reference
digests is outside the recovery test.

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

The 0.34, 0.36, 0.37 and 0.38 session subset includes free_input and human signal rows, globally unique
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

## NovaUI integration

The locally accepted [NovaUI](https://github.com/nv-lang/nova-ui) application
convention is `CONVENTION.md` at `fbae994d67fb4fea8b03b4e06b1e45b84a00e89e`.
It governs application controllers. Alula.js handles local transitions.
The host owns subscriptions, authorization, request identity and writes.

In this example, `host.move` is the factory returned by `loadSession` for
Move 0.38, checked against a host-owned contract with `assertContract`.
The host gives each operation a stable key and queues work synchronously.
Declare boolean signals `waiting` and `saving` and a string signal `card`.
NovaUI passes the dragged card key to `drop` and publishes after each action.
The subscription refreshes the view when the host changes the save status.

```js
export function cardController(host) {
  return ({key, refresh, onCleanup}) => {
    const review = host.move.create()
    onCleanup(host.subscribe(refresh))
    return {
      actions: {
        drop({key: card}) {
          review.transition('drop', card)
        },
        confirm() {
          const {status, snapshot} = review.transition('confirm')
          if (status === 'applied' && snapshot.answer !== null) {
            host.enqueue(key, snapshot.answer)
          }
        }
      },
      snapshot() {
        const {state, data} = review.snapshot()
        return {waiting: state === 'Waiting', card: data.pending, saving: host.saving(key)}
      }
    }
  }
}
```

Keep the controller factory and inputs stable on reconnect. Use a new key
when either changes. Keep actions and snapshots synchronous. The executor
validates the input, rights and expected version and deduplicates writes by
operation ID. Deliver a late result only to the matching live request.
A repeated confirm at the end returns `ignored` with the previous answer.
Displaying that answer must never trigger another write.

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

Through 0.35 each field must be mirrored in data. In 0.36, 0.37 and 0.38 a fork
condition may also compare an enum input directly, for example
`input.phase`. A table can mix both forms. Each field needs a mirror or
a direct read. Only reads of data mirrors belong in the fork's reads list. The existing condition and terminal
restrictions still apply. The result enum must be distinct from input types.
The original `load` and `start` contract remains available for typed Kanban input.

### Signed division in group summaries

In the nested 0.38 profile, a filter such as `values.filter{|n| n != 0 }.map{|v| 61 / v }` can keep negative and positive integers together. The loader rejects a possible zero divisor or unsafe intermediate before dispatch. See [signed divisors](docs/canon.md#signed-divisors-in-group-summaries) for the limits.

The same profile can check shifted divisors. For example, `values.filter{|n| n != 2 }.map{|v| 71 / (v - 2) }` excludes the root before division. See [interval limits](docs/canon.md#interior-gaps-in-group-summaries).

For [repeated integer operands](docs/canon.md#repeated-operands-in-group-summaries), the loader can prove that `v * v + 1` is positive when the intermediate values are safe. Expressions such as `v / v` still require proof that `v` cannot be zero.

The nested loader also recognizes [literal shifts](docs/canon.md#literal-shifts-in-group-summaries). For example, `(v + 3) - (1 + v)` is always two once both additions have passed overflow checks.

[Literal factors](docs/canon.md#literal-factors-in-group-summaries) also work on either side. The loader can prove that `2 * (v + 1) - v * 2` equals two after checking that the addition and both products are safe.

For [sums with multiple integer terms](docs/canon.md#multiple-integer-terms-in-group-summaries), the loader can prove that `2 * (v + n) - (2 * v + n * 2)` equals zero. Using that expression as a divisor fails before dispatch.

The nested loader checks [bounded products of sums](docs/canon.md#products-of-sums-in-group-summaries). For example, `(v + 1) * (v - 1) - (v * v - 1)` is zero. Using this difference as a divisor fails before dispatch.

For [dependent factors](docs/canon.md#dependent-integer-factors-in-group-summaries) such as `(v + a) * (v - a)` with a literal integer substituted for `a`, the loader accounts for the shared value of `v` when checking overflow.

The loader checks [integer roots](docs/canon.md#discrete-roots-and-dependent-quotients) when both operands share a variable. For example, `(v + 17) / (2 * v + 1)` has no integer pole. Intermediate values must still be safe.

[Independent dividends](docs/canon.md#independent-integer-dividends) are supported too. With integer `v`, both `17 / (2 * v + 1)` and `-17 % (2 * v + 1)` have a nonzero divisor. The usual intermediate overflow checks still apply.

For some [nonlinear divisors](docs/canon.md#nonlinear-integer-divisors), the loader can rule out zero even when the range spans both signs. For example, an integer square leaves remainder zero or one on division by four, so `v * v - 2` cannot be zero.

The loader also checks [integer roots of quadratic divisors](docs/canon.md#integer-roots-of-quadratic-divisors). For example, `v * (2 * v + 3) - 12` has discriminant 105, so it cannot be zero for an integer `v`.

For a filtered integer list the loader can also use [the inferred input intervals](docs/canon.md#restricted-domains-of-polynomial-divisors). On −4…4, the only integral root of `v * (2 * v + 3) - 35` is −5. Extending the input to include −5 makes that divisor unsafe.

For [small integer domains](docs/canon.md#finite-divisor-domains), division and remainder also support expressions such as `v * v * v - 29` on −4…4. The loader can check up to 256 combinations of bounded inputs. Earlier overflow and zero checks still apply to every intermediate.

[Multi-input divisors](docs/canon.md#products-of-integer-domains) can combine mapped values with remainders of several collection lengths. Each proof is limited to 256 combinations.

[Correlated division and remainder](docs/canon.md#correlated-integer-quotients-and-remainders) can prove that `v - v % 3 - 1` is a safe divisor on −4…4, including negative values.
