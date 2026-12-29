import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {assertContract} from 'alula/contract'
import {loadSession} from 'alula/session'
import {compareNative038} from './native-session/native-session.test.mjs'

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url)))
const tree = (folder, name) => read(folder === ''
  // The 0.34 trees: Move of the package, Note beside its scenarios.
  ? (name === 'move' ? '../fixtures/move/move.json' : './native-session/fixtures/note/note.alula.json')
  : './native-session/fixtures/' + folder + '/' + name + '.json')

test('0.38 exposes Note metadata for UI and distinguishes an empty answer from a pending one', () => {
  const factory = loadSession(tree('038', 'note'))
  const contract = {
    profile: 'alula/session/1',
    alula_version: '0.38',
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
  for (const other of ['0.34', '0.36', '0.37', '0.39']) {
    assert.throws(() => assertContract(factory, {...contract, alula_version: other}), TypeError)
  }
  assert.equal(factory.describe().alula_version, '0.38')
  assert.ok(Object.isFrozen(factory.describe().parties[0].signals[0].fields[0]))
  const note = factory.create()
  assert.deepEqual(note.transition('edit', ''), {
    status: 'applied', row: 1, from: 'Draft', snapshot: {state: 'Draft', data: {note: ''}, answer: null}
  })
  assert.equal(note.feed('send').answer, null)
  assert.equal(note.feed('confirm').answer, '')
})

test('0.38 Move checkpoints resume only against the same tree', () => {
  const move = tree('038', 'move')
  const factory = loadSession(move)
  const run = factory.create()
  run.feed('drop', 'карточка 🪁')
  const saved = JSON.parse(JSON.stringify(run.checkpoint()))
  const restored = loadSession(tree('038', 'move')).resume(saved)
  assert.deepEqual(restored.snapshot(), run.snapshot())
  assert.equal(restored.feed('confirm').answer, 'карточка 🪁')
  assert.equal(run.snapshot().state, 'Waiting')
  const edited = tree('038', 'move')
  edited.title = 'Edited'
  assert.throws(() => loadSession(edited).resume(saved), TypeError)
})

// A checkpoint carries its whole tree. The trees of 0.34, 0.36 and 0.37 are the same machines
// compiled by an older CLI: neither side of a checkpoint resumes against the other.
test('0.38 checkpoints stay apart from 0.34, 0.36 and 0.37 on both sides', () => {
  for (const name of ['move', 'note']) {
    const current = loadSession(tree('038', name))
    const point = session => {
      const run = session.create()
      const field = name === 'move' ? 'drop' : 'edit'
      run.feed(field, name === 'move' ? 'карточка 🪁' : 'текст 🪁')
      return JSON.parse(JSON.stringify(run.checkpoint()))
    }
    const mine = point(current)
    const field = name === 'move' ? 'confirm' : 'send'
    assert.doesNotThrow(() => loadSession(tree('038', name)).resume(structuredClone(mine)).feed(field))
    for (const folder of ['', '036', '037']) {
      const older = tree(folder, name)
      assert.notEqual(older.alula_version, '0.38')
      const foreign = point(loadSession(older))
      assert.throws(() => loadSession(older).resume(structuredClone(mine)), TypeError, name + ' 0.38 point into ' + folder)
      assert.throws(() => current.resume(structuredClone(foreign)), TypeError, name + ' ' + folder + ' point into 0.38')
      // A point resumes against its own tree before and after the refusals.
      assert.doesNotThrow(() => loadSession(older).resume(structuredClone(foreign)).feed(field))
      assert.doesNotThrow(() => loadSession(tree('038', name)).resume(structuredClone(mine)).feed(field))
    }
  }
})

test('0.38 sessions reject 0.39 and malformed trees and inputs', () => {
  const move = tree('038', 'move')
  // 0.37 is supported by the shared branch; 0.39 is the next version, refused here.
  for (const version of ['0.33', '0.35', '0.39', '0.38.0', 0.38, null]) {
    assert.throws(() => loadSession({...move, alula_version: version}), TypeError, String(version))
  }
  for (const mutate of [
    tree => { tree.input = {fields: []} },
    tree => { tree.states[0].rows[0].event.bind.extra = 'picked' },
    tree => { tree.states[0].rows[0].actions[0].do = 'emit' },
    tree => { tree.states[0].rows[0].to = 'Missing' },
    tree => { tree.parties[0].signals[0].fields[0].type = 'bool' }
  ]) {
    const changed = structuredClone(move)
    mutate(changed)
    assert.throws(() => loadSession(changed), TypeError)
  }
  const accessor = Object.defineProperty(structuredClone(move), 'alula_version', {
    enumerable: true, get: () => assert.fail('version getter ran')
  })
  assert.throws(() => loadSession(accessor), TypeError)

  const run = loadSession(move).create()
  const before = run.snapshot()
  for (const args of [['unknown'], ['drop'], ['drop', {card: 'x'}], ['confirm', 'x']]) {
    assert.throws(() => run.feed(...args), TypeError)
    assert.throws(() => run.transition(...args), TypeError)
    assert.deepEqual(run.snapshot(), before)
  }
})

compareNative038()
