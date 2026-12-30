// Two real processes deliver one action from a SQLite outbox to a separate
// receiver database over an ephemeral loopback port. The reply is broken after
// the receiver's COMMIT; the sender restarts with the other SDK and retries.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync, realpathSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import {installedSDK} from './installed-sdk.mjs'

const script = name => fileURLToPath(new URL('./delivery-' + name + '.mjs', import.meta.url))
const tree = fileURLToPath(new URL('../test/native-session/fixtures/038/move.json', import.meta.url))
const op = 'move-038-delivery'
const card = 'card-038'

// A receiver lives until stop(). With crash it is killed the moment it
// reports a durable commit, before any response leaves it.
function receiver(db, {dedup = 'on', crash = false} = {}) {
  const record = {messages: [], stderr: '', exit: null}
  let markReady
  const ready = new Promise(resolve => { markReady = resolve })
  const child = spawn(process.execPath, [script('receiver'), '--db=' + db, '--dedup=' + dedup, ...(crash ? ['--crash=1'] : [])],
    {stdio: ['ignore', 'ignore', 'pipe', 'ipc']})
  const watchdog = setTimeout(() => { child.kill('SIGKILL'); record.timeout = true }, 15000)
  child.stderr.on('data', chunk => { record.stderr += chunk })
  child.on('error', error => { record.stderr += error.message; markReady() })
  child.on('message', message => {
    record.messages.push(message)
    if (message.stage === 'ready') markReady()
    if (message.stage === 'committed' && crash) child.kill('SIGKILL')
  })
  const exited = new Promise(resolve => child.on('close', (code, signal) => {
    record.exit = {code, signal}
    markReady()
    resolve()
  }))
  record.url = async () => {
    await ready
    const hello = record.messages[0]
    assert.equal(hello?.stage, 'ready', record.stderr)
    assert.ok(hello.port > 0)
    return {url: 'http://127.0.0.1:' + hello.port + '/actions', pid: hello.pid}
  }
  record.stop = async () => {
    if (child.connected) child.send({op: 'stop'})
    const killer = setTimeout(() => child.kill('SIGKILL'), 5000)
    await exited
    clearTimeout(killer)
    clearTimeout(watchdog)
  }
  return record
}

// A sender is one process per attempt. Only its exit code and the stores count.
async function sender(app, db, options) {
  const args = [script('sender'), '--app=' + app, '--db=' + db, '--tree=' + tree, '--id=' + op, '--card=' + card,
    ...Object.entries(options).map(([key, value]) => '--' + key + '=' + value)]
  const child = spawn(process.execPath, args, {stdio: ['ignore', 'pipe', 'pipe']})
  let stdout = '', stderr = ''
  child.stdout.on('data', chunk => { stdout += chunk })
  child.stderr.on('data', chunk => { stderr += chunk })
  const watchdog = setTimeout(() => child.kill('SIGKILL'), 15000)
  const [code, signal] = await new Promise(resolve => child.on('close', (...result) => resolve(result)))
  clearTimeout(watchdog)
  assert.equal(signal, null, stderr)
  assert.ok([0, 2, 3].includes(code), 'sender exit ' + code + '\n' + stderr)
  const report = JSON.parse(stdout.trim().split('\n').at(-1))
  return {code, report, pid: report.pid}
}

// Ground truth is read from fresh connections, never from the parties.
function stored(db) {
  const connection = new DatabaseSync(db)
  try {
    return connection.prepare('SELECT seq, id, answer FROM effects ORDER BY seq').all().map(row => [row.seq, row.id, row.answer])
  } finally { connection.close() }
}
function outbox(db) {
  const connection = new DatabaseSync(db)
  try {
    const row = connection.prepare('SELECT * FROM outbox WHERE id = ?').get(op)
    return {status: row.status, writer: row.writer, acked_by: row.acked_by, acks: row.acks,
      payload: JSON.parse(row.payload), state: JSON.parse(row.checkpoint).state}
  } finally { connection.close() }
}
const expected = [[1, op, card]]
// Every claimed success is checked here; the broken control must fail here.
function verify(receiverDb, senderDb, ackedBy) {
  const effects = stored(receiverDb)
  assert.deepEqual(effects, expected)
  const record = outbox(senderDb)
  assert.deepEqual(record, {...delivered, acked_by: ackedBy})
  return {effects, outbox: record}
}
const delivered = {status: 'delivered', writer: 'old', payload: {id: op, answer: card}, state: 'Applied', acks: 2}

// Interrupt once, then restart the receiver and retry. `dedup` is the
// receiver's guard for the restart; it is 'off' only for the control.
async function exchange(apps, dir, name, dedup) {
  const receiverDb = join(dir, name + '-receiver.sqlite')
  const senderDb = join(dir, name + '-outbox.sqlite')
  const broken = receiver(receiverDb, {crash: true})
  let restarted
  try {
  const first = await broken.url()
  const sent = await sender(apps.old, senderDb, {mode: 'start', name: 'old', url: first.url})
  await broken.exited
  assert.equal(sent.code, 3, 'no acknowledgment')
  assert.equal(sent.report.status, 'unacked')
  assert.equal(broken.exit.signal, 'SIGKILL')
  assert.equal(broken.messages.at(-1).stage, 'committed')
  // The effect is durable although its sender never learned it.
  const durable = {effects: stored(receiverDb), outbox: outbox(senderDb)}
  assert.deepEqual(durable, {effects: expected, outbox: {...delivered, status: 'unacked', acked_by: null, acks: 0}})

  restarted = receiver(receiverDb, {dedup})
  const again = await restarted.url()
  assert.notEqual(again.pid, first.pid)
  const retry = await sender(apps.new, senderDb, {mode: 'retry', name: 'new', url: again.url})
  const replay = await sender(apps.old, senderDb, {mode: 'retry', name: 'old', url: again.url})
  assert.notEqual(retry.pid, replay.pid)
  assert.equal(retry.report.answer, card)
  // The same ID with a different content is refused and changes nothing.
  const conflict = await sender(apps.new, senderDb, {mode: 'retry', name: 'new', tamper: 'replaced', url: again.url})
  // The guard on: refused. The guard off: the altered payload is stored.
  const refusal = dedup === 'on' ? {code: 2, status: 'conflict'} : {code: 0, status: 'delivered'}
  assert.deepEqual({code: conflict.code, status: conflict.report.status}, refusal)
  assert.deepEqual(stored(receiverDb), dedup === 'on' ? expected : [...expected, [2, op, card], [3, op, card]])
  return {durable, first: first.pid, restarted: again.pid, retry: retry.report, replay: replay.report,
    conflict: conflict.report, senderExitCodes: [sent.code, retry.code, replay.code, conflict.code],
    ...verify(receiverDb, senderDb, dedup === 'on' ? 'old' : 'new')}
  } finally {
    // Both the killed and the live receiver are awaited before the files go.
    await broken.exited
    if (restarted) {
      await restarted.stop()
      assert.deepEqual(restarted.exit, {code: 0, signal: null}, restarted.stderr)
    }
  }
}

try {
  const apps = Object.fromEntries(['old', 'new'].map((name, i) => [name, realpathSync(process.argv[2 + i])]))
  assert.notEqual(apps.old, apps.new)
  const installations = {}
  for (const [name, dir] of Object.entries(apps)) installations[name] = (await installedSDK(dir)).version
  const dir = mkdtempSync(join(tmpdir(), 'alula-delivery-'))
  let report
  try {
    const interrupted = await exchange(apps, dir, 'interrupted', 'on')
    assert.equal(interrupted.retry.status, 'duplicate')
    assert.equal(interrupted.replay.status, 'duplicate')
    let control
    try {
      await exchange(apps, dir, 'control', 'off')
    } catch (error) {
      assert.equal(error.code, 'ERR_ASSERTION')
      control = {detected: true, error: error.message, effects: stored(join(dir, 'control-receiver.sqlite')),
        outbox: outbox(join(dir, 'control-outbox.sqlite'))}
    }
    // Without the guard every retry stores again and the conflict is accepted.
    assert.ok(control, 'deduplication control was not detected')
    assert.equal(control.effects.length, 4)
    assert.deepEqual(control.effects.map(row => row[2]), [card, card, card, 'replaced'])
    report = {ok: true, node: process.version, tree: 'test/native-session/fixtures/038/move.json', installations,
      operation: op, interrupted, controls: [control]}
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
  console.log(JSON.stringify(report))
} catch (error) {
  console.log(JSON.stringify({ok: false, error: error.stack}))
  process.exitCode = 1
}
