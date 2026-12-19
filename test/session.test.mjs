import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {session} from '../src/session.mjs'

const fixture = path => JSON.parse(readFileSync(new URL('../fixtures/' + path, import.meta.url)))
const tree = fixture('move/move.json')
const scenario = fixture('move/move.alula.test.json')
const ready = {state: 'Ready', data: {pending: ''}, answer: null}
const waiting = pending => ({state: 'Waiting', data: {pending}, answer: null})
const applied = pending => ({state: 'Applied', data: {pending}, answer: pending})

test('Move follows all seven CLI checkpoints on each replay', () => {
  const expected = [ready, waiting('7'), waiting('7'), waiting('7'), ready, waiting('8'), applied('8')]
  assert.equal(scenario.machine, tree.machine)
  assert.equal(scenario.steps.length, expected.length)
  assert.deepEqual(scenario.steps[0].event, {kind: 'start'})
  assert.equal(scenario.steps[2].do, 'advance')
  assert.equal(scenario.steps[2].ms, 60000)
  assert.equal(scenario.steps[3].do, 'pump')
  for (let replay = 0; replay < 2; replay++) {
    const run = session(tree)
    for (const [i, step] of scenario.steps.entries()) {
      const {event, expect} = step
      // Construction starts the session. CLI clock and pump steps are observation points only.
      const result = step.do === 'feed' && event.kind === 'signal'
        ? run.feed(event.name, event.input)
        : run.snapshot()
      assert.deepEqual(result, expected[i], 'step ' + (i + 1))
      assert.deepEqual(run.snapshot(), expected[i])
      assert.equal(result.state, expect.state)
      if (expect.data) assert.deepEqual(result.data, expect.data)
      if (expect.outcome) assert.equal('answer:' + result.answer, expect.outcome)
    }
  }
})

test('stale and repeated signals preserve the selection and final answer', () => {
  const run = session(tree)
  assert.deepEqual(run.feed('confirm'), ready)
  assert.deepEqual(run.feed('cancel'), ready)
  assert.deepEqual(run.feed('drop', 'A'), waiting('A'))
  assert.deepEqual(run.feed('drop', 'B'), waiting('A'))
  assert.deepEqual(run.feed('confirm'), applied('A'))
  assert.deepEqual(run.feed('confirm'), applied('A'))
  assert.deepEqual(run.feed('cancel'), applied('A'))
  assert.deepEqual(run.feed('drop', 'B'), applied('A'))
  assert.deepEqual(run.snapshot(), applied('A'))
})

test('sessions and previously returned snapshots own independent data', () => {
  const first = session(tree)
  const second = session(tree)
  const initial = first.snapshot()
  const selected = first.feed('drop', 'A')
  assert.deepEqual(initial, ready)
  assert.deepEqual(second.snapshot(), ready)
  const copy = first.snapshot()
  Reflect.set(copy.data, 'pending', 'B')
  Reflect.set(copy, 'state', 'Applied')
  assert.deepEqual(selected, waiting('A'))
  assert.deepEqual(first.snapshot(), waiting('A'))
  Reflect.set(selected.data, 'pending', 'C')
  assert.deepEqual(first.feed('confirm'), applied('A'))
  const saved = second.feed('drop', 'D')
  assert.deepEqual(second.feed('cancel'), ready)
  assert.deepEqual(saved, waiting('D'))
  assert.deepEqual(first.snapshot(), applied('A'))
})

test('unknown signals and invalid payloads throw without advancing', () => {
  const run = session(tree)
  for (const input of [undefined, null, 7, {card: '7'}, ['7']]) {
    assert.throws(() => run.feed('drop', input), TypeError)
    assert.deepEqual(run.snapshot(), ready)
  }
  run.feed('drop', '7')
  for (const args of [['unknown'], ['confirm', ''], ['cancel', null]]) {
    assert.throws(() => run.feed(...args), TypeError)
    assert.deepEqual(run.snapshot(), waiting('7'))
  }
})

test('signal, field, binding, data and state names come from the AST', () => {
  const names = new Map(Object.entries({
    Move: 'Review', Ready: 'Open', Waiting: 'Reviewing', Applied: 'Done',
    drop: 'select', confirm: 'accept', cancel: 'reset', pending: 'choice',
    card: 'item', picked: 'selected', ui: 'picker', reviewer: 'owner',
    reviewer_attempt: 'owner_attempt'
  }))
  const renamed = JSON.parse(JSON.stringify(tree), (_, value) => names.get(value) ?? value)
  const drop = renamed.states[0].rows[0]
  drop.event.bind = {item: 'selected'}
  const run = session(renamed)
  const open = {state: 'Open', data: {choice: ''}, answer: null}
  assert.deepEqual(run.snapshot(), open)
  assert.throws(() => run.feed('drop', 'x'), TypeError)
  assert.deepEqual(run.feed('select', 'x'), {state: 'Reviewing', data: {choice: 'x'}, answer: null})
  assert.deepEqual(run.feed('reset'), open)
  run.feed('select', 'y')
  assert.deepEqual(run.feed('accept'), {state: 'Done', data: {choice: 'y'}, answer: 'y'})
})

test('changing destinations preserves the actions attached to each row', () => {
  const changed = structuredClone(tree)
  const [confirm, cancel] = changed.states[1].rows
  confirm.to = 'Ready'
  cancel.to = 'Applied'
  const run = session(changed)
  run.feed('drop', 'A')
  assert.deepEqual(run.feed('confirm'), {...ready, data: {pending: 'A'}})
  run.feed('drop', 'B')
  assert.deepEqual(run.feed('cancel'), applied(''))
})

test('reject unsupported or inconsistent ASTs at construction', () => {
  assert.throws(() => session(fixture('kanban/task.json')), TypeError)
  for (const mutate of [
    ast => { ast.states[0].rows[0].to = 'Missing' },
    ast => { ast.states[0].rows[0].actions[0].value.name = 'unbound' },
    ast => { ast.states[1].rows[1].actions[0].target = 'missing' },
    ast => { ast.ends.rows[0].answer.value.name = 'missing' }
  ]) {
    const bad = structuredClone(tree)
    mutate(bad)
    assert.throws(() => session(bad), TypeError, mutate.toString())
  }
})
