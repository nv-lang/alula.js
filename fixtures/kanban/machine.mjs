function requireShape(ok) {
  if (!ok) throw new TypeError('Unsupported Alula tree or value')
}

function exact(obj, keys) {
  requireShape(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k)))
}

function index(items) {
  requireShape(Array.isArray(items) && items.length > 0)
  const map = new Map()
  for (const item of items) {
    requireShape(typeof item.name === 'string' && item.name && !map.has(item.name))
    map.set(item.name, item)
  }
  return map
}

export function load(machine) {
  exact(machine, ['kind','alula_version','machine','revision','title','types','input',
    'data','parties','initial','states','ends'])
  requireShape(machine.kind === 'machine' && machine.alula_version === '0.34' &&
    Array.isArray(machine.parties) && !machine.parties.length)
  exact(machine.types, ['variants'])
  const types = index(machine.types.variants)
  for (const [name, type] of types) {
    exact(type, ['name','cases'])
    for (const c of type.cases) exact(c, ['name'])
    types.set(name, index(type.cases))
  }
  exact(machine.input, ['fields'])
  const fields = index(machine.input.fields)
  const data = index(machine.data)
  exact(machine.ends, ['result','rows'])
  const result = machine.ends.result
  requireShape(fields.size === 2 && data.size === 2 && types.size === 3 &&
    new Set([...machine.input.fields.map(f => f.type), result]).size === 3 && types.has(result))
  for (const [key, f] of fields) {
    exact(f, ['name','type'])
    const d = data.get(key)
    exact(d, ['name','type','initial'])
    exact(d.initial, ['from_input'])
    requireShape(types.has(f.type) && d.type === f.type && d.initial.from_input === key)
  }

  function variant(node, type) {
    exact(node, ['op','type','name'])
    requireShape(node.op === 'variant' && node.type === type && types.get(type).has(node.name))
    return node.name
  }
  function condition(node) {
    exact(node, ['op','left','right'])
    if (node.op === 'and') {
      const a = condition(node.left), b = condition(node.right)
      return input => a(input) && b(input)
    }
    exact(node.left, ['op','name'])
    const key = node.left.name
    requireShape(node.op === '==' && node.left.op === 'name' && fields.has(key))
    const expected = variant(node.right, fields.get(key).type)
    return input => input[key].name === expected
  }

  const states = index(machine.states)
  const fork = states.get(machine.initial)
  exact(fork, ['name','kind','reads','rows'])
  requireShape(fork.kind === 'fork' && Array.isArray(fork.reads) &&
    fork.reads.every(key => fields.has(key)) && Array.isArray(machine.ends.rows))
  const answers = new Map()
  for (const row of machine.ends.rows) {
    exact(row, ['state','n','when','answer'])
    const end = states.get(row.state)
    exact(end, ['name','kind','reads'])
    exact(row.when, ['op','value'])
    exact(row.answer, ['kind','value'])
    requireShape(end.kind === 'end' && Array.isArray(end.reads) && !end.reads.length &&
      row.n === 1 && row.when.op === 'lit' && row.when.value === true &&
      row.answer.kind === 'answer' && !answers.has(row.state))
    answers.set(row.state, variant(row.answer.value, result))
  }
  requireShape(answers.size === states.size - 1 && Array.isArray(fork.rows) && fork.rows.length)
  const rules = fork.rows.map((row, i) => {
    const last = i === fork.rows.length - 1
    exact(row, ['n','event',last ? 'else' : 'cond','to'])
    exact(row.event, ['kind'])
    requireShape(row.event.kind === 'now' && row.n === i + 1 && answers.has(row.to) &&
      (!last || row.else === true))
    return { test: last ? () => true : condition(row.cond), name: answers.get(row.to) }
  })
  return input => {
    exact(input, [...fields.keys()])
    for (const [key, {type}] of fields) {
      const value = input[key]
      const keys = ['$variant','name']
      if (Object.hasOwn(value, 'fields')) {
        exact(value.fields, [])
        keys.push('fields')
      }
      exact(value, keys)
      requireShape(value.$variant === type && types.get(type).has(value.name))
    }
    return { $variant: result, name: rules.find(rule => rule.test(input)).name }
  }
}

export const start = (phase, event) => ({
  phase: { $variant: 'Phase', name: phase },
  input_event: { $variant: 'InputEvent', name: event }
})
