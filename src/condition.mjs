import {exact, requireShape} from './shape.mjs'
import {variant} from './types.mjs'

const MAX_DEPTH = 32

// Условие развилки: `и` из сравнений `имя == Тип.Вариант`.
// Возвращает [предикат, читаемые имена].
export function condition(node, fields, types, depth = 0) {
  requireShape(depth < MAX_DEPTH, 'condition depth')
  exact(node, ['op','left','right'], 'condition')
  if (node.op === 'and') {
    const [a, ra] = condition(node.left, fields, types, depth + 1)
    const [b, rb] = condition(node.right, fields, types, depth + 1)
    return [input => a(input) && b(input), new Set([...ra, ...rb])]
  }
  requireShape(node.op === '==', 'condition op')
  exact(node.left, ['op','name'], 'condition left')
  const key = node.left.name
  requireShape(node.left.op === 'name' && fields.has(key), 'condition name')
  const expected = variant(node.right, fields.get(key).type, types, 'condition right')
  return [input => input[key].name === expected, new Set([key])]
}
