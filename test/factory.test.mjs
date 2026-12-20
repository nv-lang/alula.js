import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as root from 'alula'
import {loadSession, resume, session, sessionProfile} from 'alula/session'

const tree = () => JSON.parse(readFileSync(new URL('../fixtures/move/move.json', import.meta.url)))
const copy = value => JSON.parse(JSON.stringify(value))

test('the loaded session model is private to the subpath and has no live instance state', () => {
  assert.equal(Object.hasOwn(root, 'loadSession'), false)
  const factory = loadSession(tree())
  assert.deepEqual(Object.keys(factory).sort(), ['create','resume'])
  assert.ok(Object.isFrozen(factory))
  const {create} = factory
  const left = create()
  const right = create()
  const initial = left.checkpoint()
  assert.equal(initial.profile, sessionProfile)
  left.feed('drop', 'A')
  right.feed('drop', 'B')
  const waiting = left.checkpoint()
  right.feed('cancel')
  assert.deepEqual(right.checkpoint(), initial)
  assert.deepEqual(left.checkpoint(), waiting)
  assert.equal(left.transition('confirm').snapshot.answer, 'A')
  assert.equal(right.feed('drop', 'C').state, 'Waiting')
  assert.equal(right.feed('confirm').answer, 'C')
  assert.deepEqual(create().checkpoint(), initial)
})

test('parallel restores, saved data and source sessions cannot overwrite each other', () => {
  const {create, resume: restore} = loadSession(tree())
  const first = create()
  first.feed('drop', 'draft')
  const saved = copy(first.checkpoint())
  const second = restore(saved)
  const third = restore(saved)
  first.feed('cancel')
  saved.data.pending = 'outside'
  saved.state = 'Applied'
  second.snapshot().data.pending = 'leak'
  second.checkpoint().data.pending = 'leak'
  const settled = second.transition('confirm')
  settled.snapshot.data.pending = 'leak'
  assert.equal(second.snapshot().answer, 'draft')
  assert.equal(third.snapshot().state, 'Waiting')
  assert.equal(third.snapshot().data.pending, 'draft')
  assert.equal(third.feed('cancel').state, 'Ready')
  assert.equal(first.snapshot().state, 'Ready')
  assert.equal(second.snapshot().answer, 'draft')
})

test('load once, use the captured tree for all later creates and restores', () => {
  const source = tree()
  const factory = loadSession(source)
  const expected = session(source)
  expected.feed('drop', 'x')
  const point = expected.checkpoint()
  source.states[0].rows = []
  source.data[0].initial.expr.value = 'changed'
  source.title = source.machine = 'Different'
  Object.defineProperty(source, 'revision', {get() { throw Error('tree read after loading') }})
  const instance = factory.create()
  assert.equal(instance.snapshot().data.pending, '')
  instance.feed('drop', 'x')
  assert.deepEqual(instance.checkpoint(), point)
  assert.equal(factory.resume(point).feed('confirm').answer, 'x')
})

test('one-shot and loaded APIs exchange checkpoints in either direction at every step', () => {
  const source = tree()
  const reordered = Object.fromEntries(Object.entries(source).reverse())
  const factory = loadSession(reordered)
  const direct = session(source)
  const cached = factory.create()
  for (const args of [['drop','8'],['drop','9'],['cancel'],['drop',''],['confirm'],['cancel']]) {
    const one = resume(source, copy(cached.checkpoint()))
    const two = factory.resume(copy(direct.checkpoint()))
    const expected = direct.transition(...args)
    for (const other of [one,two,cached]) {
      assert.deepEqual(other.transition(...args), expected)
      assert.deepEqual(other.checkpoint(), direct.checkpoint())
    }
  }
  assert.equal(cached.snapshot().answer, '')
})

test('each restore checks the full profile, tree and plain data without reading getters', () => {
  const source = tree()
  const factory = loadSession(source)
  const correct = factory.create().checkpoint()
  const another = tree()
  another.states[0].rows[0].actions[0].value = {op:'lit', value:'fixed'}
  assert.equal(another.revision, source.revision)
  const wrong = loadSession(another).create().checkpoint()
  let reads = 0
  const accessor = copy(correct)
  Object.defineProperty(accessor.data, 'pending', {enumerable:true, get() { reads++; return 'hi' }})
  for (const bad of [null, wrong, accessor, {...correct, answer:'injected'},
    {...correct, profile:'alula/session/2'}, {...correct,state:'NoSuchState'},
    {...correct, data:{}}, {...correct, data:{pending:null}}, {...correct,data:{pending:'',extra:0}}]) {
    assert.throws(() => factory.resume(bad), TypeError)
    assert.deepEqual(factory.resume(correct).checkpoint(), correct)
  }
  assert.equal(reads, 0)
  assert.throws(() => loadSession({...source, alula_version:'0.99'}), TypeError)
  assert.throws(() => loadSession({...source, states:[]}), TypeError)
})
