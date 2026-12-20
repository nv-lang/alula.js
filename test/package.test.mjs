import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {load,loadDecision,start} from 'alula'
import {session} from 'alula/session'

const fixture = name => JSON.parse(readFileSync(new URL('../fixtures/'+name,import.meta.url)))

test('local package entry points work without a DOM or a host',()=>{
  const task = fixture('kanban/task.json')
  const input = {phase:'Todo',input_event:'Start'}
  const decide = loadDecision(task)
  const expected = load(task)(start('Todo','Start'))
  assert.deepEqual(decide(input),expected)
  assert.deepEqual(decide.explain(input).result,expected)
  const machine = session(fixture('move/move.json'))
  assert.equal(machine.feed('drop','7').state,'Waiting')
  assert.equal(machine.feed('confirm').answer,'7')
})
