import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {load, loadDecision} from '../src/index.mjs'
import {resume, session, sessionProfile} from '../src/session.mjs'

const fixture = path => JSON.parse(readFileSync(new URL('../fixtures/' + path, import.meta.url)))
const move = fixture('move/move.json')
const task = fixture('kanban/task.json')
const ready = {state: 'Ready', data: {pending: ''}, answer: null}
const portable = run => JSON.parse(JSON.stringify(run.checkpoint()))
const decision = name => ({$variant: 'Decision', name})
const hidden = (object, key, value) => {
  Object.defineProperty(object, key, {value, enumerable: false})
  return object
}

// Two trees that differ only by a value the old readers never saw.
function hiddenPair() {
  const a = structuredClone(move)
  const b = structuredClone(move)
  hidden(a.data[0].initial.expr, 'value', 'A').extra = 'x'
  hidden(b.data[0].initial.expr, 'value', 'B').extra = 'x'
  return [a, b]
}

test('trees differing only by hidden values are rejected instead of bound alike', () => {
  const [a, b] = hiddenPair()
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'JSON alone cannot tell them apart')
  for (const tree of [a, b]) {
    assert.throws(() => session(tree),
      e => e instanceof TypeError && e.message.includes('$.data[0].initial.expr.value'), 'hidden value')
  }
})

test('two valid different trees keep different checkpoints', () => {
  const a = structuredClone(move)
  a.data[0].initial.expr.value = 'A'
  const b = structuredClone(move)
  b.data[0].initial.expr.value = 'B'
  const first = session(a)
  const second = session(b)
  assert.deepEqual(first.snapshot(), {...ready, data: {pending: 'A'}})
  assert.deepEqual(second.snapshot(), {...ready, data: {pending: 'B'}})
  assert.notEqual(first.checkpoint().tree, second.checkpoint().tree)
  assert.throws(() => resume(b, portable(first)), TypeError)
  assert.deepEqual(resume(a, portable(first)).snapshot(), {...ready, data: {pending: 'A'}})
})

test('a checkpoint with extra or hidden data keys is rejected', () => {
  const saved = portable(session(move))
  const extra = structuredClone(saved)
  extra.data.foo = 'extra'
  assert.throws(() => resume(move, extra), TypeError)
  const concealed = structuredClone(saved)
  hidden(concealed.data, 'pending', 'x')
  assert.throws(() => resume(move, concealed), TypeError)
  const concealedState = structuredClone(saved)
  hidden(concealedState, 'state', 'Waiting')
  assert.throws(() => resume(move, concealedState), TypeError)
  assert.deepEqual(resume(move, saved).snapshot(), ready)
})

test('getters are never called at the tree, input and checkpoint boundaries', () => {
  let calls = 0
  const counting = () => { calls++; return '' }
  const tree = structuredClone(move)
  Object.defineProperty(tree.data[0].initial.expr, 'value', {get: counting, enumerable: true})
  assert.throws(() => session(tree), TypeError, 'session tree')
  const decisionTree = structuredClone(task)
  Object.defineProperty(decisionTree.states[0].rows[0], 'to', {get: counting, enumerable: true})
  assert.throws(() => loadDecision(decisionTree), TypeError, 'decision tree')
  const input = {phase: 'Todo', input_event: 'Start'}
  Object.defineProperty(input, 'input_event', {get: counting, enumerable: true})
  const decide = loadDecision(task)
  assert.throws(() => decide(input), TypeError, 'decide input')
  assert.throws(() => decide.explain(input), TypeError, 'explain input')
  const run = session(move)
  const saved = run.checkpoint()
  Object.defineProperty(saved, 'state', {get: counting, enumerable: true})
  assert.throws(() => resume(move, saved), TypeError, 'checkpoint')
  assert.equal(calls, 0)
})

test('values outside JSON data are rejected with a path', () => {
  const reject = (run, label, path) => {
    assert.throws(run, e => e instanceof TypeError && e.message.includes(path), label)
  }
  for (const [value, name] of [[1n, 'bigint'], [undefined, 'undefined'], [NaN, 'NaN'],
    [Infinity, 'Infinity'], [1.5, 'fraction'], [Symbol('x'), 'symbol'], [() => {}, 'function']]) {
    const bad = structuredClone(move)
    bad.title = value
    reject(() => session(bad), name, '$.title')
  }
  const symbolKey = structuredClone(move)
  symbolKey[Symbol('key')] = 1
  reject(() => session(symbolKey), 'symbol key', 'symbol key at $')
  const exotic = structuredClone(move)
  exotic.title = new String('Move')
  reject(() => session(exotic), 'boxed string', '$.title')
  const exoticTree = structuredClone(move)
  Object.setPrototypeOf(exoticTree, null)
  reject(() => session(exoticTree), 'null prototype', '$')
  const nullInput = {...{phase: 'Todo', input_event: 'Start'}, extra: undefined}
  reject(() => loadDecision(task)(nullInput), 'undefined input', '$.extra')
})

test('arrays must be dense and free of extra properties', () => {
  const hole = structuredClone(move)
  delete hole.states[1].rows[0]
  assert.throws(() => session(hole), TypeError, 'hole')
  const extraIndex = structuredClone(move)
  extraIndex.states[1].rows[5] = extraIndex.states[1].rows[0]
  assert.throws(() => session(extraIndex), TypeError, 'extra index')
  const extraKey = structuredClone(move)
  extraKey.states[1].rows.note = 'x'
  assert.throws(() => session(extraKey), TypeError, 'extra key')
  const symbolOnArray = structuredClone(move)
  symbolOnArray.states[1].rows[Symbol('n')] = 1
  assert.throws(() => session(symbolOnArray), TypeError, 'symbol on array')
  const hiddenIndex = structuredClone(move)
  Object.defineProperty(hiddenIndex.states[1].rows, '0', {value: hiddenIndex.states[1].rows[0], enumerable: false})
  assert.throws(() => session(hiddenIndex), TypeError, 'hidden index')
  const subclass = structuredClone(move)
  Object.setPrototypeOf(subclass.states, Object.create(Array.prototype))
  rejectPath(() => session(subclass), 'array prototype')
})

function rejectPath(run, path) {
  assert.throws(run, e => e instanceof TypeError && e.message.includes(path), path)
}

test('cycles are rejected and shared subtrees are fine', () => {
  const direct = structuredClone(move)
  direct.ends.rows[0].answer.value.loop = direct
  assert.throws(() => session(direct), e => e instanceof TypeError && e.message.includes('cycle'))
  const shared = {op: 'lit', value: ''}
  const legit = structuredClone(move)
  legit.data[0].initial.expr = shared
  legit.states[1].rows[1].actions[0].value = shared
  assert.deepEqual(session(legit).snapshot(), ready)
  // A wide graph of one bad node is reported once, not expanded.
  const wide = structuredClone(move)
  const bad = {op: 'lit'}
  bad.self = bad
  for (let i = 0; i < 200; i++) wide.data.push({name: 'd' + i, type: 'str', initial: {expr: bad}})
  assert.throws(() => session(wide), e => e instanceof TypeError && e.message.includes('cycle'))
})

test('key order is free, frozen inputs work and later edits do not reach the copy', () => {
  const reorder = value => Array.isArray(value) ? value.map(reorder)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).reverse().map(k => [k, reorder(value[k])])) : value
  const permuted = reorder(move)
  assert.equal(session(permuted).checkpoint().tree, session(move).checkpoint().tree)
  const frozen = deepFreeze(structuredClone(task))
  const decide = loadDecision(frozen)
  assert.deepEqual(decide(deepFreeze({phase: 'Todo', input_event: 'Start'})), decision('InProgress'))
  assert.deepEqual(decide.explain({phase: 'Done', input_event: 'Reopen'}).result, decision('InProgress'))
  const source = structuredClone(move)
  const run = session(source)
  const saved = run.checkpoint()
  source.data[0].initial.expr.value = 'changed'
  source.states[0].rows[0].to = 'Applied'
  assert.deepEqual(run.snapshot(), ready)
  assert.equal(run.checkpoint().tree, saved.tree)
  const loaded = structuredClone(task)
  const fn = loadDecision(loaded)
  loaded.states[0].rows[0].to = 'Reject'
  assert.deepEqual(fn({phase: 'Todo', input_event: 'Start'}), decision('InProgress'))
  const input = {phase: 'Todo', input_event: 'Start'}
  const before = structuredClone(input)
  assert.deepEqual(fn.explain(input).row, 1)
  assert.deepEqual(input, before)
})

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}

test('very deep data is a TypeError, not a RangeError', () => {
  let node = {}
  for (let i = 0; i < 2000; i++) node = {child: node}
  const deep = structuredClone(move)
  deep.title = 'x'
  deep.extraDeep = node
  assert.throws(() => session(deep), e => e instanceof TypeError && e.message.includes('depth'))
})

test('a __proto__ key is an ordinary key and deep equal arrays stay arrays', () => {
  const protoKey = structuredClone(task)
  Object.defineProperty(protoKey.states[0].rows[0], '__proto__', {value: {op: 'lit', value: true}, enumerable: true})
  assert.throws(() => loadDecision(protoKey), TypeError, 'an extra key is still an extra key')
  assert.deepEqual(loadDecision(task)({phase: 'Done', input_event: 'Reopen'}), decision('InProgress'))
  const saved = portable(session(move))
  const roundtrip = resume(move, JSON.parse(JSON.stringify(saved)))
  assert.deepEqual(roundtrip.snapshot(), ready)
  assert.equal(roundtrip.checkpoint().profile, sessionProfile)
  assert.deepEqual(roundtrip.feed('drop', '7').data, {pending: '7'})
  assert.deepEqual(resume(move, JSON.parse(JSON.stringify(roundtrip.checkpoint()))).snapshot().data, {pending: '7'})
})

test('the original load() keeps its contract and is not routed through the copy', () => {
  const plain = load(task)
  const expect = plain({phase: {$variant: 'Phase', name: 'Todo'}, input_event: {$variant: 'InputEvent', name: 'Start'}})
  assert.deepEqual(expect, decision('InProgress'))
  // The old profile reads its tree directly: a getter there is still evaluated, as before.
  const lazy = structuredClone(task)
  let calls = 0
  Object.defineProperty(lazy, 'title', {get() { calls++; return 'Task' }, enumerable: true})
  assert.deepEqual(load(lazy)({phase: {$variant: 'Phase', name: 'Todo'}, input_event: {$variant: 'InputEvent', name: 'Start'}}),
    decision('InProgress'))
  assert.equal(calls, 1)
})

test('decision inputs stay detached from the caller and from each other', () => {
  const decide = loadDecision(task)
  const input = {phase: 'Todo', input_event: 'Start'}
  const before = structuredClone(input)
  assert.deepEqual(decide(input), decision('InProgress'))
  assert.deepEqual(decide.explain(input).row, 1)
  assert.deepEqual(input, before)
  const boxed = {...input}
  boxed.phase = 'Done'
  assert.deepEqual(decide(boxed), decision('Deny'))
})
