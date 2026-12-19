import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {load, start} from '../src/index.mjs'

const tree = JSON.parse(readFileSync(new URL('../fixtures/kanban/task.json', import.meta.url)))

test('machine/2 defaults an omitted version to 0.34', () => {
  const implicit = structuredClone(tree)
  delete implicit.alula_version
  const run = load(implicit)
  const expected = load(tree)
  for (const phase of ['Todo', 'InProgress', 'Done']) {
    for (const event of ['Start', 'Complete', 'Return', 'Reopen']) {
      const input = start(phase, event)
      assert.deepEqual(run(input), expected(input))
    }
  }
  for (const bad of [null, '', false, undefined]) {
    assert.throws(() => load({...implicit, alula_version: bad}), TypeError)
  }
})

for (const [index, target, missing] of [[1, 'Queue', 'Finish'], [4, 'Finish', 'Reject']]) {
  test('reject unreachable end ' + missing, () => {
    const bad = structuredClone(tree)
    bad.states[0].rows[index].to = target
    assert.throws(() => load(bad), TypeError)
  })
}
