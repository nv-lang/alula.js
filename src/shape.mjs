// Строгая проверка формы дерева: любое отклонение от профиля — TypeError.
export class Unsupported extends TypeError {
  constructor(detail) {
    super('Unsupported Alula tree or value: ' + detail)
  }
}

export function requireShape(ok, detail) {
  if (!ok) throw new Unsupported(detail)
}

// Объект без прототипа сверх Object, ровно с перечисленными ключами.
export function exact(obj, keys, detail) {
  requireShape(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.getPrototypeOf(obj) === Object.prototype &&
    Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k)), detail)
}

export function text(value, detail) {
  requireShape(typeof value === 'string' && value.length > 0, detail)
  return value
}

export function list(value, detail, empty = true) {
  requireShape(Array.isArray(value) && (empty || value.length > 0), detail)
  return value
}

// Limits of the data-only copy for the newer profiles (session, loadDecision).
// Container depth counts the root as level 1; primitives add nothing.
export const MAX_DATA_DEPTH = 64
// Extra cost charged for every repeated reference to an already copied subtree.
// Plain JSON without shared objects never touches this budget.
export const MAX_DATA_SHARE = 1048576

// Copy of strictly JSON-like data for the newer profiles: only own enumerable data
// properties are read, through property descriptors; getters are never called.
// Hidden keys, symbols, getters, prototypes other than Object/Array, sparse arrays,
// cycles and non-JSON values are rejected with a TypeError naming the path.
// Shared subtrees are allowed, copied once and charged to the sharing budget.
export function dataOnlyCopy(value) {
  return copyValues(value,false)
}

// Only the operation API can carry a signed integer outside the safe Number range.
export function operationCopy(value) {
  return copyValues(value,true)
}

function copyValues(value,allowInteger) {
  // node -> null while being copied (a cycle), then {copy, weight, height}
  const copies = new Map()
  let extra = 0
  function copy(node, path, depth) {
    if (node === null || typeof node !== 'object') {
      requireShape((allowInteger && typeof node === 'bigint') || node === null || typeof node === 'boolean' || typeof node === 'string' ||
        (typeof node === 'number' && Number.isSafeInteger(node)), 'data value at ' + path)
      return {copy: node, weight: 1 + (typeof node === 'string' ? node.length : 0), height: 0}
    }
    if (copies.has(node)) {
      const done = copies.get(node)
      requireShape(done !== null, 'data cycle at ' + path)
      // The same subtree at another place: check its full height from here and charge its weight.
      requireShape(depth + done.height - 1 <= MAX_DATA_DEPTH, 'data depth at ' + path)
      extra += done.weight
      requireShape(extra <= MAX_DATA_SHARE, 'shared data budget at ' + path)
      return done
    }
    requireShape(depth <= MAX_DATA_DEPTH, 'data depth at ' + path)
    copies.set(node, null)
    const made = Array.isArray(node) ? array(node, path, depth) : record(node, path, depth)
    copies.set(node, made)
    return made
  }
  function array(node, path, depth) {
    requireShape(Object.getPrototypeOf(node) === Array.prototype, 'array prototype at ' + path)
    const length = node.length
    const keys = Reflect.ownKeys(node)
    // Density: the own keys are exactly length and the dense indices 0..length-1.
    requireShape(Number.isInteger(length) && length >= 0 && length <= 2 ** 32 - 1 &&
      keys.length === length + 1, 'array length at ' + path)
    const items = []
    let weight = 1
    let height = 1
    for (let i = 0; i < length; i++) {
      const d = Object.getOwnPropertyDescriptor(node, String(i))
      requireShape(d && d.enumerable && Object.hasOwn(d, 'value'), 'array item at ' + path + '[' + i + ']')
      const part = copy(d.value, path + '[' + i + ']', depth + 1)
      items.push(part.copy)
      weight += part.weight
      height = Math.max(height, part.height + 1)
    }
    return {copy: items, weight, height}
  }
  function record(node, path, depth) {
    requireShape(Object.getPrototypeOf(node) === Object.prototype, 'object prototype at ' + path)
    const keys = Reflect.ownKeys(node)
    const out = {}
    let weight = 1
    let height = 1
    for (const key of keys) {
      requireShape(typeof key !== 'symbol', 'symbol key at ' + path)
      const d = Object.getOwnPropertyDescriptor(node, key)
      requireShape(d.enumerable && Object.hasOwn(d, 'value'), 'data property at ' + path + keyPath(key))
      const part = copy(d.value, path + keyPath(key), depth + 1)
      Object.defineProperty(out, key, {value: part.copy, enumerable: true, writable: true, configurable: true})
      weight += key.length + part.weight
      height = Math.max(height, part.height + 1)
    }
    return {copy: out, weight, height}
  }
  return copy(value, '$', 1).copy
}

function keyPath(key) {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? '.' + key : '[' + JSON.stringify(key) + ']'
}

// Массив элементов с именем (ключи keys) -> Map; пустой массив и повтор имени отклоняются.
export function index(items, detail, keys = ['name']) {
  list(items, detail, false)
  const map = new Map()
  for (const item of items) {
    // keys === null: форма элемента проверяется на месте (состояния различаются по kind)
    if (keys) exact(item, keys, detail + ' item')
    const name = text(item.name, detail + ' name')
    requireShape(!map.has(name), detail + ' duplicate ' + name)
    map.set(name, item)
  }
  return map
}

// Project the already checked copy. Never expose rules, answers, data values or a
// checkpoint binding. Freezing only fresh public records keeps the input mutable.
export function describeMachine(tree, profile, sessionData) {
  const field = ({name,type}) => ({name,type})
  const fields = record => Object.hasOwn(record,'fields') ? record.fields.map(field) : []
  const variants = Object.hasOwn(tree,'types') ? tree.types.variants : []
  const description = {
    profile, machine:tree.machine, revision:tree.revision,
    alula_version:Object.hasOwn(tree,'alula_version') ? tree.alula_version : null,
    input:{fields:Object.hasOwn(tree,'input') ? fields(tree.input) : []}, ends:{result:tree.ends.result},
    types:{variants:variants.map(({name,cases}) =>
      ({name,cases:cases.map(({name}) => ({name}))}))},
    parties:tree.parties.map(({name,id,kind,signals}) => ({name,id,kind,
      signals:signals.map(signal => ({name:signal.name,fields:fields(signal)}))})),
    initial:tree.initial, states:tree.states.map(({name,kind}) => ({name,kind}))
  }
  if (sessionData !== undefined) description.data = sessionData.map(field)
  function freeze(value) {
    if (value && typeof value === 'object') {
      for (const child of Object.values(value)) freeze(child)
      Object.freeze(value)
    }
    return value
  }
  return freeze(description)
}

// Canonical JSON text of a validated tree: object keys are sorted, array order is kept.
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
  }
  return JSON.stringify(value)
}
