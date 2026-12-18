import {requireShape, text} from './shape.mjs'

// Вход машины Kanban: фаза и команда, имена проверяются при вызове run.
export function start(phase, event) {
  text(phase, 'phase')
  text(event, 'event')
  return {
    phase: { $variant: 'Phase', name: phase },
    input_event: { $variant: 'InputEvent', name: event }
  }
}
