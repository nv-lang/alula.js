// Two installed SDKs run in separate long-lived processes while this script
// is the host: it stores every record with a writer and a write version and
// refuses stale, foreign and altered records before any process sees them.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync, readdirSync, realpathSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {installedSDK} from './installed-sdk.mjs'

const read = file => JSON.parse(readFileSync(new URL('../' + file, import.meta.url)))
const session = 'test/native-session/fixtures/'
const trees = {
  'move-0.34': read('fixtures/move/move.json'),
  'move-0.36': read(session + '036/move.json'),
  'move-0.37': read(session + '037/move.json'),
  'move-0.38': read(session + '038/move.json'),
  'note-0.34': read(session + 'note/note.alula.json'),
  'note-0.36': read(session + '036/note.json'),
  'note-0.37': read(session + '037/note.json'),
  'note-0.38': read(session + '038/note.json')
}
// Move reaches its pending state with one signal, Note with two.
const model = key => key.startsWith('move-')
  ? {start: 'drop', idle: 'Ready', waiting: 'Waiting'}
  : {start: 'edit', idle: 'Draft', waiting: 'Review'}
const channels = {}

// SHA-256 of every installed file, so two archives with one name and version
// are still compared by content.
function digest(directory) {
  const hash = createHash('sha256')
  const walk = dir => readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name < b.name ? -1 : 1)
    .forEach(entry => {
      const file = join(dir, entry.name)
      hash.update(entry.name + (entry.isDirectory() ? '/' : ''))
      if (entry.isDirectory()) walk(file)
      else hash.update(readFileSync(file))
    })
  walk(join(directory, 'node_modules', 'alula'))
  return hash.digest('hex')
}

// One request per message. Requests are issued without waiting for replies.
function channel(name, directory) {
  const child = spawn(process.execPath,
    [fileURLToPath(new URL('./overlap-child.mjs', import.meta.url)), directory],
    {stdio: ['ignore', 'pipe', 'pipe', 'ipc']})
  const waiting = new Map()
  const state = {name, directory, pid: child.pid, sent: 0, peak: 0, live: 0, stderr: ''}
  let next = 1
  child.stderr.on('data', chunk => { state.stderr += chunk })
  state.exited = new Promise(resolve => child.on('exit', (code, signal) => {
    state.exit = {code, signal}
    for (const pending of waiting.values()) pending.reject(new Error(name + ' exited'))
    waiting.clear()
    resolve()
  }))
  child.on('message', message => {
    state.live--
    const pending = waiting.get(message.id)
    waiting.delete(message.id)
    if (!pending) return
    if (message.ok) pending.resolve(message.value)
    else pending.reject(new (globalThis[message.error.name] ?? Error)(message.error.message))
  })
  state.stop = () => {
    if (child.connected) child.send({id: 0, op: 'stop'})
    return state.exited
  }
  state.request = message => new Promise((resolve, reject) => {
    const id = next++
    const timer = setTimeout(() => { waiting.delete(id); child.kill('SIGKILL'); reject(new Error(name + ' timed out')) }, 120000)
    waiting.set(id, {
      resolve: value => { clearTimeout(timer); resolve(value) },
      reject: error => { clearTimeout(timer); reject(error) }
    })
    state.sent++
    state.live++
    state.peak = Math.max(state.peak, state.live)
    child.send({...message, id})
  })
  return state
}
const step = (name, message) => channels[name].request({op: 'step', ...message})

// The host ledger keeps every version {writer, checkpoint} of an operation.
// A record is compared with its own version, so the version check alone
// holds back a superseded record. A writer must be an enrolled deployment.
function ledger(enrolled, guards = {}) {
  const records = new Map()
  const writes = []
  const refused = {unknownRecord: 0, unknownWriter: 0, stale: 0, altered: 0}
  function save(op, writer, checkpoint) {
    const history = records.get(op) ?? []
    history.push({writer, checkpoint: structuredClone(checkpoint)})
    records.set(op, history)
    return history.length
  }
  function take(op, writer, version, checkpoint) {
    const history = records.get(op)
    const record = history?.[version - 1]
    if (!record) {
      refused.unknownRecord++
      throw new TypeError('unknown record')
    }
    if (!enrolled.has(writer)) {
      refused.unknownWriter++
      if (guards.writer !== false) throw new TypeError('unknown writer ' + writer)
    }
    if (history.length !== version) {
      refused.stale++
      if (guards.stale !== false) throw new TypeError('stale record')
    }
    if (JSON.stringify(record.checkpoint) !== JSON.stringify(checkpoint)) {
      refused.altered++
      throw new TypeError('altered record')
    }
    return record.checkpoint
  }
  function dispatch(op, writer, result) {
    if (result.status === 'applied' && result.snapshot.answer !== null) writes.push({op, writer, answer: result.snapshot.answer})
  }
  function settle(op) {
    const mine = writes.filter(write => write.op === op)
    assert.ok(mine.every(write => enrolled.has(write.writer)), 'write by unverified writer')
    assert.equal(mine.length, 1, mine.length + ' host writes for one operation')
    return mine[0]
  }
  return {save, take, dispatch, settle, refused, guards}
}

// A disabled guard is a negative control: the action goes through and the
// write check at the end of the operation must report it.
function attempt(guards, guard, action, pattern) {
  if (guards[guard] === false) return action()
  assert.throws(action, pattern)
  return null
}

// Pending work starts on the origin, continues on the other deployment and
// returns completed. A late copy of the first pending record must not write.
async function exchange(host, key, direction) {
  const guards = host.guards
  const {start, idle, waiting} = model(key)
  const [origin, other] = direction === 'forward' ? ['old', 'new'] : ['new', 'old']
  const op = key + ':' + direction
  const [firstText, secondText] = [direction + ' first ' + key, direction + ' second ' + key]
  const pending = async (name, text, checkpoint) => {
    let run = await step(name, {key, checkpoint, signal: start, input: text})
    if (start === 'edit') run = await step(name, {key, checkpoint: run.checkpoint, signal: 'send'})
    assert.equal(run.status, 'applied')
    assert.deepEqual([run.snapshot.state, run.snapshot.data], [waiting, {[key.startsWith('move-') ? 'pending' : 'note']: text}])
    return run
  }

  const first = await pending(origin, firstText)
  const v1 = host.save(op, origin, first.checkpoint)
  // The first pending record crosses over; work continues on the other SDK.
  let run = await step(other, {key, checkpoint: host.take(op, other, v1, first.checkpoint), signal: 'cancel'})
  assert.equal(run.snapshot.state, idle)
  const second = await pending(other, secondText, run.checkpoint)
  const v2 = host.save(op, other, second.checkpoint)

  // A retired deployment presents the current record.
  const foreign = attempt(guards, 'writer', () => host.take(op, 'retired', v2, second.checkpoint), /unknown writer/)
  if (foreign) host.dispatch(op, 'retired', await step(origin, {key, checkpoint: foreign, signal: 'confirm'}))
  // The SDK alone still restores the superseded record; only the host refuses it.
  const lateView = await step(origin, {key, checkpoint: first.checkpoint})
  assert.deepEqual(lateView.snapshot, first.snapshot)
  const stale = attempt(guards, 'stale', () => host.take(op, origin, v1, first.checkpoint), /stale record/)
  if (stale) host.dispatch(op, origin, await step(origin, {key, checkpoint: stale, signal: 'confirm'}))
  assert.throws(() => host.take(op, other, v2, first.checkpoint), /altered record/)
  assert.throws(() => host.take(op + ':absent', other, 1, second.checkpoint), /unknown record/)

  run = await step(other, {key, checkpoint: host.take(op, other, v2, second.checkpoint), signal: 'confirm'})
  assert.equal(run.snapshot.answer, secondText)
  host.dispatch(op, other, run)
  const completed = run.checkpoint
  const v3 = host.save(op, other, completed)
  // The completed record returns to the origin; a repeated confirm writes nothing.
  for (const name of [origin, other]) {
    const retry = await step(name, {key, checkpoint: host.take(op, name, v3, completed), signal: 'confirm'})
    assert.equal(retry.status, 'ignored')
    assert.deepEqual(retry.snapshot, run.snapshot)
    host.dispatch(op, name, retry)
  }
  const write = host.settle(op)
  return {origin, other, writer: write.writer, answer: write.answer, versions: 3, writes: 1,
    points: [first.checkpoint, second.checkpoint, completed]}
}

async function verify(oldDirectory, newDirectory) {
  const [oldRoot, newRoot] = [realpathSync(oldDirectory), realpathSync(newDirectory)]
  assert.notEqual(oldRoot, newRoot, 'one directory for both SDKs')
  const sdk = {old: await installedSDK(oldRoot), new: await installedSDK(newRoot)}
  const roots = {old: oldRoot, new: newRoot}
  const digests = {old: digest(oldRoot), new: digest(newRoot)}
  const report = {deployments: {}, trees: {}, refused: {}, parallel: {}, limitations: [
    'The host ledger is in memory and models the writer and version checks of one host; nothing is persisted.',
    'The SDK restores a superseded record unchanged; the host alone refuses it.',
    'A resumed pending record can confirm again by design; the host answers with one write per operation.'
  ]}
  const refused = {sdkOtherTree: 0, sdkMalformed: 0, host: 0}
  try {
    for (const name of ['old', 'new']) {
      channels[name] = channel(name, roots[name])
      report.deployments[name] = {directory: roots[name], version: sdk[name].version,
        digest: digests[name], pid: channels[name].pid}
    }
    assert.notEqual(channels.old.pid, channels.new.pid)
    for (const [key, tree] of Object.entries(trees)) {
      assert.equal(tree.alula_version, key.slice(-4))
      for (const name of ['old', 'new']) {
        const described = await channels[name].request({op: 'load', key, tree})
        assert.equal(described.alula_version, key.slice(-4))
      }
    }
    const enrolled = new Set(['old', 'new'])
    for (const key of Object.keys(trees)) {
      const host = ledger(enrolled)
      const forward = await exchange(host, key, 'forward')
      const reverse = await exchange(host, key, 'reverse')
      // Every saved record against every other tree, in both processes.
      for (const point of [...forward.points, ...reverse.points]) {
        for (const otherKey of Object.keys(trees)) {
          if (otherKey === key) continue
          for (const name of enrolled) {
            await assert.rejects(step(name, {key: otherKey, checkpoint: point}), TypeError)
            refused.sdkOtherTree++
          }
        }
      }
      // Malformed data, an unknown state and a changed tree fail in the SDK.
      for (const name of enrolled) {
        const {start} = model(key)
        const base = await step(name, {key})
        const point = (await step(name, {key, checkpoint: base.checkpoint, signal: start, input: 'x'})).checkpoint
        const datum = key.startsWith('move-') ? 'pending' : 'note'
        for (const broken of [{...point, state: 'Missing'}, {...point, data: {[datum]: 7}}, {...point, data: {}}]) {
          await assert.rejects(step(name, {key, checkpoint: broken}), TypeError)
          refused.sdkMalformed++
        }
        await assert.rejects(step(name, {key, checkpoint: point, tree: trees[key], revision: true}), TypeError)
        refused.sdkMalformed++
      }
      refused.host += Object.values(host.refused).reduce((sum, n) => sum + n, 0)
      // Break each guard: the late record writes again or an unverified writer writes.
      await assert.rejects(exchange(ledger(enrolled, {stale: false}), key, 'forward'), /2 host writes for one operation/)
      await assert.rejects(exchange(ledger(enrolled, {writer: false}), key, 'forward'), /write by unverified writer/)
      delete forward.points
      delete reverse.points
      report.trees[key] = {forward, reverse, controlsDetected: ['stale', 'writer'], hostRefused: host.refused}
    }
    // Parallel work: every chain issues its first request before any reply.
    const host = ledger(enrolled)
    const keys = Object.keys(trees)
    const chains = []
    const before = channels.old.sent + channels.new.sent
    for (let index = 0; index < 56; index++) {
      const name = index % 2 ? 'new' : 'old'
      const side = index % 4 < 2 ? (name === 'old' ? 'new' : 'old') : name
      const key = keys[index % keys.length]
      const op = 'parallel-' + index
      const text = 'parallel ' + index
      chains.push((async () => {
        const {start} = model(key)
        let run = await step(name, {key, signal: start, input: text})
        if (start === 'edit') run = await step(name, {key, checkpoint: run.checkpoint, signal: 'send'})
        const version = host.save(op, name, run.checkpoint)
        run = await step(side, {key, checkpoint: host.take(op, side, version, run.checkpoint), signal: 'confirm'})
        host.dispatch(op, side, run)
        host.settle(op)
        return {name, side, answer: run.snapshot.answer}
      })())
    }
    // A failed chain must not leave an unhandled rejection behind.
    for (const chain of chains) chain.catch(() => {})
    const issued = channels.old.sent + channels.new.sent
    assert.equal(issued - before, chains.length, 'first requests issued before any reply')
    const done = await Promise.all(chains)
    assert.deepEqual(done.map(run => run.answer), chains.map((_, index) => 'parallel ' + index))
    report.parallel = {chains: done.length, peakInFlight: Math.max(channels.old.peak, channels.new.peak),
      handedOver: done.filter(run => run.side !== run.name).length, issuedBeforeReply: issued - before, writes: done.length}
    refused.host += Object.values(host.refused).reduce((sum, n) => sum + n, 0)
    report.refused = refused
    for (const name of enrolled) {
      await channels[name].stop()
      assert.deepEqual(channels[name].exit, {code: 0, signal: null}, channels[name].stderr)
      assert.equal(channels[name].stderr, '')
      report.deployments[name].requests = channels[name].sent
    }
    report.sameBuild = digests.old === digests.new
    report.ok = true
    return report
  } finally {
    await Promise.all(['old', 'new'].map(name => channels[name]?.stop()))
  }
}

try {
  console.log(JSON.stringify(await verify(...process.argv.slice(2))))
} catch (error) {
  console.log(JSON.stringify({ok: false, error: error.stack}))
  process.exitCode = 1
}
