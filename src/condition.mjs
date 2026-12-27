import {exact, requireShape} from './shape.mjs'
import {variant} from './types.mjs'

const MAX_DEPTH = 32

// Условия развилки: and/or над сравнениями имени с вариантом перечисления.
// Возвращает [предикат, читаемые имена].
export function condition(node, schema, types, depth = 0) {
  requireShape(depth < MAX_DEPTH, 'condition depth')
  exact(node, ['op','left','right'], 'condition')
  const {op} = node
  if (op === 'and' || op === 'or') {
    const [a, ra] = condition(node.left, schema, types, depth + 1)
    const [b, rb] = condition(node.right, schema, types, depth + 1)
    const test = op === 'and' ? input => a(input) && b(input) : input => a(input) || b(input)
    return [test, new Set([...ra, ...rb])]
  }
  requireShape(op === '==' || op === '!=', 'condition op')
  // A direct input read never contributes to the state's declared data reads.
  const {fields, data, direct} = schema
  const fromInput = direct && node.left?.op === 'field'
  if (fromInput) {
    exact(node.left, ['op','of','name'], 'input field')
    exact(node.left.of, ['op','name'], 'input record')
    requireShape(node.left.of.op === 'name' && node.left.of.name === 'input', 'input record')
  } else {
    exact(node.left, ['op','name'], 'condition left')
    requireShape(node.left.op === 'name' && data.has(node.left.name), 'condition name')
  }
  const key = node.left.name
  requireShape(fields.has(key), 'unknown input field')
  if (fromInput) schema.directReads.add(key)
  const expected = variant(node.right, fields.get(key).type, types, 'condition right')
  const test = op === '=='
    ? input => input[key].name === expected
    : input => input[key].name !== expected
  return [test, new Set(fromInput ? [] : [key])]
}
