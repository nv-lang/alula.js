import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {load, loadDecision} from '../src/index.mjs'

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)))
const task = read('../fixtures/kanban/task.json')
const forkOf = tree => tree.states.find(state => state.kind === 'fork')
const cmp = (field, name) => ({op:'==', left:{op:'name', name:field}, right:{op:'variant', type:'Phase', name}})
const fork = (row, end, name) => ({fork:'Choose', row, end, result:{$variant:'Decision', name}})

test('the profile tree names the fork, the first matching row, its end and the result', () => {
  const {explain} = loadDecision(task)
  const cases = [
    ['Todo','Start', fork(1,'Work','InProgress')],
    ['InProgress','Complete', fork(2,'Finish','Done')],
    ['InProgress','Return', fork(3,'Queue','Todo')],
    ['Done','Reopen', fork(4,'Work','InProgress')],
    ['Todo','Complete', fork(5,'Reject','Deny')],
    ['Done','Return', fork(5,'Reject','Deny')]
  ]
  for (const [phase, event, expected] of cases) {
    assert.deepEqual(explain({phase, input_event:event}), expected, phase + ' ' + event)
  }
})

test('rows that share an end are told apart by their number, not by the result', () => {
  const decide = loadDecision(task)
  const first = decide.explain({phase:'Todo', input_event:'Start'})
  const fourth = decide.explain({phase:'Done', input_event:'Reopen'})
  assert.equal(first.end, fourth.end)
  assert.deepEqual(first.result, fourth.result)
  assert.equal(first.row, 1)
  assert.equal(fourth.row, 4)
  for (const input of [{phase:'Todo', input_event:'Start'}, {phase:'Done', input_event:'Reopen'}]) {
    assert.deepEqual(decide(input), decide.explain(input).result)
    assert.notEqual(decide(input), decide.explain(input).result)
  }
})

test('a row of another shape between the rows takes priority by order only', () => {
  const tree = structuredClone(task)
  const state = forkOf(tree)
  const rows = state.rows
  rows.splice(1, rows.length - 1,
    {n:2, event:{kind:'now'}, to:'Finish', cond:{op:'and', left:cmp('phase','Todo'),
      right:{op:'!=', left:{op:'name', name:'input_event'},
        right:{op:'variant', type:'InputEvent', name:'Start'}}}},
    {n:3, event:{kind:'now'}, to:'Queue', cond:{op:'or', left:cmp('phase','Done'),
      right:{op:'==', left:{op:'name', name:'input_event'},
        right:{op:'variant', type:'InputEvent', name:'Reopen'}}}},
    {n:4, event:{kind:'now'}, 'else':true, to:'Reject'})
  const {explain} = loadDecision(tree)
  assert.deepEqual(explain({phase:'Todo', input_event:'Start'}), fork(1,'Work','InProgress'))
  assert.deepEqual(explain({phase:'Todo', input_event:'Complete'}), fork(2,'Finish','Done'))
  assert.deepEqual(explain({phase:'Done', input_event:'Start'}), fork(3,'Queue','Todo'))
  assert.deepEqual(explain({phase:'InProgress', input_event:'Reopen'}), fork(3,'Queue','Todo'))
  assert.deepEqual(explain({phase:'InProgress', input_event:'Start'}), fork(4,'Reject','Deny'))
})

test('the loaded explanation ignores every later change of the source tree', () => {
  const tree = structuredClone(task)
  const decide = loadDecision(tree)
  const state = forkOf(tree)
  tree.initial = 'Reject'
  state.name = 'Renamed'
  state.rows.forEach(row => { row.n = 99; row.to = 'Queue' })
  tree.states.find(s => s.name === 'Finish').name = 'Elsewhere'
  const reject = tree.ends.rows.find(row => row.state === 'Reject')
  reject.state = 'Finish'
  reject.answer.value.name = 'Done'
  tree.types.variants[2].cases[0].name = 'Changed'
  tree.input.fields.length = 0
  assert.deepEqual(decide.explain({phase:'Todo', input_event:'Start'}), fork(1,'Work','InProgress'))
  assert.deepEqual(decide.explain({phase:'Todo', input_event:'Complete'}), fork(5,'Reject','Deny'))
  assert.deepEqual(decide({phase:'Todo', input_event:'Start'}), {$variant:'Decision', name:'InProgress'})
})

test('a changed answer of explain() does not reach the next call', () => {
  const decide = loadDecision(task)
  const first = decide.explain({phase:'Todo', input_event:'Start'})
  first.result.name = 'Deny'
  first.row = 5
  first.end = 'Reject'
  first.fork = 'Renamed'
  const second = decide.explain({phase:'Todo', input_event:'Start'})
  assert.deepEqual(second, fork(1,'Work','InProgress'))
  assert.notEqual(second, first)
  assert.notEqual(second.result, first.result)
  decide({phase:'Todo', input_event:'Start'}).name = 'Deny'
  assert.deepEqual(decide.explain({phase:'Todo', input_event:'Start'}), fork(1,'Work','InProgress'))
})

test('an invalid input throws the same error as the decision and names no row', () => {
  const decide = loadDecision(task)
  for (const bad of [undefined, null, 'Todo', [], {}, {phase:'Todo'}, {phase:'Todo', input_event:'Start', extra:'Todo'},
    {phase:'Todo', input_event:'bad'}, {phase:'bad', input_event:'Start'}, {phase:'Start', input_event:'Start'},
    {phase:{$variant:'Phase', name:'Todo'}, input_event:'Start'}]) {
    assert.throws(() => decide(bad), TypeError)
    assert.throws(() => decide.explain(bad), TypeError)
  }
  assert.deepEqual(decide.explain({phase:'Todo', input_event:'Start'}), fork(1,'Work','InProgress'))
})

test('load() keeps its contract and does not explain', () => {
  const run = load(task)
  assert.equal(run.explain, undefined)
  const input = {phase:{$variant:'Phase', name:'Todo'}, input_event:{$variant:'InputEvent', name:'Start'}}
  assert.deepEqual(run(input), {$variant:'Decision', name:'InProgress'})
  assert.deepEqual(Object.keys(run), [])
  const tree = structuredClone(task)
  forkOf(tree).rows[0].n = 2
  assert.throws(() => load(tree), TypeError)
  assert.throws(() => loadDecision(tree), TypeError)
})
