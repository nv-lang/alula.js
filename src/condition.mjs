import {exact, requireShape} from './shape.mjs'
import {variant} from './types.mjs'

const MAX_DEPTH = 32

// Условия развилки: and/or над сравнениями имени с вариантом перечисления.
// Возвращает [предикат, читаемые имена].
export function condition(node, fields, types, depth = 0) {
  requireShape(depth < MAX_DEPTH, 'condition depth')
  exact(node, ['op','left','right'], 'condition')
  const {op} = node
  if (op === 'and' || op === 'or') {
    const [a, ra] = condition(node.left, fields, types, depth + 1)
    const [b, rb] = condition(node.right, fields, types, depth + 1)
    const test = op === 'and' ? input => a(input) && b(input) : input => a(input) || b(input)
    return [test, new Set([...ra, ...rb])]
  }
  requireShape(op === '==' || op === '!=', 'condition op')
  exact(node.left, ['op','name'], 'condition left')
  const key = node.left.name
  requireShape(node.left.op === 'name' && fields.has(key), 'condition name')
  const expected = variant(node.right, fields.get(key).type, types, 'condition right')
  const test = op === '=='
    ? input => input[key].name === expected
    : input => input[key].name !== expected
  return [test, new Set([key])]
}
