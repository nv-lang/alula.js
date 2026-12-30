// One real receiver process over its own SQLite file. It listens on an
// ephemeral loopback port only. Deduplication is the receiver's own guard:
// the effects table has no unique key, so 'off' really stores every replay.
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'

const arg = Object.fromEntries(process.argv.slice(2).map(item => {
  const at = item.indexOf('=')
  return [item.slice(2, at), item.slice(at + 1)]
}))
const db = new DatabaseSync(arg.db)
db.exec('CREATE TABLE IF NOT EXISTS effects(seq INTEGER PRIMARY KEY, id TEXT NOT NULL, answer TEXT NOT NULL)')
const reply = (response, status, body) => {
  response.writeHead(status, {'content-type': 'application/json'})
  response.end(JSON.stringify(body))
}

const server = createServer(async (request, response) => {
  if (request.method !== 'POST' || request.url !== '/actions') return reply(response, 404, {})
  let text = ''
  for await (const chunk of request) text += chunk
  const action = JSON.parse(text)
  // Storage work is synchronous and has no await inside: one request at a time.
  const stored = db.prepare('SELECT answer FROM effects WHERE id = ? ORDER BY seq').all(action.id)
  if (arg.dedup !== 'off') {
    if (stored.length) return reply(response, stored[0].answer === action.answer ? 200 : 409,
      {duplicate: true, answer: stored[0].answer})
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const saved = db.prepare('INSERT INTO effects(id, answer) VALUES (?, ?)').run(action.id, action.answer)
    db.exec('COMMIT')
    // A broken reply: the commit is durable, the response is withheld until
    // the parent kills this process.
    process.send({stage: 'committed', id: action.id, seq: Number(saved.lastInsertRowid)})
    if (arg.crash) return
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  reply(response, 200, {duplicate: false, answer: action.answer})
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
