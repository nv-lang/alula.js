import {dataOnlyCopy, describeMachine, exact, index, list, requireShape, text} from './shape.mjs'
import {checkValue, readInput, readTypes, variant} from './types.mjs'
import {condition} from './condition.mjs'

// Загружает дерево machine/2 профиля Kanban и возвращает функцию решения.
export function load(machine) {
  return compile(machine, false)
}

// Named enum inputs for decision tables. The existing load() profile remains strict
// and keeps reading the tree it is given; the named profile works on a checked copy.
export function loadDecision(machine) {
  return compile(dataOnlyCopy(machine), true)
}

function compile(machine, named) {
  const versionKeys = Object.hasOwn(machine, 'alula_version') ? ['alula_version'] : []
  exact(machine, ['kind',...versionKeys,'machine','revision','title','types','input',
    'data','parties','initial','states','ends'], 'root')
  // 0.36 and 0.37 preserve the enum-only fork representation and differ only
  // in the version each compiler stamps. The typed and named loaders still
  // enforce their respective input shapes.
  const supported = !versionKeys.length || machine.alula_version === '0.34' ||
    machine.alula_version === '0.36' || machine.alula_version === '0.37' ||
    (named && machine.alula_version === '0.35')
  requireShape(machine.kind === 'machine' && supported, 'kind and version')
  text(machine.machine, 'machine')
  requireShape(Number.isSafeInteger(machine.revision) && machine.revision >= 1 &&
    typeof machine.title === 'string', 'revision and title')
  list(machine.parties, 'parties')
  requireShape(!machine.parties.length, 'no parties')

  const types = readTypes(machine.types)
  const schemaInput = readInput(machine, types, named)
  const {fields} = schemaInput

  exact(machine.ends, ['result','rows'], 'ends')
  const result = machine.ends.result
  requireShape(types.has(result) && [...fields.values()].every(f => f.type !== result) &&
    (named || new Set([...fields.values()].map(f => f.type)).size === fields.size), 'result type')

  const states = index(machine.states, 'states', null)
  list(machine.ends.rows, 'ends.rows', false)
  const answers = new Map()
  for (const row of machine.ends.rows) {
    exact(row, ['state','n','when','answer'], 'ends row')
    const end = states.get(row.state)
    exact(end, ['name','kind','reads'], 'end ' + row.state)
    exact(row.when, ['op','value'], 'ends row when')
    exact(row.answer, ['kind','value'], 'ends row answer')
    requireShape(end.kind === 'end' && Array.isArray(end.reads) && !end.reads.length &&
      row.n === 1 && row.when.op === 'lit' && row.when.value === true &&
      row.answer.kind === 'answer' && !answers.has(row.state), 'ends row ' + row.state)
    answers.set(row.state, variant(row.answer.value, result, types, 'ends row answer'))
  }
  requireShape(answers.size === states.size - 1, 'every other state is an end')

  const fork = states.get(machine.initial)
  exact(fork, ['name','kind','reads','rows'], 'initial state')
  requireShape(fork.kind === 'fork' && Array.isArray(fork.reads), 'initial state kind')
  list(fork.rows, 'initial rows', false)
  const reached = new Set()
  const reads = new Set()
  // Rules keep the row number and target as primitives: no reference to the tree survives.
  const rules = fork.rows.map((row, i) => {
    const last = i === fork.rows.length - 1
    exact(row, ['n','event',last ? 'else' : 'cond','to'], 'fork row')
    exact(row.event, ['kind'], 'fork row event')
    requireShape(row.event.kind === 'now' && row.n === i + 1 && answers.has(row.to) &&
      (!last || row.else === true), 'fork row ' + row.n)
    reached.add(row.to)
    if (last) return {test: () => true, name: answers.get(row.to), n: row.n, to: row.to}
    const [test, used] = condition(row.cond, schemaInput, types)
    for (const key of used) reads.add(key)
    return {test, name: answers.get(row.to), n: row.n, to: row.to}
  })
  // Чтения состояния выводятся из условий: объявленные должны совпадать.
  for (const key of fields.keys()) {
    requireShape(schemaInput.data.has(key) || schemaInput.directReads.has(key), 'unbound input field ' + key)
  }
  requireShape(fork.reads.length === reads.size && new Set(fork.reads).size === reads.size &&
    fork.reads.every(key => reads.has(key)),
    'initial reads')

  // Only one fork is supported. All its targets have already been validated.
  requireShape(reached.size === answers.size, 'unreachable end')
  const names = [...fields.keys()]
  const forkName = fork.name
  const schema = [...fields].map(([key, field]) => [key, field.type])
  // The single validation and row-selection path shared by every public entry.
  const select = input => {
    // The named profile validates and reads a checked copy of the caller's input.
    if (named) input = dataOnlyCopy(input)
    exact(input, names, 'input')
    if (named) {
      input = Object.fromEntries(schema.map(([key, type]) => [key, {$variant:type, name:input[key]}]))
    }
    for (const [key, type] of schema) checkValue(input[key], type, types, 'input ' + key)
    // Первое совпавшее условие; последняя строка — «иначе».
    return rules.find(rule => rule.test(input))
  }
  const decide = input => ({ $variant: result, name: select(input).name })
  // Explanation of the chosen row; only the named decision profile exposes it.
  if (named) decide.explain = input => {
    const rule = select(input)
    return {fork: forkName, row: rule.n, end: rule.to, result: {$variant: result, name: rule.name}}
  }
  if (named) {
    const contract = describeMachine(machine,'alula/decision/1')
    Object.defineProperty(decide,'describe',{value:() => contract})
  }
  return decide
}
