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

// Наибольшая глубина вложенности для данных новых профилей (session, loadDecision).
export const MAX_DATA_DEPTH = 64

// Копия строго JSON-подобных данных для новых профилей: читаются только собственные
// перечислимые data-свойства через дескрипторы, getters не вызываются.
// Скрытые ключи, symbol, getters, прототипы кроме Object/Array, разреженные массивы,
// циклы и значения вне JSON отвергаются TypeError с путём. Общие поддеревья допустимы.
export function dataOnlyCopy(value) {
  const copies = new Map()
  function copy(node, path, depth) {
    if (node === null || typeof node !== 'object') {
      requireShape(node === null || typeof node === 'boolean' || typeof node === 'string' ||
        (typeof node === 'number' && Number.isSafeInteger(node)), 'data value at ' + path)
      return node
    }
    if (copies.has(node)) {
      requireShape(copies.get(node) !== null, 'data cycle at ' + path)
      return copies.get(node)
    }
    requireShape(depth < MAX_DATA_DEPTH, 'data depth at ' + path)
    const proto = Object.getPrototypeOf(node)
    if (Array.isArray(node)) {
      requireShape(proto === Array.prototype, 'array prototype at ' + path)
      const length = node.length
      const keys = Reflect.ownKeys(node)
      // Плотность: число ключей равно length + сам length; иначе есть дырка или лишнее свойство.
      requireShape(Number.isInteger(length) && length >= 0 && length <= 2 ** 32 - 1 &&
        keys.length === length + 1, 'array length at ' + path)
      copies.set(node, null)
      const items = []
      for (let i = 0; i < length; i++) {
        const d = Object.getOwnPropertyDescriptor(node, String(i))
        requireShape(d && d.enumerable && Object.hasOwn(d, 'value'), 'array item at ' + path + '[' + i + ']')
        items.push(copy(d.value, path + '[' + i + ']', depth + 1))
      }
      copies.set(node, items)
      return items
    }
    requireShape(proto === Object.prototype, 'object prototype at ' + path)
    const keys = Reflect.ownKeys(node)
    copies.set(node, null)
    const record = {}
    for (const key of keys) {
      requireShape(typeof key !== 'symbol', 'symbol key at ' + path)
      const d = Object.getOwnPropertyDescriptor(node, key)
      requireShape(d.enumerable && Object.hasOwn(d, 'value'), 'data property at ' + path + keyPath(key))
      Object.defineProperty(record, key, {value: copy(d.value, path + keyPath(key), depth + 1),
        enumerable: true, writable: true, configurable: true})
    }
    copies.set(node, record)
    return record
  }
  return copy(value, '$', 0)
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
