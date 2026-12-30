// One real writer process. Every barrier is an IPC message: the child reports
// a stage and then waits for the parent's release. There is no timer here.
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {installedSDK} from './installed-sdk.mjs'

const arg = Object.fromEntries(process.argv.slice(2).map(item => {
  const at = item.indexOf('=')
  return [item.slice(2, at), item.slice(at + 1)]
}))
const release = () => new Promise(resolve => process.once('message', resolve))
const stage = message => process.send(message)
// The last message is flushed before the channel closes.
const done = message => process.send({stage: 'done', ...message}, () => process.disconnect())

try {
  const sdk = await installedSDK(arg.app)
  const factory = sdk.loadSession(JSON.parse(readFileSync(arg.tree, 'utf8')))
  const db = new DatabaseSync(arg.db, {timeout: 10000})
  const row = db.prepare('SELECT checkpoint, revision FROM journal WHERE op = ?').get(arg.op)
  // The store is the source of truth. A separate record is only the host's
  // stale copy, used to replay an operation whose revision already moved.
  const source = arg.checkpoint === 'journal' ? row : JSON.parse(readFileSync(arg.checkpoint, 'utf8'))
  const saved = JSON.parse(source.checkpoint)
  const run = factory.resume(saved)
  // Both writers bind this revision before they are released together.
  const expected = source.revision
  stage({stage: 'ready', revision: expected, pid: process.pid})
  await release()

  const step = run.transition('confirm')
  if (step.status === 'ignored') {
    done({status: 'ignored', version: sdk.version})
  } else {
    const answer = step.snapshot.answer
    const completed = JSON.stringify(run.checkpoint())
    const broken = arg.guard === 'broken'
    const effect = db.prepare((broken ? 'INSERT OR REPLACE' : 'INSERT') +
      ' INTO effects(op, answer, writer) VALUES (?, ?, ?)')
    // Compare-and-swap: the claim succeeds only from the bound revision of a
    // pending record. The broken control drops both conditions.
    const condition = arg.guard === 'status-only' ? '' : ' AND revision = ?'
    const claim = db.prepare(broken
      ? "UPDATE journal SET status = 'completed', revision = revision + 1, checkpoint = ?, writer = ? WHERE op = ?"
      : "UPDATE journal SET status = 'completed', revision = revision + 1, checkpoint = ?, writer = ? WHERE op = ? AND status = 'pending'" + condition)
    // The split control commits the effect outside the claim's transaction.
    if (arg.guard === 'split') effect.run(arg.op, answer, arg.name)
    db.exec('BEGIN IMMEDIATE')
    try {
      const claimed = broken || !condition ? claim.run(completed, arg.name, arg.op) : claim.run(completed, arg.name, arg.op, expected)
      if (!broken && claimed.changes !== 1) {
        db.exec('ROLLBACK')
        done({status: 'conflict', version: sdk.version})
      } else {
        if (arg.guard !== 'split') effect.run(arg.op, answer, arg.name)
        if (arg.kill === 'before-commit') {
          stage({stage: 'before-commit'})
          await release()
        }
        db.exec('COMMIT')
        if (arg.kill === 'after-commit') {
          stage({stage: 'after-commit'})
          await release()
        }
        done({status: 'applied', version: sdk.version})
      }
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
} catch (error) {
  stage({stage: 'failed', error: error.stack})
  process.exitCode = 1
  process.disconnect()
}
