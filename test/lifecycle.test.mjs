import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {resume, session, sessionProfile} from '../src/session.mjs'

const fixture = path => JSON.parse(readFileSync(new URL('../fixtures/' + path, import.meta.url)))
const tree = fixture('move/move.json')
const ready = {state: 'Ready', data: {pending: ''}, answer: null}
const waiting = pending => ({state: 'Waiting', data: {pending}, answer: null})
const applied = pending => ({state: 'Applied', data: {pending}, answer: pending})
const selected = (from, row, snapshot) => ({status: 'applied', from, row, snapshot})
const passed = (from, snapshot) => ({status: 'ignored', from, row: null, snapshot})
// The checkpoint tree text, or null when the compiler rejects the tree.
const treeText = source => {
  try { return portable(session(source)).tree } catch { return null }
}
// The host hands the checkpoint over as JSON.
const portable = run => JSON.parse(JSON.stringify(run.checkpoint()))

// Move with a self-loop: the first row of Ready keeps the state, a new row goes on.
function selfLoop() {
  const changed = structuredClone(tree)
  changed.parties[0].signals.push({name: 'go'})
  changed.states[0].rows[0].to = 'Ready'
  changed.states[0].rows.push({n: 2, event: {kind: 'signal', name: 'go'}, to: 'Waiting'})
  return changed
}

test('transition reports the selected row, not a changed state', () => {
  assert.equal(sessionProfile, 'alula/session/1')
  const run = session(tree)
  assert.deepEqual(run.transition('confirm'), passed('Ready', ready))
  assert.deepEqual(run.transition('cancel'), passed('Ready', ready))
  assert.deepEqual(run.transition('drop', 'A'), selected('Ready', 1, waiting('A')))
  assert.deepEqual(run.transition('drop', 'B'), passed('Waiting', waiting('A')))
  assert.deepEqual(run.transition('cancel'), selected('Waiting', 2, ready))
  run.feed('drop', 'A')
  assert.deepEqual(run.transition('confirm'), selected('Waiting', 1, applied('A')))
  assert.deepEqual(run.transition('confirm'), passed('Applied', applied('A')))
  assert.deepEqual(run.transition('cancel'), passed('Applied', applied('A')))
  assert.deepEqual(run.transition('drop', 'B'), passed('Applied', applied('A')))
  assert.deepEqual(run.snapshot(), applied('A'))
})

test('an explicit row into the same state is applied', () => {
  const same = selfLoop()
  // nova-alula 0.34.1 compiles the same source into these rows and runs them.
  assert.deepEqual([same.parties[0].signals, same.states[0].rows[0].to, same.states[0].rows[1]],
    [[{name: 'drop', fields: [{name: 'card', type: 'str'}]}, {name: 'go'}], 'Ready',
      {n: 2, event: {kind: 'signal', name: 'go'}, to: 'Waiting'}])
  const loop = session(same)
  assert.deepEqual(loop.transition('drop', '7'), selected('Ready', 1, {...ready, data: {pending: '7'}}))
  assert.deepEqual(loop.transition('drop', '8'), selected('Ready', 1, {...ready, data: {pending: '8'}}))
  assert.deepEqual(loop.transition('confirm'), passed('Ready', {...ready, data: {pending: '8'}}))
  assert.deepEqual(loop.transition('go'), selected('Ready', 2, waiting('8')))
  assert.deepEqual(loop.transition('confirm'), selected('Waiting', 1, applied('8')))
})

test('feed and transition share one path', () => {
  const byFeed = session(tree)
  const byTransition = session(tree)
  assert.deepEqual(byFeed.feed('drop', 'A'), byTransition.transition('drop', 'A').snapshot)
  byFeed.feed('cancel')
  byTransition.transition('cancel')
  assert.deepEqual(byFeed.snapshot(), byTransition.snapshot())
  byFeed.feed('drop', 'B')
  byTransition.transition('drop', 'B')
  assert.deepEqual(byFeed.feed('confirm'), byTransition.transition('confirm').snapshot)
  assert.deepEqual(byFeed.snapshot(), byTransition.snapshot())
})

test('invalid signals and fields throw TypeError before any change', () => {
  const run = session(tree)
  const loop = session(selfLoop())
  for (const args of [['unknown'], ['drop'], ['drop', 7], ['drop', null], ['drop', {card: '7'}],
    ['drop', ['7']], ['confirm', ''], ['cancel', 'x'], [], [null], ['']]) {
    for (const other of [run, loop]) {
      assert.throws(() => other.feed(...args), TypeError, 'feed ' + String(args))
      assert.throws(() => other.transition(...args), TypeError, 'transition ' + String(args))
      assert.deepEqual(other.snapshot(), ready)
    }
  }
  run.feed('drop', '7')
  for (const args of [['unknown'], ['drop'], ['confirm', ''], ['cancel', null]]) {
    assert.throws(() => run.transition(...args), TypeError, String(args))
    assert.deepEqual(run.snapshot(), waiting('7'))
  }
})

test('checkpoint and resume restore every lifecycle step', () => {
  const run = session(tree)
  const steps = [ready, waiting('7'), ready, waiting('8'), applied('8')]
  const signals = [['drop', '7'], ['cancel'], ['drop', '8'], ['confirm']]
  for (const [i, expected] of steps.entries()) {
    const saved = portable(run)
    assert.deepEqual(run.snapshot(), expected, 'step ' + i)
    const restored = resume(tree, saved)
    assert.deepEqual(restored.snapshot(), expected, 'restored step ' + i)
    assert.deepEqual(portable(restored), saved, 'the restored session gives the same checkpoint')
    if (signals[i]) assert.deepEqual(restored.feed(...signals[i]), run.feed(...signals[i]))
    else for (const args of [['drop', '9'], ['cancel'], ['confirm']]) {
      assert.deepEqual(restored.transition(...args), run.transition(...args), String(args))
      assert.deepEqual(restored.transition(...args).status, 'ignored')
    }
    // A restart from a restart of the same checkpoint.
    const twice = resume(tree, portable(resume(tree, saved)))
    assert.deepEqual(twice.snapshot(), expected, 'restart step ' + i)
  }
  const cancelled = session(tree)
  cancelled.feed('drop', '7')
  cancelled.feed('cancel')
  const back = resume(tree, portable(cancelled))
  assert.deepEqual(back.snapshot(), ready)
  assert.deepEqual(back.feed('drop', '9'), waiting('9'))
})

test('resume rejects other profiles, trees, states and data', () => {
  const run = session(tree)
  run.feed('drop', '7')
  const saved = portable(run)
  const reject = change => {
    const bad = structuredClone(saved)
    change(bad)
    assert.throws(() => resume(tree, bad), TypeError, change.toString())
  }
  reject(bad => { bad.profile = 'alula/session/2' })
  reject(bad => { bad.profile = 'alula/kanban/1' })
  reject(bad => { delete bad.profile })
  reject(bad => { bad.answer = '7' })
  reject(bad => { bad.extra = 0 })
  reject(bad => { bad.tree = saved.tree + ' ' })
  reject(bad => { bad.tree = JSON.stringify(tree) })
  reject(bad => { bad.tree = 7 })
  reject(bad => { bad.state = 'Missing' })
  reject(bad => { bad.state = 7 })
  reject(bad => { bad.data = {pending: '7', extra: ''} })
  reject(bad => { bad.data = {} })
  reject(bad => { bad.data = {pending: 7} })
  reject(bad => { bad.data = {pending: null} })
  reject(bad => { bad.data = ['7'] })
  assert.throws(() => resume(tree, null), TypeError)
  assert.throws(() => resume(tree, {...saved, tree: undefined}), TypeError)
  assert.throws(() => resume(tree, {...saved, state: undefined}), TypeError)
  assert.deepEqual(resume(tree, saved).snapshot(), waiting('7'))
})

test('the same machine name with other semantics, version or revision does not resume', () => {
  const run = session(tree)
  const saved = portable(run)
  for (const mutate of [
    other => { other.states[1].rows[1].to = 'Applied' },
    other => {
      other.parties[0].signals[0].fields[0].name = 'item'
      other.states[0].rows[0].event.bind = {item: 'picked'}
    },
    other => { other.parties[1].counter = 'other_attempt' },
    other => { other.revision = 2 },
    other => { other.alula_version = '0.33' },
    other => { other.title = other.title + '!' },
    other => { other.data[0].initial.expr.value = 'x' },
    other => { other.ends.rows[0].answer.value = {op: 'lit', value: 'fixed'} }
  ]) {
    const other = structuredClone(tree)
    mutate(other)
    assert.equal(other.machine, tree.machine)
    // Another version does not compile at all; anything else must bind another tree.
    assert.notEqual(treeText(other), saved.tree, 'the checkpoint binds the change')
    assert.throws(() => resume(other, saved), TypeError, mutate.toString())
  }
  assert.deepEqual(resume(structuredClone(tree), saved).snapshot(), ready)
})

test('object key order is free in the tree and fixed in the checkpoint', () => {
  const reorder = value => Array.isArray(value)
    ? value.map(reorder)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).reverse().map(key => [key, reorder(value[key])]))
      : value
  const permuted = reorder(tree)
  assert.deepEqual(permuted, tree)
  assert.notEqual(JSON.stringify(permuted), JSON.stringify(tree))
  assert.equal(treeText(permuted), treeText(tree))
  const saved = portable(session(permuted))
  assert.deepEqual(resume(tree, saved).snapshot(), ready)
  assert.deepEqual(resume(permuted, portable(session(tree))).snapshot(), ready)
  // A checkpoint text with permuted keys is not the closed form.
  const reordered = reorder(JSON.parse(saved.tree))
  assert.throws(() => resume(tree, {...saved, tree: JSON.stringify(reordered)}), TypeError)
  // Arrays keep their order: swapped rows give another tree or fail the compiler.
  const swapped = structuredClone(tree)
  swapped.states[1].rows.reverse()
  swapped.states[1].rows.forEach((row, i) => { row.n = i + 1 })
  assert.notEqual(treeText(swapped), saved.tree)
  assert.throws(() => resume(swapped, saved), TypeError)
  swapped.states[1].rows.forEach((row, i) => { row.n = 2 - i })
  assert.throws(() => session(swapped), TypeError, 'row numbers stay bound to their position')
})

test('the answer is computed from data, never taken from the checkpoint', () => {
  const run = session(tree)
  run.feed('drop', '7')
  run.feed('confirm')
  const saved = portable(run)
  assert.deepEqual(resume(tree, saved).snapshot(), applied('7'))
  assert.deepEqual(resume(tree, {...saved, data: {pending: 'Z'}}).snapshot(), applied('Z'))
  assert.deepEqual(resume(tree, {...saved, state: 'Applied'}).snapshot(), applied('7'))
  assert.deepEqual(resume(tree, {...saved, state: 'Waiting'}).snapshot(), waiting('7'))
  for (const answer of ['8', 7, null]) {
    assert.throws(() => resume(tree, {...saved, answer}), TypeError)
  }
  const forged = {...saved, state: 'Applied', data: {pending: 7}}
  assert.throws(() => resume(tree, forged), TypeError)
})

test('resumed sessions, checkpoints, results and source trees stay isolated', () => {
  const source = structuredClone(tree)
  const first = session(source)
  first.feed('drop', 'A')
  const saved = portable(first)
  const text = JSON.stringify(saved)
  const second = resume(source, saved)
  assert.equal(JSON.stringify(saved), text, 'resume leaves the checkpoint alone')
  // The source tree may change after compilation.
  source.states[1].rows[0].to = 'Ready'
  source.data[0].initial.expr.value = 'x'
  assert.deepEqual(second.feed('confirm'), applied('A'))
  assert.deepEqual(first.snapshot(), waiting('A'))
  assert.equal(portable(first).tree, saved.tree, 'the checkpoint keeps its tree')
  // The checkpoint may change after resume.
  const third = resume(tree, JSON.parse(text))
  saved.data.pending = 'Q'
  saved.state = 'Applied'
  saved.tree = '{}'
  assert.deepEqual(third.feed('confirm'), applied('A'))
  // Returned values are fresh copies.
  const copy = third.snapshot()
  Reflect.set(copy.data, 'pending', 'B')
  Reflect.set(copy, 'answer', 'B')
  const point = third.checkpoint()
  Reflect.set(point.data, 'pending', 'B')
  Reflect.set(point, 'state', 'Ready')
  assert.deepEqual(third.snapshot(), applied('A'))
  const again = resume(tree, third.checkpoint())
  const step = again.transition('cancel')
  assert.equal(step.status, 'ignored')
  Reflect.set(step.snapshot.data, 'pending', 'C')
  Reflect.set(step.snapshot, 'answer', 'C')
  Reflect.set(step, 'from', 'Ready')
  assert.deepEqual(again.snapshot(), applied('A'))
  // Independent instances from one checkpoint.
  const left = resume(tree, JSON.parse(text))
  const right = resume(tree, JSON.parse(text))
  assert.deepEqual(left.feed('confirm'), applied('A'))
  assert.deepEqual(right.feed('cancel'), ready)
  assert.deepEqual(right.feed('drop', 'D'), waiting('D'))
  assert.deepEqual(left.snapshot(), applied('A'))
  assert.deepEqual(left.checkpoint().data, {pending: 'A'})
  assert.deepEqual(right.checkpoint().data, {pending: 'D'})
  assert.deepEqual(session(tree).snapshot(), ready)
})

test('checkpoint text is the canonical JSON of the tree', () => {
  const canonical = value => Array.isArray(value)
    ? '[' + value.map(canonical).join(',') + ']'
    : value !== null && typeof value === 'object'
      ? '{' + Object.keys(value).sort()
        .map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
      : JSON.stringify(value)
  const point = session(tree).checkpoint()
  assert.deepEqual(Object.keys(point), ['profile', 'tree', 'state', 'data'])
  assert.equal(point.tree, canonical(tree))
  assert.deepEqual(JSON.parse(point.tree), tree)
  assert.equal(point.profile, sessionProfile)
})
