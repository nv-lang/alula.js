import {exact, index, list, requireShape, text} from './shape.mjs'

// Перечисления без полей: `variants` -> имя -> набор имён вариантов.
export function readTypes(node) {
  exact(node, ['variants'], 'types')
  const types = new Map()
  for (const [name, type] of index(node.variants, 'types.variants', ['name','cases'])) {
    exact(type, ['name','cases'], 'type ' + name)
    list(type.cases, 'type ' + name + ' cases', false)
    types.set(name, new Set(index(type.cases, 'type ' + name).keys()))
  }
  return types
}

// Вход: поля перечислений; данные зеркалят их из входа.
export function readInput(machine, types, named = false) {
  exact(machine.input, ['fields'], 'input')
  const fields = index(machine.input.fields, 'input.fields', ['name','type'])
  const data = index(machine.data, 'data', ['name','type','initial'])
  requireShape(fields.size === data.size && (named || fields.size === 2), 'matching input and data')
  for (const [key, f] of fields) {
    exact(f, ['name','type'], 'field ' + key)
    const d = data.get(key)
    exact(d, ['name','type','initial'], 'data ' + key)
    exact(d.initial, ['from_input'], 'data ' + key)
    requireShape(types.has(f.type) && d.type === f.type && d.initial.from_input === key,
      'field ' + key)
  }
  return fields
}

export function variant(node, type, types, detail) {
  exact(node, ['op','type','name'], detail)
  requireShape(node.op === 'variant' && node.type === type && types.get(type).has(node.name), detail)
  return node.name
}

// Значение перечисления без полей: {$variant, name[, fields: {}]}.
export function checkValue(value, type, types, detail) {
  const keys = ['$variant','name']
  if (value && typeof value === 'object' && Object.hasOwn(value, 'fields')) {
    exact(value.fields, [], detail + ' fields')
    keys.push('fields')
  }
  exact(value, keys, detail)
  requireShape(value.$variant === type && types.get(type).has(value.name), detail)
}
