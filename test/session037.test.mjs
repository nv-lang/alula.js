import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {assertContract} from 'alula/contract'
import {loadSession} from 'alula/session'
import {compareNative037} from './native-session/native-session.test.mjs'

const read = name => JSON.parse(readFileSync(
  new URL('./native-session/fixtures/037/' + name + '.json', import.meta.url)
))

test('0.37 exposes Note metadata for UI and distinguishes an empty answer from a pending one', () => {
  const factory = loadSession(read('note'))
  const contract = {
    profile: 'alula/session/1',
    alula_version: '0.37',
    machine: 'Note',
    revision: 1,
    initial: 'Draft',
    data: [{name: 'note', type: 'str'}],
    states: [{name: 'Draft', kind: 'appeal'}, {name: 'Review', kind: 'appeal'}, {name: 'Done', kind: 'end'}],
    parties: [
      {name: 'ui', id: 'ui', kind: 'free_input', signals: [
        {name: 'edit', fields: [{name: 'text', type: 'str'}]}, {name: 'send', fields: []}
      ]},
      {name: 'reviewer', id: 'reviewer', kind: 'human', signals: [
        {name: 'confirm', fields: []}, {name: 'cancel', fields: []}
      ]}
    ],
    ends: {result: 'str'}
  }
  assert.equal(assertContract(factory, contract), factory)
  assert.throws(() => assertContract(factory, {...contract, alula_version: '0.34'}), TypeError)
  assert.ok(Object.isFrozen(factory.describe().parties[0].signals[0].fields[0]))
  const note = factory.create()
  assert.deepEqual(note.transition('edit', ''), {
    status: 'applied', row: 1, from: 'Draft', snapshot: {state: 'Draft', data: {note: ''}, answer: null}
  })
  assert.equal(note.feed('send').answer, null)
  assert.equal(note.feed('confirm').answer, '')
})

test('0.37 Move checkpoints resume only against the same tree', () => {
  const tree = read('move')
  const factory = loadSession(tree)
  const move = factory.create()
  move.feed('drop', 'карточка 🪁')
  const saved = JSON.parse(JSON.stringify(move.checkpoint()))
  const restored = loadSession(read('move')).resume(saved)
  assert.deepEqual(restored.snapshot(), move.snapshot())
  assert.equal(restored.feed('confirm').answer, 'карточка 🪁')
  assert.equal(move.snapshot().state, 'Waiting')
  const older = loadSession({...tree, alula_version: '0.34'})
  assert.throws(() => older.resume(saved), TypeError)
  assert.throws(() => factory.resume(older.create().checkpoint()), TypeError)
  const edited = read('move')
  edited.title = 'Edited'
  assert.throws(() => loadSession(edited).resume(saved), TypeError)
})

test('0.37 retains the strict session tree and input boundaries', () => {
  const tree = read('move')
  for (const version of ['0.33', '0.35', '0.36.0', '0.37.0', '0.38', 0.37, null]) {
    assert.throws(() => loadSession({...tree, alula_version: version}), TypeError)
  }
  for (const mutate of [
    tree => { tree.input = {fields: []} },
    tree => { tree.states[0].rows[0].event.bind.extra = 'picked' },
    tree => { tree.states[0].rows[0].actions[0].do = 'emit' },
    tree => { tree.states[0].rows[0].to = 'Missing' },
    tree => { tree.parties[0].signals[0].fields[0].type = 'bool' }
  ]) {
    const changed = structuredClone(tree)
    mutate(changed)
    assert.throws(() => loadSession(changed), TypeError)
  }
  const accessor = Object.defineProperty(structuredClone(tree), 'alula_version', {
    enumerable: true, get: () => assert.fail('version getter ran')
  })
  assert.throws(() => loadSession(accessor), TypeError)

  const move = loadSession(tree).create()
  const before = move.snapshot()
  for (const args of [['unknown'], ['drop'], ['drop', {card: 'x'}], ['confirm', 'x']]) {
    assert.throws(() => move.feed(...args), TypeError)
    assert.throws(() => move.transition(...args), TypeError)
    assert.deepEqual(move.snapshot(), before)
  }
})

compareNative037()
