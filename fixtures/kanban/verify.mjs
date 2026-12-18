import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {load, start} from './machine.mjs'

const tree = JSON.parse(readFileSync('task.json'))
const run = load(tree)
const expected = {
  'Todo Start': process.argv[2] === 'mutation' ? 'Done' : 'InProgress',
  'InProgress Complete': 'Done',
  'InProgress Return': 'Todo',
  'Done Reopen': 'InProgress'
}
const lines = execFileSync('./board', ['matrix'], {encoding:'utf8'}).trim().split('\n')
const pairs = new Set()
for (const line of lines) {
  const [,phase,event,json] = /^(\w+) (\w+) (.+)$/.exec(line)
  const answer = run(start(phase,event))
  const key = phase + ' ' + event
  pairs.add(key)
  assert.deepEqual(answer, JSON.parse(json), key)
  assert.deepEqual(answer, {$variant:'Decision', name:expected[key] ?? 'Deny'}, key)
  console.log(key, answer.name)
}
assert.equal(pairs.size, 12)
assert.equal(lines.length, 12)
const input = start('Todo','Start')
for (const phase of [{$variant:'Decision', name:'Todo'}, {...input.phase,name:'Unknown'},
  {...input.phase,fields:{extra:1}}, {case:'Todo',fields:{}}]) {
  assert.throws(() => run({...input,phase}))
}
assert.throws(() => run({phase:input.phase}))
assert.deepEqual(run({...input,phase:{...input.phase,fields:{}}}),run(input))
for (const change of [{actions:[]},{event:{kind:'wait'}},{to:tree.initial},{cond:{op:'call'}}]) {
  const bad = structuredClone(tree)
  Object.assign(bad.states[0].rows[0],change)
  assert.throws(() => load(bad))
}
const overlap = structuredClone(tree)
const rows = overlap.states[0].rows
rows[2].cond = rows[0].cond
assert.deepEqual(load(overlap)(input),run(input))
console.log('12/12, codec, unsupported nodes, first match OK')
