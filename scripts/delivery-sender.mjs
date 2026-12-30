// One real sender process. Its SQLite outbox holds the action and the session
// checkpoint in one row. The status is changed only from what the receiver
// answered or from a failed connection, never from the sender's own belief.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {installedSDK} from './installed-sdk.mjs'

const arg = Object.fromEntries(process.argv.slice(2).map(item => {
  const at = item.indexOf('=')
  return [item.slice(2, at), item.slice(at + 1)]
}))
const db = new DatabaseSync(arg.db, {timeout: 10000})
db.exec(`CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY, payload TEXT NOT NULL, checkpoint TEXT NOT NULL,
  status TEXT NOT NULL, writer TEXT NOT NULL, acked_by TEXT, acks INTEGER NOT NULL DEFAULT 0)`)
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
const finish = (status, extra) => {
  console.log(JSON.stringify({status, pid: process.pid, ...extra}))
  process.exitCode = {delivered: 0, duplicate: 0, conflict: 2, unacked: 3}[status]
}

try {
  const sdk = await installedSDK(arg.app)
  const factory = sdk.loadSession(JSON.parse(readFileSync(arg.tree, 'utf8')))
  const current = () => db.prepare('SELECT * FROM outbox WHERE id = ?').get(arg.id)
  let payload
  if (arg.mode === 'start') {
    const run = factory.create()
    assert.equal(run.transition('drop', arg.card).status, 'applied')
    transaction(() => db.prepare("INSERT INTO outbox(id, payload, checkpoint, status, writer) VALUES (?, '', ?, 'pending', ?)")
      .run(arg.id, JSON.stringify(run.checkpoint()), arg.name))
    const step = run.transition('confirm')
    assert.equal(step.status, 'applied')
    payload = {id: arg.id, answer: step.snapshot.answer}
    // The outgoing action and the completed checkpoint are stored together.
    const saved = transaction(() => db.prepare("UPDATE outbox SET payload = ?, checkpoint = ?, status = 'ready' WHERE id = ? AND status = 'pending'")
      .run(JSON.stringify(payload), JSON.stringify(run.checkpoint()), arg.id))
    assert.equal(saved.changes, 1)
  } else {
    const row = current()
    const run = factory.resume(JSON.parse(row.checkpoint))
    // The same operation is not applied twice inside the session.
    assert.equal(run.transition('confirm').status, 'ignored')
    payload = JSON.parse(row.payload)
    assert.equal(run.snapshot().answer, payload.answer)
    if (arg.tamper) payload = {...payload, answer: arg.tamper}
  }

  await deliver(payload)
} catch (error) {
  console.error(error.stack)
  process.exitCode = 1
} finally {
  db.close()
}

async function deliver(payload) {
  let response
  try {
    response = await fetch(arg.url, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(payload)})
  } catch (error) {
    transaction(() => db.prepare("UPDATE outbox SET status = 'unacked' WHERE id = ?").run(arg.id))
    return finish('unacked', {error: error.cause?.code ?? error.message})
  }
  const body = await response.json()
  if (response.status === 409) {
    // A refusal never changes a record that was already acknowledged.
    transaction(() => db.prepare("UPDATE outbox SET status = 'conflict' WHERE id = ? AND status <> 'delivered'").run(arg.id))
    return finish('conflict', {sent: payload.answer})
  }
  assert.equal(response.status, 200, 'receiver answer')
  assert.equal(body.answer, payload.answer, 'stored answer')
  transaction(() => db.prepare("UPDATE outbox SET status = 'delivered', acked_by = ?, acks = acks + 1 WHERE id = ?").run(arg.name, arg.id))
  finish(body.duplicate ? 'duplicate' : 'delivered', {answer: body.answer})
}
