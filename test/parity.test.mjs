import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {load, start} from '../src/index.mjs'

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const tree = read('../fixtures/kanban/task.json')
const matrix = read('data/kanban-matrix.json')
const {mutations} = read('data/mutations.json')
const codec = read('data/codec-cases.json')
const nova = read('data/nova-reference.json')
const key = pair => `${pair.phase} ${pair.event}`
const decision = name => ({$variant: 'Decision', name})
const base = matrix.pairs.map(pair => pair.decision)
const run = load(tree)

function apply(tree, ops) {
  for (const op of ops) {
    const keys = op.path.split('.'), last = keys.pop()
    const node = keys.reduce((node, key) => (assert.ok(node && typeof node === 'object', `the path ${op.path} is in the fixture`), node[key]), tree)
    assert.ok(node && typeof node === 'object', `the path ${op.path} is in the fixture`)
    if (op.remove) {
      assert.ok(Object.hasOwn(node, last), `the path ${op.path} is in the fixture`)
      Array.isArray(node) ? node.splice(+last, 1) : delete node[last]
    } else node[last] = op.value
  }
  return tree
}

const twin = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value, (key, value) =>
  ({Phase: 'InputEvent', Todo: 'Start', InputEvent: 'Phase', Start: 'Todo'})[value] ?? value))

function decide(input) {
  const saved = structuredClone(input)
  const answer = run(input)
  assert.deepEqual(input, saved, 'the input is not changed')
  return answer
}

test('start builds the input of the two fields', () => {
  assert.deepEqual(start('Todo', 'Start'), {
    phase: {$variant: 'Phase', name: 'Todo'},
    input_event: {$variant: 'InputEvent', name: 'Start'}
  })
  assert.notEqual(start('Todo', 'Start'), start('Todo', 'Start'), 'every call builds a new input')
  for (const {phase, event} of matrix.pairs) {
    const input = start(phase, event)
    assert.deepEqual(Object.keys(input).sort(), ['input_event', 'phase'], key({phase, event}))
    assert.deepEqual([input.phase.name, input.input_event.name], [phase, event], key({phase, event}))
  }
})

test('load reads the tree once and leaves it alone', () => {
  const original = structuredClone(tree)
  const copy = structuredClone(tree)
  const decideCopy = load(copy)
  copy.states[0].rows.splice(0, 4)
  copy.types.variants[0].cases[0].name = 'Renamed'
  assert.deepEqual(decideCopy(start('Done', 'Reopen')), decision('InProgress'), 'a later edit of the tree does not reach the decision function')
  assert.deepEqual(tree, original, 'the fixture is not changed')
  for (const {phase, event} of matrix.pairs) decide(start(phase, event))
  assert.deepEqual(tree, original, 'the fixture is not changed by a call')
})

test('the matrix is the full product of the phases and the events of the tree', () => {
  const cases = name => tree.types.variants.find(type => type.name === name).cases.map(c => c.name)
  const [phase, event] = tree.input.fields.map(field => cases(field.type))
  const pairs = new Set(matrix.pairs.map(key))
  assert.equal(pairs.size, matrix.pairs.length)
  assert.deepEqual([...pairs].sort(), phase.flatMap(p => event.map(e => `${p} ${e}`)).sort())
  assert.equal(tree.types.variants.find(type => type.name === tree.ends.result).name, 'Decision')
  assert.deepEqual(matrix.pairs.filter(pair => pair.decision !== 'Deny').map(key).sort(),
    ['Done Reopen', 'InProgress Complete', 'InProgress Return', 'Todo Start'])
})

test('12 pairs: the decision of every phase and event', t => {
  for (const {phase, event, decision: name} of matrix.pairs) {
    assert.deepEqual(decide(start(phase, event)), decision(name), key({phase, event}))
  }
  t.diagnostic(`${matrix.pairs.length} of ${matrix.pairs.length} pairs agree with test/data/kanban-matrix.json`)
})

test('the order and the repetition of the calls change nothing', () => {
  const reversed = structuredClone(matrix.pairs).reverse()
  for (const pair of [...reversed, ...reversed]) {
    assert.deepEqual(decide(start(pair.phase, pair.event)), decision(pair.decision), key(pair))
  }
  const frozen = pair => Object.freeze({
    phase: Object.freeze({$variant: 'Phase', name: pair.phase}),
    input_event: Object.freeze({$variant: 'InputEvent', name: pair.event})
  })
  for (const pair of matrix.pairs) {
    assert.deepEqual(run(frozen(pair)), decision(pair.decision), key(pair))
  }
})

test('an input that is not the record of the two fields is rejected', () => {
  const input = start('Todo', 'Start')
  const wrong = [undefined, null, 'Todo', 42, true, [], [input], new Map(Object.entries(input)),
    {...input, input_event: undefined}, {...input, phase: undefined},
    {phase: input.phase}, {input_event: input.input_event}, {...input, extra: input.phase},
    {...input, Phase: input.phase, input_event: input.input_event}]
  for (const value of wrong) assert.throws(() => run(value), Error)
  assert.deepEqual(decide(structuredClone(input)), decision('InProgress'))
})

test('codec: a value outside the type of its field is rejected, an empty `fields` is accepted', t => {
  let rejected = 0, accepted = 0
  const of = (phase, event) => matrix.pairs.find(pair => pair.phase === phase && pair.event === event)
  for (const field of ['phase', 'input_event']) {
    for (const c of codec.cases) {
      for (const event of tree.types.variants.find(type => type.name === 'InputEvent').cases.map(c => c.name)) {
        const input = start('Done', event)
        const value = field === 'phase' ? c.value : twin(c.value)
        if (c.remove) delete input[field]
        else input[field] = structuredClone(value)
        const label = `${field}: ${c.id}: ${event}`
        if (!c.accept) {
          assert.throws(() => run(input), Error, label)
          rejected++
        } else {
          const pair = field === 'phase' ? of(value.name, event) : of('Done', value.name)
          assert.deepEqual(decide(input), decision(pair.decision), label)
          accepted++
        }
      }
    }
  }
  assert.ok(rejected && accepted)
  t.diagnostic(`${rejected} rejected and ${accepted} accepted values`)
})

test('mutations: a tree outside the profile is rejected at load', t => {
  const rejected = mutations.filter(m => m.expect === 'reject')
  assert.equal(new Set(mutations.map(m => m.id)).size, mutations.length, 'the ids are unique')
  for (const m of rejected) {
    const mutant = structuredClone(tree)
    apply(mutant, m.ops)
    assert.notDeepEqual(mutant, tree, `${m.id} changes the fixture`)
    assert.throws(() => load(mutant), Error, m.id)
  }
  assert.deepEqual(run(start('Todo', 'Start')), decision('InProgress'), 'a rejected tree leaves the loaded one intact')
  t.diagnostic(`${rejected.length} of ${rejected.length} rejected at load: ` +
    `${rejected.filter(m => m.why === 'nova').length} that alula 0.34.1 refuses too, ${rejected.filter(m => m.why === 'profile').length} of the profile`)
})

test('mutations: a tree inside the profile decides as the tree says', t => {
  const accepted = mutations.filter(m => m.expect !== 'reject')
  for (const m of accepted) {
    const mutant = structuredClone(tree)
    apply(mutant, m.ops)
    assert.notDeepEqual(mutant, tree, `${m.id} changes the fixture`)
    assert.equal(m.expect.length, matrix.pairs.length, `${m.id} lists every pair`)
    const decideMutant = load(mutant)
    matrix.pairs.forEach((pair, i) => {
      assert.deepEqual(decideMutant(start(pair.phase, pair.event)), decision(m.expect[i]), `${m.id}: ${key(pair)}`)
    })
    assert.equal(m.expect.every((name, i) => name === base[i]), !!m.equivalent,
      `${m.id} is marked equivalent exactly when its decisions are those of the fixture`)
  }
  const changed = accepted.filter(m => !m.equivalent).length
  assert.ok(changed && changed < accepted.length, 'the set has both changing and equivalent mutants')
  t.diagnostic(`${accepted.length} accepted: ${changed} change the decisions, ${accepted.length - changed} are equivalent`)
})

test('the data agree with Nova-Alula 0.34.1', t => {
  const fixture = readFileSync(new URL('../fixtures/kanban/task.json', import.meta.url))
  assert.equal(createHash('sha256').update(fixture).digest('hex'), nova.tree_sha256,
    'the fixture tree is the one alula 0.34.1 compiled from task.alula.md')
  assert.deepEqual(Object.fromEntries(matrix.pairs.map(pair => [key(pair), pair.decision])), nova.pairs)
  assert.deepEqual(Object.keys(nova.accepted).sort(), mutations.filter(m => m.expect !== 'reject').map(m => m.id).sort())
  for (const m of mutations) {
    if (m.expect === 'reject') assert.equal(m.why === 'nova', nova.refused.includes(m.id), `${m.id}: why against the verdict of alula check`)
    else assert.deepEqual(m.expect, nova.accepted[m.id], `${m.id}: the decisions against the answers of alula run`)
  }
  const refusedValues = codec.cases.filter(c => !c.accept).map(c => c.id)
  assert.deepEqual([...new Set(nova.codec_refused)].sort(), refusedValues.slice().sort())
  assert.equal(nova.codec_refused.length, 2 * refusedValues.length, 'every value ran on both fields')
  t.diagnostic(`${nova.tool}: ${Object.keys(nova.pairs).length} pairs, ${Object.keys(nova.accepted).length} accepted mutants, ` +
    `${nova.refused.length} refused and ${mutations.length - Object.keys(nova.accepted).length - nova.refused.length} profile trees, ` +
    `${nova.codec_refused.length / 2} refused values on both fields`)
})

test('a decision touches no network, timer or source evaluation', () => {
  const names = ['fetch', 'setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask', 'Function', 'WebSocket', 'XMLHttpRequest']
  const saved = Object.fromEntries(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]))
  const refuse = name => function() { assert.fail(`${name} during a decision`) }
  try {
    for (const name of names) Object.defineProperty(globalThis, name, {value: refuse(name), configurable: true, writable: true})
    const decide = load(structuredClone(tree))
    assert.deepEqual(decide(start('Todo', 'Start')), decision('InProgress'))
  } finally {
    for (const name of names) {
      if (saved[name]) Object.defineProperty(globalThis, name, saved[name])
      else delete globalThis[name]
    }
  }
  assert.equal(typeof setTimeout, 'function')
})
