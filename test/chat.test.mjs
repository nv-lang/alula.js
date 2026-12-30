import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync, readFileSync} from 'node:fs'
import {loadChat} from 'alula/chat'

// The canonical chat example of 0.38: the tree and its 39 scenarios, byte for byte.
const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
const folder = './chat038/'
const scenarios = readdirSync(new URL(folder + 'tests', import.meta.url)).sort().map(file => ({file, ...read(folder + 'tests/' + file)}))
const json = value => JSON.parse(JSON.stringify(value))
const restart = (factory, run) => factory.restore(json(run.checkpoint()))

// One step of a scenario on an instance; the same step on its twin restored after every step.
function step(run, twin, {do: action, event, ms}) {
  const apply = live => {
    if (action === 'restart') return {live, done: false}
    if (action === 'advance') live.advance(ms)
    else live[action](structuredClone(event))
    return {live, done: true}
  }
  const a = apply(run), b = apply(twin)
  return {run: a.live, twin: b.live, seen: a.done ? [a.live.snapshot(), b.live.snapshot()] : null}
}
function expect(where, expected, actual, restarted) {
  assert.deepEqual(restarted, actual, where + ' after JSON restart')
  for (const [field, value] of Object.entries(expected)) {
    if (field === 'data') for (const [key, item] of Object.entries(value)) assert.deepEqual(actual.data[key], item, where + ' data.' + key)
    else assert.deepEqual(actual[field], value, where + ' ' + field)
  }
}

test('0.38 ChatSession: the 39 canonical scenarios pass, and every step repeats after a JSON restart', () => {
  assert.equal(scenarios.length, 39)
  const factory = loadChat(read(folder + 'chat.alula.json'))
  for (const scenario of scenarios) {
    let run = factory.create({startAt: scenario.start_at})
    let twin = restart(factory, run)
    scenario.steps.forEach((move, i) => {
      const next = step(run, twin, move)
      ;({run, twin} = next)
      if (next.seen) expect(scenario.name + ' step ' + (i + 1), move.expect ?? {}, ...next.seen)
      twin = restart(factory, twin)
    })
    // The end of the scenario: the finished instance and its record agree, the
    // journal of the last step aside (a record keeps the state, not the journal).
    const {journal, ...last} = run.snapshot()
    const {journal: gone, ...record} = restart(factory, run).snapshot()
    assert.deepEqual(record, last, scenario.name + ' at the end')
  }
})

test('ChatSession opens one request and sends it exactly once across repeated dispatch and restarts', () => {
  const factory = loadChat(read(folder + 'chat.alula.json'))
  const run = factory.create({startAt: 1000})
  const first = run.accept({kind: 'signal', name: 'user_message', input: 'hi'})
  assert.deepEqual([first.open, first.sent, first.queue], [['agent-1'], [], ['send agent-1']])
  // The queue is part of the record: a restart before the send loses nothing.
  const saved = json(run.checkpoint())
  const again = factory.restore(saved)
  assert.deepEqual(again.snapshot().queue, ['send agent-1'])
  // A record that lost the pending send is refused, not restored as a request nobody will send.
  const lost = json(saved)
  lost.live.queue = []
  assert.throws(() => factory.restore(lost), /Unsupported Alula.*pending send/, 'lost queue')
  const doubled = json(saved)
  doubled.live.queue.push({...doubled.live.queue[0]})
  assert.throws(() => factory.restore(doubled), /Unsupported Alula/, 'doubled queue')
  assert.deepEqual(again.dispatch().sent, ['agent-1'])
  // A repeated dispatch, a second restore of the same record and a restart send nothing twice.
  assert.deepEqual(again.dispatch().sent, ['agent-1'])
  assert.deepEqual(factory.restore(saved).dispatch().sent, ['agent-1'])
  // The old record with the request already sent is refused: its send would go out twice.
  const stale = json(again.checkpoint())
  stale.live.queue = saved.live.queue
  assert.throws(() => factory.restore(stale), /Unsupported Alula/, 'stale queue')
  assert.deepEqual(restart(factory, again).snapshot().queue, [])
  // The same word once more is ignored while waiting; the request is not reopened.
  const ignored = again.feed({kind: 'signal', name: 'user_message', input: 'again'})
  assert.deepEqual(ignored.journal, [{code: 'event_ignored', params: {event: 'user_message', state: 'Awaiting'}}])
  assert.deepEqual([ignored.open, ignored.sent, ignored.data.user], [['agent-1'], ['agent-1'], 'hi'])
  // A cancel commits the request as closed; the dispatch sends the cancel alone, once.
  const cancelled = again.accept({kind: 'signal', name: 'cancel_request'})
  assert.deepEqual([cancelled.open, cancelled.queue], [[], ['cancel agent-1']])
  assert.deepEqual(again.dispatch().cancelled, ['agent-1'])
  assert.deepEqual(again.dispatch().cancelled, ['agent-1'])
})

test('ChatSession keeps the waiting events and the idle term of a request across a restart', () => {
  const factory = loadChat(read(folder + 'chat.alula.json'))
  const run = factory.create({startAt: 1000})
  run.feed({kind: 'signal', name: 'user_message', input: 'hi'})
  run.advance(20000)
  run.deliver({kind: 'progress', name: 'agent_chunk', request: 'agent-1', input: 'one ', source: 'acp-1'})
  run.deliver({kind: 'answer', name: 'agent_done', request: 'agent-1', source: 'acp-2'})
  // The inbox and the clock survive the record; the term renews from the restored clock.
  const again = restart(factory, run)
  assert.deepEqual(again.snapshot(), run.snapshot())
  const done = again.pump()
  assert.deepEqual([done.state, done.outcome, done.open], ['Done', 'answer:one ', []])
  // The silence term: a restart in the middle of the term does not restart it.
  const silent = factory.create({startAt: 1000})
  silent.feed({kind: 'signal', name: 'user_message', input: 'hi'})
  silent.advance(29000)
  const late = restart(factory, silent)
  assert.deepEqual(late.advance(1001).state, 'Awaiting')
  assert.deepEqual(late.pump().outcome, 'refusal:Timeout')
})

test('ChatSession restore refuses a foreign tree, broken records and repeated identifiers', () => {
  const factory = loadChat(read(folder + 'chat.alula.json'))
  const run = factory.create({startAt: 1000})
  run.accept({kind: 'signal', name: 'user_message', input: 'hi'})
  const saved = json(run.checkpoint())
  for (const [label, edit] of [
    ['tree', record => { record.tree = record.tree.replace('"revision":1', '"revision":2') }],
    ['profile', record => { record.profile = 'alula/local/1' }],
    ['state', record => { record.state = 'Nowhere' }],
    ['data', record => { record.data.stop_code = {$some: {$variant: 'FailCode', name: 'Invented'}} }],
    ['open data', record => { record.data.open_requests = [] }],
    ['open request', record => { record.live.requests[0].closed = true }],
    ['request identifier', record => { record.live.requests[0].id = 'agent-9' }],
    ['queue twice', record => { record.live.queue.push({...record.live.queue[0]}) }],
    ['queue unknown', record => { record.live.queue[0].id = 'agent-7' }],
    ['sent twice', record => { record.live.sent = ['agent-1', 'agent-1'] }],
    ['sent not sent', record => { record.live.sent = ['agent-1'] }],
    ['receipt without a request', record => { record.live.cancelled = ['agent-1'] }],
    ['outcome', record => { record.live.outcome = 'answer:hi' }],
    ['inbox signal', record => { record.live.inbox = [{kind: 'signal', name: 'user_message', input: 'hi'}] }],
    ['inbox request', record => { record.live.inbox = [{kind: 'answer', request: 7}] }],
    ['extra key', record => { record.live.extra = 1 }]
  ]) {
    const record = json(saved)
    edit(record)
    assert.throws(() => factory.restore(record), /Unsupported Alula/, label)
  }
  // A refused record leaves the source instance untouched.
  assert.deepEqual(run.snapshot().open, ['agent-1'])
  // Another tree with the same name is another machine.
  const edited = read(folder + 'chat.alula.json')
  edited.title = 'Another chat'
  assert.throws(() => loadChat(edited).restore(saved), /Unsupported Alula/)
})

test('ChatSession refuses everything outside its profile with an Unsupported Alula TypeError', () => {
  const tree = read(folder + 'chat.alula.json')
  const factory = loadChat(tree)
  const run = factory.create({startAt: 0})
  const refuse = (label, make) => assert.throws(make, error => error instanceof TypeError && /^Unsupported Alula/.test(error.message), label)
  const changed = edit => { const copy = json(tree); edit(copy); return copy }
  refuse('version', () => loadChat(changed(copy => { copy.alula_version = '0.37' })))
  refuse('root key', () => loadChat(changed(copy => { copy.extra = 1 })))
  refuse('fork state', () => loadChat(changed(copy => { copy.states.push({name: 'Fork', kind: 'fork', reads: [], rows: []}) })))
  refuse('human party', () => loadChat(changed(copy => { copy.parties[1].kind = 'human' })))
  refuse('engine datum', () => loadChat(changed(copy => { copy.data[1].engine = true })))
  refuse('row condition', () => loadChat(changed(copy => { copy.states[0].rows[0].cond = {op: 'lit', value: true} })))
  refuse('unknown action', () => loadChat(changed(copy => { copy.states[0].rows[0].actions.push({do: 'pass'}) })))
  refuse('unknown expression', () => loadChat(changed(copy => { copy.states[0].rows[0].actions[1].value = {op: 'call', fn: 'now', args: []} })))
  refuse('reads', () => loadChat(changed(copy => { copy.states[0].reads = ['user'] })))
  refuse('initial appeal to an agent', () => loadChat(changed(copy => { copy.initial = 'Awaiting' })))
  refuse('event outside the profile', () => run.feed({kind: 'response', request: 'agent-1'}))
  refuse('event with an extra key', () => run.feed({kind: 'signal', name: 'user_message', input: 'hi', at: 5}))
  refuse('event input of a wrong type', () => run.feed({kind: 'signal', name: 'user_message', input: 5}))
  refuse('start option', () => factory.create({startAt: '1000'}))
  refuse('advance', () => run.advance(-1))
  refuse('a signal by deliver', () => run.deliver({kind: 'signal', name: 'user_message', input: 'hi'}))
  // A refused event leaves the instance unchanged.
  assert.deepEqual(run.snapshot(), factory.create().snapshot())
})
