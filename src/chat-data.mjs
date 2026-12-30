// Typed values of the chat profile in the JSON form of the core (machine/value.nv):
// null, bool, integer, text and list are the JSON ones; a dict with text keys is a JSON
// object; every other value is an object with one tag key: $dict, $record, $variant, $some.
import {dataOnlyCopy, exact, list, requireShape as check, text} from './shape.mjs'

// The closed list of failure causes of the engine (engine/types.nv). A failure
// outside the list is `NoResult`.
export const FAIL_CODES = Object.freeze(['NoResult','ModelRefused','ConnectionLost','FormNotFixed','Timeout',
  'Cancelled','StoppedByHuman','CeilingReached','MaxTokens','MaxTurnRequests'])

const own = Object.hasOwn
const min = -(1n << 63n)
const bound = /^int>=(-?(?:0|[1-9]\d*))$/
const literals = /^"[^"\\]*"(?: \| "[^"\\]*")+$/
const scalar = new Set(['str','int','bool'])
const reserved = name => scalar.has(name) || bound.test(name) || literals.test(name) || /^[?[{("]/.test(name)
const canonical = value => Array.isArray(value) ? '[' + value.map(canonical).join(',') + ']'
  : value !== null && typeof value === 'object'
    ? '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
    : JSON.stringify(value)

function property(out, key, value) {
  Object.defineProperty(out, key, {value, enumerable: true, writable: true, configurable: true})
}

// Field list -> Map name -> type; unique non-empty names.
function fields(items, detail) {
  const out = new Map()
  for (const item of list(items ?? [], detail)) {
    exact(item, ['name','type'], detail + ' item')
    const name = text(item.name, detail + ' name')
    check(!out.has(name), detail + ' duplicate ' + name)
    out.set(name, text(item.type, detail + ' type'))
  }
  return out
}

// The text of a composite type -> its parts, or null when it is not one.
function parts(type) {
  if (type.startsWith('?')) return {of: type.slice(1)}
  if (type.startsWith('[]')) return {of: type.slice(2)}
  if (type.startsWith('(') && type.endsWith(')')) return {of: type.slice(1,-1)}
  if (!type.startsWith('{') || !type.endsWith('}')) return null
  const body = type.slice(1,-1)
  let depth = 0
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (c === '{' || c === '[') depth++
    else if (c === '}' || c === ']') depth--
    else if (c === ':' && depth === 0) return {key: body.slice(0,i).trim(), value: body.slice(i+1).trim()}
  }
  return null
}

// makeCodec(types) checks the values of a tree against its declared types.
// `types` is the `types` node of the tree: `records` and `variants`, either may be absent.
// decode(type, value) reads the JSON form of the core and returns a fresh copy of the
// value, or throws a TypeError naming the first difference. Nothing is coerced.
export function makeCodec(source) {
  check(source === undefined || source === null || (typeof source === 'object' && !Array.isArray(source)), 'types')
  const types = source ? dataOnlyCopy(source) : {}
  exact(types, ['records','variants'].filter(k => own(types,k)), 'types')
  const declared = new Map()
  for (const item of list(own(types,'records') ? types.records : [], 'records')) {
    exact(item, ['name','fields'], 'record')
    const name = text(item.name, 'record name')
    check(!reserved(name) && !declared.has(name) && name !== 'FailCode', 'record name ' + name)
    declared.set(name, {kind:'record', name, fields: fields(item.fields, 'record ' + name)})
  }
  for (const item of list(own(types,'variants') ? types.variants : [], 'variants')) {
    exact(item, ['name','cases', ...own(item,'values') ? ['values'] : []], 'variant')
    const name = text(item.name, 'variant name')
    check(!reserved(name) && !declared.has(name) && name !== 'FailCode', 'variant name ' + name)
    const cases = new Map()
    for (const c of list(item.cases, 'variant ' + name + ' cases')) {
      exact(c, ['name', ...own(c,'fields') ? ['fields'] : []], 'variant case')
      const caseName = text(c.name, 'variant case name')
      check(!cases.has(caseName), 'variant case ' + caseName)
      cases.set(caseName, own(c,'fields') ? fields(c.fields, 'variant ' + name + ' case ' + caseName) : new Map())
    }
    check(cases.size > 0, 'variant ' + name + ' without cases')
    const values = new Map()
    for (const pair of own(item,'values') ? list(item.values, 'variant ' + name + ' values') : []) {
      list(pair, 'enum value')
      check(pair.length === 2 && cases.get(pair[0])?.size === 0 && !values.has(pair[0]) &&
        typeof pair[1] === 'string' && pair[1].length > 0, 'enum value')
      values.set(pair[0], pair[1])
    }
    declared.set(name, {kind:'variant', name, cases, values})
  }
  declared.set('FailCode', {kind:'variant', name:'FailCode', cases: new Map(FAIL_CODES.map(name => [name, new Map()])),
    values: new Map()})

  // Type text -> resolved descriptor. Every node of a type is resolved before a value is read.
  const descriptors = new Map()
  function schema(type, stack = new Set()) {
    check(typeof type === 'string' && type.length > 0, 'type')
    if (descriptors.has(type)) return descriptors.get(type)
    const part = parts(type)
    let node
    if (part?.of !== undefined) {
      // `?T`, `[]T` and `(T)`: the prefix applies to the whole type on the right.
      stack.add(type)
      const inner = schema(part.of, stack)
      node = type[0] === '?' ? {kind:'optional', of: inner} : type[0] === '[' ? {kind:'list', of: inner} : inner
    } else if (part) {
      stack.add(type)
      node = {kind:'dict', key: schema(part.key, stack), value: schema(part.value, stack)}
    } else if (literals.test(type)) node = {kind:'literal', set: Object.freeze(type.slice(1,-1).split('" | "'))}
    else if (bound.test(type)) node = {kind:'int', min: BigInt(bound.exec(type)[1])}
    else if (scalar.has(type)) node = {kind:type}
    else {
      // A declaration may refer to itself: the name is resolved here, its fields when a value is read.
      check(declared.has(type) && !stack.has(type), 'type ' + type)
      node = declared.get(type)
    }
    descriptors.set(type, node)
    return node
  }
  // True when a map takes text keys and is written as a JSON object.
  const textKey = node => node.kind === 'str' || node.kind === 'literal'

  function decode(type, value) {
    return read(schema(type), dataOnlyCopy(value), String(type))
  }
  function read(node, value, type) {
    switch (node.kind) {
      case 'str': check(typeof value === 'string', type); return value
      case 'bool': check(typeof value === 'boolean', type); return value
      case 'int': check(typeof value === 'number' && BigInt(value) >= (node.min ?? min), type); return value
      case 'literal': check(typeof value === 'string' && node.set.includes(value), type); return value
      case 'optional': {
        if (value === null) return null
        exact(value, ['$some'], type)
        return {$some: read(node.of, value.$some, type.startsWith('?') ? type.slice(1) : type)}
      }
      case 'list': {
        check(Array.isArray(value), type)
        return value.map(item => read(node.of, item, type.slice(2)))
      }
      case 'dict': {
        check(value && typeof value === 'object' && !Array.isArray(value), type)
        const tagged = own(value, '$dict')
        const pairs = []
        if (tagged) {
          exact(value, ['$dict'], type)
          for (const pair of list(value.$dict, type)) {
            list(pair, type + ' entry')
            check(pair.length === 2, type + ' entry')
            pairs.push([read(node.key, pair[0], type), read(node.value, pair[1], type)])
          }
        } else {
          check(textKey(node.key), type)
          for (const [key, item] of Object.entries(value)) {
            check(!key.startsWith('$') && (node.key.kind !== 'literal' || node.key.set.includes(key)), type + ' key')
            pairs.push([key, read(node.value, item, type)])
          }
        }
        const keys = new Set()
        for (const [key] of pairs) {
          const id = canonical(key)
          check(!keys.has(id), type + ' duplicate key')
          keys.add(id)
        }
        return tagged ? {$dict: pairs} : Object.fromEntries(pairs)
      }
      case 'record': {
        exact(value, ['$record','fields'], type)
        check(value.$record === node.name, type)
        exact(value.fields, [...node.fields.keys()], type)
        const out = {}
        for (const [name, field] of node.fields) property(out, name, read(schema(field), value.fields[name], field))
        return {$record: node.name, fields: out}
      }
      case 'variant': {
        const fieldless = value && typeof value === 'object' && node.cases.get(value.name)?.size === 0
        // A case without fields leaves `fields` out; an empty `fields` object is read the same.
        exact(value, fieldless ? [...(own(value,'fields') ? ['fields'] : []), '$variant','name'] : ['$variant','name','fields'], type)
        check(value.$variant === node.name && node.cases.has(value.name), type)
        const fieldsOf = node.cases.get(value.name)
        if (fieldless) exact(value.fields ?? {}, [], type)
        const out = {}
        for (const [name, field] of fieldsOf) property(out, name, read(schema(field), value.fields[name], field))
        return fieldsOf.size ? {$variant: node.name, name: value.name, fields: out} : {$variant: node.name, name: value.name}
      }
      default: return check(false, 'type ' + type)
    }
  }
  // The whole table resolves before the first value: a field of an unknown type fails here.
  for (const definition of declared.values()) for (const field of definition.fields?.values() ?? []) schema(field)
  for (const definition of declared.values())
    for (const fieldsOf of definition.cases?.values() ?? []) for (const field of fieldsOf.values()) schema(field)
  return Object.freeze({decode})
}
