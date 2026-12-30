// One worker process over a SQLite outbox. `seed` creates Move sessions from
// one installation and stores each action with its checkpoint in one row.
// `drain` sends the undelivered rows strictly in order, one at a time, and
// resumes each checkpoint through the installed SDK before sending. A status
// changes only from the receiver's answer or from a failed connection.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {installedSDK} from './installed-sdk.mjs'

const arg = Object.fromEntries(process.argv.slice(2).map(item => {
  const at = item.indexOf('=')
  return [item.slice(2, at), item.slice(at + 1)]
}))
const db = new DatabaseSync(arg.db, {timeout: 10000})
db.exec(`CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY, n INTEGER NOT NULL UNIQUE, payload TEXT NOT NULL,
  checkpoint TEXT NOT NULL, status TEXT NOT NULL, writer TEXT NOT NULL, acked_by TEXT, acks INTEGER NOT NULL DEFAULT 0)`)
const transaction = work => {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
const sdk = await installedSDK(arg.app)
const factory = sdk.loadSession(JSON.parse(readFileSync(arg.tree, 'utf8')))
const id = n => 'move-038-backlog-' + n
let exitCode = 0
const outcomes = []

try {
  if (arg.mode === 'seed') {
    for (let n = Number(arg.start); n < Number(arg.end); n++) {
      const run = factory.create()
      assert.equal(run.transition('drop', 'card-038-' + n).status, 'applied')
      transaction(() => db.prepare("INSERT INTO outbox(id, n, payload, checkpoint, status, writer) VALUES (?, ?, '', ?, 'pending', ?)")
        .run(id(n), n, JSON.stringify(run.checkpoint()), arg.name))
      const step = run.transition('confirm')
      assert.equal(step.status, 'applied')
      // The outgoing action and the completed checkpoint are stored together.
      const saved = transaction(() => db.prepare("UPDATE outbox SET payload = ?, checkpoint = ?, status = 'ready' WHERE n = ? AND status = 'pending'")
        .run(JSON.stringify({id: id(n), n, answer: step.snapshot.answer}), JSON.stringify(run.checkpoint()), n))
      assert.equal(saved.changes, 1)
    }
  } else {
    // The queue is drained one action at a time, never in parallel.
    for (const row of db.prepare("SELECT * FROM outbox WHERE status <> 'delivered' ORDER BY n").all()) {
      const run = factory.resume(JSON.parse(row.checkpoint))
      // The same operation is not applied twice inside the session.
      assert.equal(run.transition('confirm').status, 'ignored')
      const payload = JSON.parse(row.payload)
      assert.equal(run.snapshot().answer, payload.answer)
      let response, body
      try {
        response = await fetch(arg.url, {method: 'POST', headers: {'content-type': 'application/json'},
          body: JSON.stringify(payload), signal: AbortSignal.timeout(20000)})
        body = await response.json()
      } catch (error) {
        transaction(() => db.prepare("UPDATE outbox SET status = 'unacked' WHERE n = ?").run(row.n))
        outcomes.push({n: row.n, status: 'unacked', error: error.cause?.code ?? error.code ?? error.name})
        exitCode = 3
        // Nothing later may pass an action whose reply is unknown.
        break
      }
      if (response.status !== 200 || body.answer !== payload.answer || body.id !== row.id || body.n !== row.n) {
        transaction(() => db.prepare("UPDATE outbox SET status = 'conflict' WHERE n = ?").run(row.n))
        outcomes.push({n: row.n, status: 'conflict', http: response.status, answer: body.answer})
        exitCode = 2
        // A refused or altered answer stops the queue as well.
        break
      }
      transaction(() => db.prepare("UPDATE outbox SET status = 'delivered', acked_by = ?, acks = acks + 1 WHERE n = ?")
        .run(arg.name, row.n))
      outcomes.push({n: row.n, status: body.duplicate ? 'duplicate' : body.gap ? 'gap' : 'delivered'})
    }
  }
} catch (error) {
  console.error(error.stack)
  exitCode = 1
} finally {
  db.close()
}
console.log(JSON.stringify({pid: process.pid, version: sdk.version, outcomes}))
process.exitCode = exitCode
