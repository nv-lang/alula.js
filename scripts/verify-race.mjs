// Two installed SDKs race as real processes over one SQLite file. The host
// effect and the journal entry commit together behind a compare-and-swap on
// the bound revision. Children are synchronized only through IPC.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import {installedSDK} from './installed-sdk.mjs'

const writer = fileURLToPath(new URL('./race-writer.mjs', import.meta.url))
const tree = fileURLToPath(new URL('../test/native-session/fixtures/038/move.json', import.meta.url))
const op = 'move-038-race'
const card = 'card-038'
const SCHEMA = `CREATE TABLE journal(op TEXT PRIMARY KEY, status TEXT NOT NULL, revision INTEGER NOT NULL,
  checkpoint TEXT NOT NULL, writer TEXT NOT NULL);
CREATE TABLE effects(op TEXT PRIMARY KEY, answer TEXT NOT NULL, writer TEXT NOT NULL)`

function startWriter(app, db, options) {
  const record = {messages: [], stderr: '', exitCode: null, signal: null}
  let markReady
  const ready = new Promise(resolve => { markReady = resolve })
  const args = [writer, '--app=' + app, '--db=' + db, '--tree=' + tree,
    ...Object.entries({op, ...options}).map(([key, value]) => '--' + key + '=' + value)]
  const child = spawn(process.execPath, args, {stdio: ['ignore', 'ignore', 'pipe', 'ipc']})
  const done = new Promise(resolve => {
    // A stuck child fails the run instead of hanging it.
    const watchdog = setTimeout(() => {
      child.kill('SIGKILL')
      record.timeout = true
    }, 30000)
    child.stderr.on('data', chunk => { record.stderr += chunk })
    child.on('error', error => { record.stderr += error.message; markReady(record) })
    child.on('message', message => {
      record.messages.push(message)
      // A kill point is reached exactly when the child reports it.
      if (message.stage === options.kill) child.kill('SIGKILL')
      if (message.stage === 'ready' && options.release === 'solo') child.send('go')
      if (message.stage === 'ready' || message.stage === 'failed') markReady(record)
    })
    child.on('close', (code, signal) => {
      clearTimeout(watchdog)
      Object.assign(record, {exitCode: code, signal})
      // Resolves at 'ready', and also when the child exits before it.
      markReady(record)
      resolve(record)
    })
  })
  return {child, ready, done, record}
}

// The parent releases both writers only after each one holds the same revision.
async function concurrently(writers, db) {
  const runs = writers.map(({app, options}) => startWriter(app, db, {...options, release: 'race'}))
  try {
    const ready = await Promise.all(runs.map(run => run.ready))
    for (const record of ready) {
      assert.equal(record.messages[0]?.stage,'ready',record.messages[0]?.error ?? record.stderr)
      assert.equal(record.messages[0].revision,0)
    }
    assert.notEqual(ready[0].messages[0].pid,ready[1].messages[0].pid)
    for (const run of runs) run.child.send('go')
    return await Promise.all(runs.map(run => run.done))
  } finally {
    for (const run of runs) if (run.child.connected) run.child.kill('SIGKILL')
    await Promise.all(runs.map(run => run.done))
  }
}

async function alone(app, db, options) {
  const run = startWriter(app, db, {...options, release: 'solo'})
  await run.ready
  return run.done
}

function exited(run) {
  assert.equal(run.exitCode, 0, run.stderr)
  assert.equal(run.signal, null)
  const last = run.messages.at(-1)
  assert.equal(last.stage, 'done')
  return last.status
}
function killed(run, point) {
  assert.ok(!run.timeout)
  assert.equal(run.signal, 'SIGKILL')
  assert.ok(run.messages.some(message => message.stage === point), point + ' barrier')
  assert.ok(!run.messages.some(message => message.stage === 'done'), 'no acknowledgment after kill')
}

// A fresh connection replays or rolls back the journal left by a killed writer.
function read(db) {
  const connection = new DatabaseSync(db)
  try {
    const row = connection.prepare('SELECT status, revision, writer, checkpoint FROM journal WHERE op = ?').get(op)
    const checkpoint = JSON.parse(row.checkpoint)
    return {status: row.status, revision: row.revision, writer: row.writer,
      state: checkpoint.state, data: checkpoint.data,
      effects: connection.prepare('SELECT op, answer, writer FROM effects ORDER BY op').all()
        .map(effect => [effect.op, effect.answer, effect.writer])}
  } finally {
    connection.close()
  }
}

// Ground truth is the storage, never the writers' own reports. The broken
// controls must fail here: every winner they could claim is checked.
function verifyStore(db, winner) {
  const actual = read(db)
  const expected = winner === null
    ? {status: 'pending', revision: 0, writer: 'host', state: 'Waiting', effects: []}
    : {status: 'completed', revision: 1, writer: winner, state: 'Applied', effects: [[op, card, winner]]}
  assert.deepEqual(actual, {...expected, data: {pending: card}})
  return actual
}

async function verify(oldDir, newDir) {
  const apps = {old: oldDir, new: newDir}
  const versions = {}
  for (const [name, dir] of Object.entries(apps)) versions[name] = (await installedSDK(dir)).version
  assert.notEqual(realpathSync(oldDir), realpathSync(newDir))
  const dir = mkdtempSync(join(tmpdir(), 'alula-race-'))
  const scenarios = []
  const controls = []
  try {
    const model = JSON.parse(readFileSync(tree, 'utf8'))
    assert.equal(model.alula_version, '0.38')
    assert.equal(model.machine, 'Move')
    const factory = (await installedSDK(apps.old)).loadSession(model)
    const run = factory.create()
    assert.equal(run.transition('drop', card).status, 'applied')
    const checkpoint = run.checkpoint()
    assert.equal(checkpoint.state, 'Waiting')
    // The host's own copy of the pending record, kept outside the store.
    const pending = join(dir, 'pending.json')
    writeFileSync(pending, JSON.stringify({revision: 0, checkpoint: JSON.stringify(checkpoint)}))

    // A fresh store per scenario with one pending record at revision 0.
    async function store(name) {
      const db = join(dir, name + '.sqlite')
      const connection = new DatabaseSync(db)
      try {
        connection.exec(SCHEMA)
        connection.prepare("INSERT INTO journal(op, status, revision, checkpoint, writer) VALUES (?, 'pending', 0, ?, 'host')")
          .run(op, JSON.stringify(checkpoint))
      } finally {
        connection.close()
      }
      verifyStore(db, null)
      return db
    }
    const fromJournal = {guard: 'on', kill: 'none', checkpoint: 'journal'}
    const fromPending = {guard: 'on', kill: 'none', checkpoint: pending}
    const names = ['old', 'new']
    const retry = async (db, winner, steps) => {
      const retries = []
      for (const [name, options, expected] of steps) {
        const status = exited(await alone(apps[name], db, {...options, name}))
        assert.equal(status, expected, name + ' retry')
        retries.push({by: name, from: options.checkpoint === 'journal' ? 'journal' : 'stale-pending',
          status, state: verifyStore(db, winner)})
      }
      return retries
    }

    // 1. Two live writers from the same revision.
    {
      const db = await store('race')
      const runs = await concurrently(names.map(name => ({app: apps[name], options: {...fromJournal, name}})), db)
      const statuses = runs.map(exited)
      assert.deepEqual([...statuses].sort(), ['applied', 'conflict'])
      const winner = names[statuses.indexOf('applied')]
      const loser = names[statuses.indexOf('conflict')]
      const retries = await retry(db, winner, [
        [loser, fromPending, 'conflict'], ['old', fromJournal, 'ignored'], ['new', fromJournal, 'ignored']])
      scenarios.push({name: 'race', winner, loser, retries, state: verifyStore(db, winner)})
    }

    // 2. One writer is killed on both sides of COMMIT; the other installation retries.
    for (const [killedName, other] of [['old', 'new'], ['new', 'old']]) {
      const victim = {name: killedName, checkpoint: 'journal'}
      const db = await store('before-commit-' + killedName)
      killed(await alone(apps[killedName], db, {...victim, guard: 'on', kill: 'before-commit'}), 'before-commit')
      const reopened = verifyStore(db, null)
      const retries = await retry(db, other, [
        [other, fromJournal, 'applied'], [killedName, fromPending, 'conflict'],
        ['old', fromJournal, 'ignored'], ['new', fromJournal, 'ignored']])
      scenarios.push({name: 'before-commit', killed: killedName, reopened, retries, state: verifyStore(db, other)})

      const late = await store('after-commit-' + killedName)
      killed(await alone(apps[killedName], late, {...victim, guard: 'on', kill: 'after-commit'}), 'after-commit')
      const committed = verifyStore(late, killedName)
      const lateRetries = await retry(late, killedName, [
        [other, fromPending, 'conflict'], ['old', fromJournal, 'ignored'], ['new', fromJournal, 'ignored']])
      scenarios.push({name: 'after-commit', killed: killedName, reopened: committed, retries: lateRetries,
        state: verifyStore(late, killedName)})
    }

    // A changed but still pending operation distinguishes revision checking
    // from merely testing the status or relying on a unique effects table.
    for (const guard of ['on','status-only']) {
      const db = await store('replacement-' + guard)
      const replacement = factory.create()
      replacement.transition('drop','replacement')
      const connection = new DatabaseSync(db)
      try {
        const change = connection.prepare('UPDATE journal SET revision=1, checkpoint=? WHERE op=? AND revision=0')
        assert.equal(change.run(JSON.stringify(replacement.checkpoint()),op).changes,1)
      } finally { connection.close() }
      const status = exited(await alone(apps.old,db,{...fromPending, name:'old',guard}))
      const current = read(db)
      if (guard === 'status-only') {
        assert.equal(status,'applied')
        assert.deepEqual(current.effects,[[op,card,'old']])
        controls.push({name:'stale-overwrite',state:current,detected:true})
      } else {
        assert.equal(status,'conflict')
        assert.deepEqual(current,{status:'pending',revision:1,writer:'host',state:'Waiting',
          data:{pending:'replacement'},effects:[]})
        assert.equal(exited(await alone(apps.new,db,{...fromJournal,name:'new'})),'applied')
        const final = read(db)
        assert.deepEqual(final,{status:'completed',revision:2,writer:'new',state:'Applied',
          data:{pending:'replacement'},effects:[[op,'replacement','new']]})
        scenarios.push({name:'replacement',status,current,final})
      }
    }

    // 3. Negative controls: the same verifyStore() must reject a broken guard.
    {
      const db = await store('control-broken')
      const runs = await concurrently(names.map(name => ({app: apps[name], options: {...fromJournal, name, guard: 'broken'}})), db)
      const statuses = runs.map(exited)
      assert.deepEqual(statuses, ['applied', 'applied'])
      for (const winner of [null, 'old', 'new']) assert.throws(() => verifyStore(db, winner), {code: 'ERR_ASSERTION'})
      assert.equal(read(db).revision,2)
      controls.push({name: 'broken-cas', statuses, state: read(db), detected: true})
    }
    {
      const db = await store('control-split')
      killed(await alone(apps.old, db, {name: 'old', checkpoint: pending, guard: 'split', kill: 'before-commit'}), 'before-commit')
      for (const winner of [null, 'old']) assert.throws(() => verifyStore(db, winner), {code: 'ERR_ASSERTION'})
      assert.deepEqual(read(db).effects,[[op,card,'old']])
      assert.equal(read(db).status,'pending')
      controls.push({name: 'split-effect', state: read(db), detected: true})
    }
    return {ok: true, node: process.version, tree: 'test/native-session/fixtures/038/move.json',
      alulaVersion: model.alula_version, installations: versions, operation: op, scenarios, controls}
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

try {
  console.log(JSON.stringify(await verify(...process.argv.slice(2))))
} catch (error) {
  console.log(JSON.stringify({ok: false, error: error.stack}))
  process.exitCode = 1
}
