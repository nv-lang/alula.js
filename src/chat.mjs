// alula.js — движок профиля чата (nova-alula 0.38): обращения с запросами, таймеры и рестарт.
import {compileChat, profile} from './chat-engine.mjs'
import {openChat, restoreChat} from './chat-engine-run.mjs'

// Загружает дерево machine/2 профиля чата и возвращает фабрику экземпляров.
export function loadChat(tree) {
  const plan = compileChat(tree)
  return Object.freeze({
    profile,
    // Новый экземпляр в начальном состоянии; `startAt` — целые миллисекунды (0 по умолчанию).
    create: (options = {}) => openChat(plan, options),
    // Экземпляр из записи `checkpoint()` после JSON; чужое дерево или данные — TypeError.
    restore: checkpoint => restoreChat(plan, checkpoint)
  })
}
