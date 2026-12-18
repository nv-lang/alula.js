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
