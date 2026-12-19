import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {load, start} from '../src/index.mjs'
import * as publicApi from '../src/index.mjs'

const tree = JSON.parse(readFileSync(new URL('../fixtures/kanban/task.json', import.meta.url)))
const PHASES = ['Todo','InProgress','Done']
const EVENTS = ['Start','Complete','Return','Reopen']
const expected = {
  'Todo Start': 'InProgress', 'InProgress Complete': 'Done',
  'InProgress Return': 'Todo', 'Done Reopen': 'InProgress'
}
const decision = name => ({$variant: 'Decision', name})
const reject = (label, make) => {
  const bad = structuredClone(tree)
  make(bad)
  assert.throws(() => load(bad), TypeError, label)
}

test('export', () => {
  assert.deepEqual(Object.keys(publicApi).sort(), ['load','loadDecision','start'])
  assert.equal(typeof load(tree), 'function')
  assert.deepEqual(start('Todo','Start'), {
    phase: {$variant: 'Phase', name: 'Todo'},
    input_event: {$variant: 'InputEvent', name: 'Start'}
  })
})

test('12/12 матрица фаза × событие', () => {
  const run = load(tree)
  let n = 0
  for (const phase of PHASES) for (const event of EVENTS) {
    const key = phase + ' ' + event
    assert.deepEqual(run(start(phase, event)), decision(expected[key] ?? 'Deny'), key)
    n++
  }
  assert.equal(n, 12)
})

test('переходы берутся из дерева, не прошиты', () => {
  const other = structuredClone(tree)
  ;[other.states[0].rows[1].to, other.states[0].rows[2].to] = ['Queue', 'Work'] // обмен
  other.states[0].rows[4].to = 'Finish'                    // иначе -> Done
  assert.throws(() => load(other), TypeError) // Redirecting else orphaned Reject.
  other.states[0].rows[3].to = 'Reject'
  const run = load(other)
  assert.deepEqual(run(start('Done','Reopen')), decision('Deny'))
  assert.deepEqual(run(start('InProgress','Complete')), decision('Todo'))
  assert.deepEqual(run(start('InProgress','Return')), decision('InProgress'))
  assert.deepEqual(run(start('Todo','Start')), decision('InProgress')) // строка 1 раньше «иначе»
  assert.deepEqual(run(start('Done','Complete')), decision('Done'))
  assert.deepEqual(run(start('Todo','Reopen')), decision('Done'))
  const swapped = structuredClone(tree)
  swapped.ends.rows[0].answer.value.name = 'Deny'           // ответ конца Queue
  assert.deepEqual(load(swapped)(start('InProgress','Return')), decision('Deny'))
  reject('answer outside result type', bad => { bad.ends.rows[0].answer.value.name = 'Reopen' })
  reject('answer of other type', bad => { bad.ends.rows[0].answer.value.type = 'InputEvent' })
})

test('первое совпадение выигрывает', () => {
  const overlap = structuredClone(tree)
  overlap.states[0].rows[2].cond = overlap.states[0].rows[1].cond
  const input = start('InProgress','Complete')
  assert.deepEqual(load(overlap)(input), load(tree)(input))
})

test('кодек значений входа', () => {
  const run = load(tree)
  const input = start('Todo','Start')
  assert.deepEqual(run({...input, phase: {...input.phase, fields: {}}}), run(input))
  for (const phase of [{$variant: 'Decision', name: 'Todo'}, {...input.phase, name: 'Unknown'},
    {...input.phase, name: 'todo'}, {...input.phase, fields: {extra: 1}},
    {...input.phase, fields: null}, {case: 'Todo', fields: {}}, null, 'Todo', ['Todo']]) {
    assert.throws(() => run({...input, phase}), TypeError)
  }
  for (const bad of [{phase: input.phase}, {...input, extra: 1}, {...input, phase: input.input_event},
    [], null, undefined]) {
    assert.throws(() => run(bad), TypeError)
  }
  assert.throws(() => start('Todo'), TypeError)
  assert.throws(() => run(start('Done')), TypeError)
})

test('неподдерживаемые узлы дерева', () => {
  for (const change of [{actions: []}, {event: {kind: 'wait'}}, {to: tree.initial},
    {to: 'Missing'}, {n: 2}, {cond: {op: 'call'}}, {cond: {op: '!=', left: tree.states[0].rows[0].cond.left,
      right: tree.states[0].rows[0].cond.right}}, {else: true}]) {
    reject(JSON.stringify(change), bad => Object.assign(bad.states[0].rows[0], change))
  }
  reject('root key', bad => { bad.format = 'machine/2' })
  reject('version', bad => { bad.alula_version = '0.33' })
  reject('kind', bad => { bad.kind = 'test' })
  reject('revision', bad => { bad.revision = 1.5 })
  reject('parties', bad => { bad.parties = [{name: 'human'}] })
  reject('types key', bad => { bad.types.records = [] })
  reject('duplicate type', bad => { bad.types.variants.push(structuredClone(bad.types.variants[0])) })
  reject('duplicate case', bad => { bad.types.variants[0].cases.push({name: 'Todo'}) })
  reject('variant of other type', bad => { bad.states[0].rows[0].cond.right.type = 'InputEvent' })
  reject('condition field', bad => { bad.states[0].rows[0].cond.left.name = 'other' })
  reject('field type', bad => { bad.input.fields[0].type = 'Decision' })
  reject('input size', bad => { bad.input.fields.pop() })
  reject('data initial', bad => { bad.data[0].initial.from_input = 'input_event' })
  reject('result', bad => { bad.ends.result = 'Phase' })
  reject('fork reads', bad => { bad.states[0].reads = ['phase'] })
  reject('duplicate masks missing read', bad => { bad.states[0].reads = ['phase','phase'] })
  reject('fork reads', bad => { bad.states[0].reads.push('other') })
  reject('else row renumbered', bad => { bad.states[0].rows.splice(0, 4) })
  reject('else not last', bad => { bad.states[0].rows.unshift({n: 0, event: {kind: 'now'}, else: true, to: 'Reject'}) })
  reject('end reads', bad => { bad.states[1].reads = ['phase'] })
  reject('second fork', bad => { bad.states[1].kind = 'fork' })
  reject('ends when', bad => { bad.ends.rows[0].when.value = false })
  reject('ends answer kind', bad => { bad.ends.rows[0].answer.kind = 'reject' })
  reject('duplicate end row', bad => { bad.ends.rows.push(structuredClone(bad.ends.rows[0])) })
  reject('deep condition', bad => {
    let node = bad.states[0].rows[0].cond
    for (let i = 0; i < 64; i++) node = {op: 'and', left: node, right: node}
    bad.states[0].rows[0].cond = node
  })
  reject('extra state key', bad => { bad.states[0].on_enter = [] })
  assert.throws(() => load(null), TypeError)
  assert.throws(() => load('machine'), TypeError)
})

test('вложенные or, and и != учитывают оба поля и фиксируются при load', () => {
  const copy = structuredClone(tree)
  const rows = copy.states[0].rows
  const {left, right} = rows[0].cond
  right.op = '!='
  rows[0].cond = {op: 'or', left: rows[1].cond.left, right: {op: 'and', left, right}}
  // Только правая ветвь вложенного and читает событие.
  for (const row of rows.slice(1, -1)) row.cond = row.cond.left
  const run = load(copy)
  rows[0].cond.op = 'and'
  right.op = '=='
  assert.deepEqual(run(start('Todo', 'Start')), decision('Deny'))
  assert.deepEqual(run(start('Todo', 'Complete')), decision('InProgress'))
  assert.deepEqual(run(start('InProgress', 'Start')), decision('InProgress'))
})

test('or проверяет также недостижимую ветвь при load', () => {
  for (const change of [{type: 'Phase'}, {name: 'Missing'}, {fields: {}}]) {
    reject(JSON.stringify(change), bad => {
      const row = bad.states[0].rows[0]
      const {left, right} = row.cond
      const always = {op: 'or', left, right: {...left, op: '!='}}
      row.cond = {op: 'or', left: always, right: {...right, op: '!=', right: {...right.right, ...change}}}
    })
  }
})
