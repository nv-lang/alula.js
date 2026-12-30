// One real receiver process over its own SQLite file. It listens on an
// ephemeral loopback port only. With the guard on it answers a repeated ID
// from storage and refuses a gap or a repeat out of order. The effects table
// has no unique key, so 'off' really stores every replay.
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'

const arg = Object.fromEntries(process.argv.slice(2).map(item => {
  const at = item.indexOf('=')
  return [item.slice(2, at), item.slice(at + 1)]
}))
const db = new DatabaseSync(arg.db)
db.exec('CREATE TABLE IF NOT EXISTS effects(seq INTEGER PRIMARY KEY, n INTEGER NOT NULL, id TEXT NOT NULL, answer TEXT NOT NULL)')
const server = createServer(async (request, response) => {
  const reply = (status, body) => {
    response.writeHead(status, {'content-type': 'application/json'})
    response.end(JSON.stringify(body))
  }
  if (request.method !== 'POST' || request.url !== '/actions') return reply(404, {})
  let text = ''
  for await (const chunk of request) text += chunk
  const action = JSON.parse(text)
  const found = arg.dedup === 'off' ? undefined : db.prepare('SELECT n, answer FROM effects WHERE id = ?').get(action.id)
  if (found) return reply(found.n === action.n && found.answer === action.answer ? 200 : 409, {id:action.id,n:found.n,duplicate: true, answer: found.answer})
  // Requests arrive one at a time, so the stored count is the next position.
  if (arg.dedup !== 'off' && db.prepare('SELECT COUNT(*) AS count FROM effects').get().count !== action.n) return reply(422, {gap: true})
  const saved = db.prepare('INSERT INTO effects(n, id, answer) VALUES (?, ?, ?)').run(action.n, action.id, action.answer)
  // With crash the reply never leaves: the parent kills the process.
  if (arg.crash) return process.send({stage: 'committed', n: action.n, seq: Number(saved.lastInsertRowid)})
  reply(200, {id:arg.dedup==='wrong-id'?'foreign':action.id,n:action.n,duplicate:false,
    answer:arg.dedup==='wrong-answer'?'wrong':action.answer})
})

server.listen(0, '127.0.0.1', () => process.send({stage: 'ready', port: server.address().port, pid: process.pid}))
process.on('message', message => {
  if (message.op !== 'stop') return
  server.close(() => {
    db.close()
    process.exit(0)
  })
})
process.on('disconnect', () => process.exit(0))
