import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {load,loadDecision,start} from '../src/index.mjs'

const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url)))
const task = read('../fixtures/kanban/task.json')
const {pairs} = read('./data/kanban-matrix.json')

test('named inputs match the original codec and detach from the tree', () => {
  const tree = structuredClone(task)
  const run = loadDecision(tree)
  tree.input.fields[0].type = 'Changed'
  tree.states.length = 0
  const original = load(task)
  for (const {phase,event} of pairs) {
    const input = Object.freeze({phase,input_event:event})
    assert.deepEqual(run(input),original(start(phase,event)))
  }
  for (const bad of [{},start('Todo','Start'),{phase:'Todo',input_event:'bad'},
    {phase:'Todo',input_event:'Start',extra:0}]) assert.throws(() => run(bad), TypeError)
})

test('a third input can share an enum and affect the first matching row', () => {
  const tree = structuredClone(task)
  tree.input.fields.push({name:'previous',type:'Phase'})
  tree.data.push({name:'previous',type:'Phase',initial:{from_input:'previous'}})
  const fork = tree.states.find(s => s.kind === 'fork')
  fork.reads.push('previous')
  fork.rows[0].cond = {op:'and',left:fork.rows[0].cond,right:{op:'==',
    left:{op:'name',name:'previous'},right:{op:'variant',type:'Phase',name:'Done'}}}
  assert.throws(() => load(tree), TypeError)
  const run = loadDecision(tree)
  const input = {phase:'Todo',input_event:'Start'}
  assert.equal(run({...input,previous:'Done'}).name,'InProgress')
  assert.equal(run({...input,previous:'Todo'}).name,'Deny')
  assert.throws(() => run(input),TypeError)
  assert.throws(() => run({...input,previous:'Start'}),TypeError)
  fork.reads.pop()
  assert.throws(() => loadDecision(tree),TypeError)
})
