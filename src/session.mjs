import {exact, index, list, requireShape, text} from './shape.mjs'

function literal(expr) {
  exact(expr, ['op','value'], 'string literal')
  requireShape(expr.op === 'lit' && typeof expr.value === 'string', 'string literal')
  return expr.value
}

function readData(items) {
  const data = new Map()
  for (const [name, item] of index(items, 'data', ['name','type','initial'])) {
    exact(item.initial, ['expr'], 'initial')
    requireShape(item.type === 'str', 'data type')
    data.set(name, literal(item.initial.expr))
  }
  return data
}

// feed получает только имя сигнала, поэтому оно должно однозначно задавать и сторону.
function readSignals(parties, data) {
  const signals = new Map()
  const ids = new Set()
  const counters = new Set()
  for (const [party, item] of index(parties, 'parties', null)) {
    const human = item.kind === 'human'
    exact(item, ['name','id','kind','signals',...(human ? ['counter'] : [])], 'party')
    requireShape(human || item.kind === 'free_input', 'party kind')
    requireShape(!ids.has(text(item.id, 'party id')), 'duplicate party id')
    ids.add(item.id)
    if (human) {
      const counter = text(item.counter, 'counter')
      requireShape(!data.has(counter) && !counters.has(counter), 'counter collision')
      counters.add(counter)
    }
    for (const [name, signal] of index(item.signals, 'signals', null)) {
      requireShape(!signals.has(name), 'duplicate signal')
      let field = null
      if (Object.hasOwn(signal, 'fields')) {
        exact(signal, ['name','fields'], 'signal')
        const fields = list(signal.fields, 'fields')
        requireShape(fields.length === 1, 'one field')
        exact(fields[0], ['name','type'], 'field')
        requireShape(fields[0].type === 'str', 'field type')
        field = text(fields[0].name, 'field name')
      } else {
        exact(signal, ['name'], 'signal')
      }
      signals.set(name, {party, field})
    }
  }
  return signals
}

function expression(expr, data, reads, binding = null) {
  if (expr.op === 'lit') {
    const value = literal(expr)
    return () => value
  }
  exact(expr, ['op','name'], 'name expression')
  const name = text(expr.name, 'expression name')
  requireShape(expr.op === 'name', 'expression op')
  if (name === binding) return input => input
  requireShape(data.has(name), 'unknown datum')
  reads.add(name)
  return () => data.get(name)
}

function checkReads(state, reads) {
  const declared = list(state.reads, 'reads')
  requireShape(declared.length === reads.size, 'reads count')
  for (const name of declared) requireShape(reads.delete(name), 'unexpected read')
}

function readEnds(ends, states, data) {
  exact(ends, ['result','rows'], 'ends')
  requireShape(ends.result === 'str', 'result')
  const answers = new Map()
  for (const row of list(ends.rows, 'ends rows', false)) {
    exact(row, ['state','n','when','answer'], 'end row')
    const state = states.get(row.state)
    exact(state, ['name','kind','reads'], 'end')
    exact(row.when, ['op','value'], 'when')
    exact(row.answer, ['kind','value'], 'answer')
    requireShape(state.kind === 'end' && !answers.has(row.state) && row.n === 1 &&
      row.when.op === 'lit' && row.when.value === true && row.answer.kind === 'answer', 'end row')
    const reads = new Set()
    answers.set(row.state, expression(row.answer.value, data, reads))
    checkReads(state, reads)
  }
  return answers
}

function readAppeal(state, states, signals, data) {
  exact(state, ['name','kind','party','reads','rows'], 'appeal')
  requireShape(state.kind === 'appeal', 'state kind')
  const rows = new Map()
  const reads = new Set()
  for (const row of list(state.rows, 'rows', false)) {
    const actions = Object.hasOwn(row, 'actions')
    exact(row, ['n','event','to',...(actions ? ['actions'] : [])], 'appeal row')
    const {event, to} = row
    const signal = signals.get(event.name)
    requireShape(row.n === rows.size + 1 && states.has(to) && event.kind === 'signal' &&
      signal && signal.party === state.party && !rows.has(event.name), 'transition')
    let binding = null
    if (signal.field !== null) {
      exact(event, ['kind','name','bind'], 'bound signal')
      exact(event.bind, [signal.field], 'bind')
      binding = text(event.bind[signal.field], 'binding')
      requireShape(!data.has(binding), 'binding shadows datum')
    } else {
      exact(event, ['kind','name'], 'signal event')
    }
    const assignments = []
    for (const action of actions ? list(row.actions, 'actions', false) : []) {
      exact(action, ['do','target','value'], 'assignment')
      const {target} = action
      requireShape(action.do === 'assign' && data.has(target), 'assignment target')
      const value = expression(action.value, data, reads, binding)
      assignments.push(input => data.set(target, value(input)))
    }
    rows.set(event.name, {to, assignments})
  }
  checkReads(state, reads)
  return rows
}

export function session(tree) {
  const version = Object.hasOwn(tree, 'alula_version')
  exact(tree, ['kind',...(version ? ['alula_version'] : []),'machine','revision','title',
    'data','parties','initial','states','ends'], 'root')
  requireShape(tree.kind === 'machine' && (!version || tree.alula_version === '0.34'), 'kind and version')
  text(tree.machine, 'machine')
  requireShape(Number.isSafeInteger(tree.revision) && tree.revision > 0 &&
    typeof tree.title === 'string', 'revision and title')

  const data = readData(tree.data)
  const signals = readSignals(tree.parties, data)
  const states = index(tree.states, 'states', null)
  const answers = readEnds(tree.ends, states, data)
  const appeals = new Map()
  for (const [name, item] of states) {
    if (!answers.has(name)) appeals.set(name, readAppeal(item, states, signals, data))
  }

  let state = tree.initial
  requireShape(appeals.has(state), 'initial appeal')
  const reached = new Set([state])
  for (const name of reached) {
    for (const row of appeals.get(name)?.values() ?? []) reached.add(row.to)
  }
  requireShape(reached.size === states.size, 'unreachable state')

  function snapshot() {
    return {state, data: Object.fromEntries(data), answer: answers.get(state)?.() ?? null}
  }

  function feed(name, input) {
    const signal = signals.get(name)
    requireShape(signal && (signal.field === null ? input === undefined : typeof input === 'string'),
      'signal or input')
    const row = appeals.get(state)?.get(name)
    if (row) {
      for (const assign of row.assignments) assign(input)
      state = row.to
    }
    return snapshot()
  }

  return {feed, snapshot}
}
