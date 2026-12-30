// A durable backlog of Move actions in a SQLite outbox survives a sustained
// outage, a reply lost after the receiver's COMMIT and restarts by the other
// installation, then drains in strict order. The guard-off control must fail
// the same comparison. Only loopback HTTP is used.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync, realpathSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {installedSDK} from './installed-sdk.mjs'

const script = name => fileURLToPath(new URL('./backlog-' + name + '.mjs', import.meta.url))
const tree = fileURLToPath(new URL('../test/native-session/fixtures/038/move.json', import.meta.url))
const flag = (name, value) => '--' + name + '=' + value
const count = 100, half = count / 2, step = 5000
const id = n => 'move-038-backlog-' + n
const card = n => 'card-038-' + n

// A receiver lives until stop(). With crash it never answers: the parent
// kills it the moment it reports a durable commit.
function receiver(db, {dedup = 'on', crash = false} = {}) {
  const record = {messages: [], stderr: '', exit: null}
  let markReady
  const ready = new Promise(resolve => { markReady = resolve })
  const child = spawn(process.execPath, [script('receiver'), flag('db', db), flag('dedup', dedup), ...(crash ? [flag('crash', 1)] : [])],
    {stdio: ['ignore', 'ignore', 'pipe', 'ipc']})
  child.stderr.on('data', chunk => { record.stderr += chunk })
  child.on('error', error => { record.stderr += error.message; markReady() })
  child.on('message', message => {
    record.messages.push(message)
    if (message.stage === 'ready') markReady()
    if (message.stage === 'committed' && crash) child.kill('SIGKILL')
  })
  record.exited = new Promise(resolve => child.on('close', (code, signal) => {
    record.exit = {code, signal}
    markReady()
    resolve()
  }))
  record.url = async () => {
    await ready
    assert.equal(record.messages[0]?.stage, 'ready', record.stderr)
    return 'http://127.0.0.1:' + record.messages[0].port + '/actions'
  }
  record.stop = async () => {
    if (child.connected) child.send({op: 'stop'})
    const killer = setTimeout(() => child.kill('SIGKILL'), 5000)
    await record.exited
    clearTimeout(killer)
  }
  return record
}

// A worker is one process. Only its exit code, its report and the stores count.
async function worker(app, db, options) {
  const child = spawn(process.execPath, [script('worker'), flag('app', app), flag('db', db), flag('tree', tree),
    ...Object.entries(options).map(([key, value]) => flag(key, value))], {stdio: ['ignore', 'pipe', 'pipe']})
  let stdout = '', stderr = ''
  child.stdout.on('data', chunk => { stdout += chunk })
  child.stderr.on('data', chunk => { stderr += chunk })
  const watchdog = setTimeout(() => child.kill('SIGKILL'), 60000)
  const [code, signal] = await new Promise(resolve => child.on('close', (...result) => resolve(result)))
  clearTimeout(watchdog)
  assert.equal(signal, null, stderr)
  assert.ok([0, 2, 3].includes(code), 'worker exit ' + code + '\n' + stderr)
  return {code, ...JSON.parse(stdout.trim().split('\n').at(-1))}
}

// Ground truth is read from fresh connections, never from the parties.
function read(db, sql) {
  const connection = new DatabaseSync(db)
  try { return connection.prepare(sql).all().map(row => ({...row})) } finally { connection.close() }
}
const effects = db => read(db, 'SELECT seq, n, id, answer FROM effects ORDER BY seq').map(row => Object.values(row))
const outbox = db => read(db, 'SELECT n, id, status, writer, acked_by, acks FROM outbox ORDER BY n')
const stored = db => outbox(db).map(row => [row.n, row.status, row.acks])
// Every claimed success is checked here; the broken control must fail here.
function verify(receiverDb, senderDb) {
  const expected = Array.from({length: count}, (_, n) => [n + 1, n, id(n), card(n)])
  assert.deepEqual(effects(receiverDb), expected, 'receiver effects differ')
  // The first action lost its reply and was acknowledged once by the retry.
  const want = Array.from({length: count}, (_, n) => ({n, id: id(n), status: 'delivered', writer: n < half ? 'old' : 'new',
    acked_by: 'new', acks: 1}))
  assert.deepEqual(outbox(senderDb), want, 'outbox records differ')
  return {effects: expected.length, records: want.length}
}

// `dedup` is the receiver's guard for the restart; it is 'off' only for the
// control. One `outageMs` is awaited with a retry every `step` milliseconds.
async function flow(dir, name, dedup, outageMs) {
  const receiverDb = join(dir, name + '-receiver.sqlite')
  const senderDb = join(dir, name + '-outbox.sqlite')
  const workerFor = (side, options) => worker(apps[side], senderDb, {name: side, ...options})
  let restarted
  const broken = receiver(receiverDb, {crash: true})
  try {
    await workerFor('old', {mode: 'seed', start: 0, end: half})
    const url = await broken.url()
    // The reply is lost after the receiver committed the first action.
    const lost = await workerFor('old', {mode: 'drain', url})
    assert.equal(lost.code,3)
    assert.equal(broken.messages.at(-1)?.stage,'committed')
    await broken.exited
    assert.deepEqual([lost.code, lost.outcomes], [3, [{n: 0, status: 'unacked', error: 'UND_ERR_SOCKET'}]])
    assert.equal(broken.exit.signal, 'SIGKILL')

    // No receiver listens for the whole outage. The other installation
    // seeds the second half meanwhile and both retry every `step`.
    await workerFor('new', {mode: 'seed', start: half, end: count})
    // The clock starts after seeding, so the measured outage is conservative.
    const start=performance.now()
    const attempts=[]
    for (;;) {
      const side=attempts.length%2 ? 'old' : 'new'
      const at=performance.now()-start
      const down=await workerFor(side,{mode:'drain',url})
      assert.equal(down.code,3)
      assert.deepEqual(down.outcomes,[{n:0,status:'unacked',error:'ECONNREFUSED'}])
      attempts.push({at,side,...down.outcomes[0]})
      if(at>=outageMs) break
      await delay(Math.min(step,Math.ceil(outageMs-at)))
    }
    const outage={ms:performance.now()-start,attempts}
    assert.ok(outage.ms>=outageMs)
    // One effect and every record survived the outage unchanged.
    assert.deepEqual([effects(receiverDb), stored(senderDb)],
      [[[1, 0, id(0), card(0)]], [...Array.from({length: half}, (_, n) => [n, n ? 'ready' : 'unacked', 0]),
        ...Array.from({length: half}, (_, i) => [half + i, 'ready', 0])]], 'outage changed the stores')

    restarted = receiver(receiverDb, {dedup})
    const again = await restarted.url()
    const retry = await workerFor('new', {mode: 'drain', url: again})
    const idle = await workerFor('old', {mode: 'drain', url: again})
    assert.deepEqual([idle.code, idle.outcomes], [0, []])
    assert.deepEqual(retry.outcomes.slice(0, 2), [{n: 0, status: dedup === 'on' ? 'duplicate' : 'delivered'}, {n: 1, status: 'delivered'}])
    assert.equal(retry.code,0)
    assert.equal(retry.outcomes.length, count)
    return {lost, outage, retry: {code: retry.code, version: retry.version, first: retry.outcomes[0]}, idle: idle.outcomes.length,
      ...verify(receiverDb, senderDb)}
  } finally {
    await broken.stop()
    if (restarted) {
      await restarted.stop()
      assert.deepEqual(restarted.exit, {code: 0, signal: null}, restarted.stderr)
    }
  }
}

// The control waits no outage: it isolates the receiver's guard.
async function control(dir) {
  const receiverDb = join(dir, 'control-receiver.sqlite')
  await assert.rejects(flow(dir, 'control', 'off', 0),
    error => error.code === 'ERR_ASSERTION' && error.message.startsWith('receiver effects differ'))
  const found = effects(receiverDb)
  // The retry of the first action was stored a second time.
  assert.deepEqual(found.slice(0, 2), [[1, 0, id(0), card(0)], [2, 0, id(0), card(0)]])
  return {name: 'no-dedup', detected: true, effects: found.length, expected: count}
}

// A successful HTTP status with a mismatched receipt cannot advance the cursor.
async function wrongAnswer(dir,fault) {
  const senderDb=join(dir,fault+'-outbox.sqlite')
  const receiverDb=join(dir,fault+'-effects.sqlite')
  const bad=receiver(receiverDb,{dedup:fault})
  try {
    await worker(apps.old,senderDb,{mode:'seed',start:0,end:2,name:'old'})
    const url=await bad.url()
    const result=await worker(apps.new,senderDb,{mode:'drain',name:'new',url})
    assert.equal(result.code,2)
    assert.deepEqual(result.outcomes,[{n:0,status:'conflict',http:200,answer:fault==='wrong-id'?card(0):'wrong'}])
    assert.deepEqual(stored(senderDb),[[0,'conflict',0],[1,'ready',0]])
    assert.deepEqual(effects(receiverDb),[[1,0,id(0),card(0)]])
  } finally {await bad.stop()}
  const good=receiver(receiverDb)
  try {
    const result=await worker(apps.old,senderDb,{mode:'drain',name:'old',url:await good.url()})
    assert.equal(result.code,0)
    assert.deepEqual(result.outcomes,[{n:0,status:'duplicate'},{n:1,status:'delivered'}])
    assert.deepEqual(stored(senderDb),[[0,'delivered',1],[1,'delivered',1]])
    assert.deepEqual(effects(receiverDb),[[1,0,id(0),card(0)],[2,1,id(1),card(1)]])
  } finally {await good.stop()}
  return {name:fault,detected:true,effects:2}
}

let apps, dir
try {
  apps = Object.fromEntries(['old', 'new'].map((name, i) => [name, realpathSync(process.argv[2 + i])]))
  assert.notEqual(apps.old, apps.new)
  const installations = {}
  for (const [name, app] of Object.entries(apps)) installations[name] = (await installedSDK(app)).version
  const outageMs = Number(process.env.ALULA_OUTAGE_MS ?? 1000)
  assert.ok(Number.isInteger(outageMs) && outageMs >= 0)
  dir = mkdtempSync(join(tmpdir(), 'alula-backlog-'))
  // Sequential: a failed flow stops here with its processes already closed.
  const backlog = await flow(dir, 'backlog', 'on', outageMs)
  const controls = [await control(dir),await wrongAnswer(dir,'wrong-answer'),await wrongAnswer(dir,'wrong-id')]
  console.log(JSON.stringify({ok: true, node: process.version, tree: 'test/native-session/fixtures/038/move.json', installations,
    count, retryStepMs: step, outageMs, backlog, controls}))
} catch (error) {
  console.log(JSON.stringify({ok: false, error: error.stack}))
  process.exitCode = 1
} finally {
  if (dir) rmSync(dir, {recursive: true, force: true})
}
