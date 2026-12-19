// Клиентская часть доски: фокус, подсветка, очередь команд и отмена.
// Решение о переходе клиент не принимает — его возвращает авторитетный исполнитель
// (граница описана в docs/browser.md). Здесь нет ни разбора машины, ни таблиц переходов.
import {load, start} from '../../src/index.mjs'
import tree from '../../fixtures/kanban/task.json' with {type: 'json'}

// Имена вариантов из fixtures/kanban/task.json.
export const PHASES = ['Todo', 'InProgress', 'Done']
export const EVENTS = ['Start', 'Complete', 'Return', 'Reopen']

function requireShape(ok) {
  if (!ok) throw new TypeError('Unsupported board state or decision')
}

// decide(phase, event) -> Promise<Decision>: порт к авторитетной стороне.
// По умолчанию его роль локально исполняет load(tree); в приложении это вызов сервера.
export function createBoard({decide = load(tree), tasks, onChange = () => {}}) {
  requireShape(Array.isArray(tasks))
  const seen = new Set()
  const initial = tasks.map(task => {
    requireShape(typeof task.id === 'string' && !seen.has(task.id) && PHASES.includes(task.phase))
    seen.add(task.id)
    return {id: task.id, title: task.title ?? task.id, phase: task.phase}
  })

  let order = initial.map(card => card.id)
  let phases = new Map(initial.map(card => [card.id, card.phase]))
  let history = []
  let focus = order[0] ?? null
  let highlight = null
  let busy = 0
  let queue = Promise.resolve()

  const lane = phase => order.filter(id => phases.get(id) === phase)
  const view = () => Object.freeze({
    lanes: Object.freeze(PHASES.map(phase => Object.freeze(lane(phase)))),
    cards: Object.freeze(initial.map(card => Object.freeze({...card, phase: phases.get(card.id)}))),
    focus, history: history.length, busy, highlight
  })
  const publish = () => onChange(view())

  function decideEvent(phase, event) {
    return Promise.resolve(decide(start(phase, event))).then(decision => {
      requireShape(decision?.$variant === 'Decision')
      return decision.name
    })
  }
  // Команды уходят исполнителю по одной в порядке вызова.
  function enqueue(job) {
    const run = queue.then(job, job)
    queue = run.then(() => {}, () => {})
    busy += 1
    publish()
    return run.finally(() => { busy -= 1; publish() })
  }

  function send(taskId, event) {
    if (!phases.has(taskId) || !EVENTS.includes(event)) return Promise.resolve(false)
    return enqueue(async () => {
      const name = await decideEvent(phases.get(taskId), event)
      requireShape(name === 'Deny' || PHASES.includes(name))
      highlight = {task: taskId, event, kind: name === 'Deny' ? 'denied' : 'moved'}
      if (name !== 'Deny') {
        order = order.filter(id => id !== taskId).concat(taskId)
        phases.set(taskId, name)
        history.push({taskId, event})
      }
      publish()
      return name !== 'Deny'
    })
  }

  // Отмена не откатывает фазу на клиенте: клиент повторно спрашивает исполнителя
  // о каждом оставшемся событии. Отказ на повторе означает расхождение с исполнителем —
  // тогда доска остаётся прежней, а ошибка уходит вызывающему.
  function undo() {
    return enqueue(async () => {
      const undone = history.at(-1)
      if (!undone) return false
      const replayed = history.slice(0, -1)
      const next = new Map(initial.map(card => [card.id, card.phase]))
      for (const {taskId, event} of replayed) {
        const name = await decideEvent(next.get(taskId), event)
        requireShape(PHASES.includes(name))
        next.set(taskId, name)
      }
      history = replayed
      phases = next
      order = initial.map(card => card.id)
      for (const {taskId} of replayed) order = order.filter(id => id !== taskId).concat(taskId)
      focus = undone.taskId
      highlight = {task: undone.taskId, event: undone.event, kind: 'moved'}
      publish()
      return true
    })
  }

  function moveFocus(dx, dy) {
    if (!focus) return
    const column = PHASES.indexOf(phases.get(focus))
    const target = PHASES[column + dx]
    if (!target) return
    const row = dx ? Math.min(lane(PHASES[column]).indexOf(focus), lane(target).length - 1)
      : lane(target).indexOf(focus) + dy
    const next = lane(target)[row]
    if (!next) return
    focus = next
    publish()
  }

  function clearHighlight() {
    if (!highlight) return
    highlight = null
    publish()
  }

  function setFocus(taskId) {
    if (taskId === focus || !phases.has(taskId)) return
    focus = taskId
    publish()
  }

  return {send, undo, moveFocus, clearHighlight, setFocus, get view() { return view() }}
}
