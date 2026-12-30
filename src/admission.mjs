import {loadDecision} from './machine.mjs'
import {dataOnlyCopy, requireShape} from './shape.mjs'

const domains = new Map([
  ['Backlog', ['Empty', 'Waiting']],
  ['Capacity', ['Full', 'Available']],
  ['Plan', ['Idle', 'Defer', 'Reserve']]
])
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function accepts(value, type) {
  return record(value) && Object.hasOwn(value, '$variant') && Object.hasOwn(value, 'name') &&
    value.$variant === type && domains.get(type).includes(value.name) &&
    Object.keys(value).every(key => ['$variant', 'name', 'fields'].includes(key)) &&
    (!Object.hasOwn(value, 'fields') || (record(value.fields) && !Object.keys(value.fields).length))
}

function refusal(field, reason) {
  return {state: 'Choose', outcome: 'refusal:NoResult', open: [], sent: [],
    journal: [{code: 'input_rejected', params: {reason, field}}]}
}

// One native start observation. Read the entire input before evaluating the fork.
export function loadAdmission(machine) {
  const tree = dataOnlyCopy(machine)
  const decision = loadDecision(tree)
  const fields = tree.input.fields
  requireShape(tree.alula_version === '0.38' && tree.machine === 'Admission' &&
    tree.revision === 1 && tree.initial === 'Choose' && tree.ends.result === 'Plan' &&
    fields.length === 2 && fields[0].name === 'backlog' && fields[0].type === 'Backlog' &&
    fields[1].name === 'capacity' && fields[1].type === 'Capacity', 'Admission schema')
  requireShape(tree.types.variants.length === domains.size &&
    tree.types.variants.every(({name, cases}) => domains.get(name)?.length === cases.length &&
      cases.every(item => domains.get(name).includes(item.name))), 'Admission enums')

  return function run(input) {
    const values = dataOnlyCopy(input)
    requireShape(record(values) && Object.keys(values).every(key =>
      key === 'backlog' || key === 'capacity'), 'Admission input')
    const named = {}
    for (const {name, type} of fields) {
      if (!Object.hasOwn(values, name)) return refusal(name, 'missing')
      if (!accepts(values[name], type)) return refusal(name, 'type')
      named[name] = values[name].name
    }
    const {end, result} = decision.explain(named)
    return {state: end, outcome: 'answer:' + JSON.stringify(result), open: [], sent: [], journal: []}
  }
}
