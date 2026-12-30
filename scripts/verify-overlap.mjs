// Two installed SDKs run in separate long-lived processes while this script
// controls which writer and revision can commit each operation. This check
// deliberately lets both SDKs compute results before the host chooses a write.
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'
import {spawn} from 'node:child_process'
import {readFileSync, realpathSync} from 'node:fs'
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
// One request per message. Requests are issued without waiting for replies.
function channel(name, directory) {
  const child = spawn(process.execPath,
    [fileURLToPath(new URL('./overlap-child.mjs', import.meta.url)), directory],
    {stdio: ['ignore', 'pipe', 'pipe', 'ipc']})
  const waiting = new Map()
  const state = {name, directory, pid: child.pid, sent: 0, peak: 0, live: 0, stderr: ''}
  let next = 1
  child.on('error', error => { state.stderr += error.message })
  child.stderr.on('data', chunk => { state.stderr += chunk })
  state.exited = new Promise(resolve => child.on('close', (code, signal) => {
    state.exit = {code, signal}
    for (const pending of waiting.values()) pending.reject(new Error(name + ' exited ' + state.stderr))
    waiting.clear()
    resolve()
  }))
  child.on('message', message => {
    state.live--
    const pending = waiting.get(message.id)
    waiting.delete(message.id)
    if (!pending) return
    if (message.ok) pending.resolve(message.value)
    else {
      const Constructor = message.error.name==='TypeError' ? TypeError : Error
      pending.reject(new Constructor(message.error.message))
    }
  })
  state.stop = () => {
    const timer = setTimeout(()=>child.kill('SIGKILL'),5000)
    if (child.connected) child.send({id: 0, op: 'stop'})
    return state.exited.finally(()=>clearTimeout(timer))
  }
  state.request = message => new Promise((resolve, reject) => {
    if (!child.connected) return reject(new Error(name + ' disconnected'))
    const id = next++
    const timer = setTimeout(() => { waiting.delete(id); child.kill('SIGKILL'); reject(new Error(name + ' timed out')) }, 15000)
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

// A record can return to exactly the same state and data after cancellation.
// Check the revision separately so that equal bytes cannot authorize a replay.
async function exchange(key, origin, other, broken=false) {
  const {start,idle,waiting} = model(key)
  const text = key + '-' + origin
  const prepare = async (side, checkpoint) => {
    let run = await step(side,{key,checkpoint,signal:start,input:text})
    assert.equal(run.status,'applied')
    if (start==='edit') run = await step(side,{key,checkpoint:run.checkpoint,signal:'send'})
    assert.equal(run.snapshot.state,waiting)
    return run.checkpoint
  }
  const first = await prepare(origin)
  const cancel = await step(other,{key,checkpoint:first,signal:'cancel'})
  assert.equal(cancel.snapshot.state,idle)
  const current = await prepare(other,cancel.checkpoint)
  assert.deepEqual(current,first)
  const history = [first,current]
  const writes = []
  let revision = 2
  const commit = (writer, expected, result, checkpoint=history[expected-1]) => {
    if (writer!==origin && writer!==other) return 'retired'
    if (!history[expected-1]) return 'unknown'
    if (!isDeepStrictEqual(checkpoint,history[expected-1])) return 'altered'
    if (expected!==revision && !broken) return 'stale'
    assert.equal(result.status,'applied')
    assert.equal(result.snapshot.answer,text)
    writes.push(result.snapshot.answer)
    revision++
    return 'saved'
  }
  const [late,valid] = await Promise.all([
    step(origin,{key,checkpoint:first,signal:'confirm'}),
    step(other,{key,checkpoint:current,signal:'confirm'})
  ])
  assert.equal(late.status,'applied')
  assert.equal(commit(other,99,valid),'unknown')
  assert.equal(commit(origin,2,late,{...current,state:idle}),'altered')
  assert.equal(commit('retired',2,valid),'retired')
  assert.equal(commit(origin,1,late),broken?'saved':'stale')
  assert.equal(commit(other,2,valid),'saved')
  assert.deepEqual(writes,[text],'Duplicate host write')
  for (const side of [origin,other]) {
    const replay = await step(side,{key,checkpoint:valid.checkpoint,signal:'confirm'})
    assert.equal(replay.status,'ignored')
    assert.deepEqual(replay.snapshot,valid.snapshot)
  }
  return {pending:current,completed:valid.checkpoint,revision,writes:writes.length}
}

async function verify(oldDir,newDir,mode) {
  assert.ok(mode===undefined || mode==='--legacy')
  const roots = {old:realpathSync(oldDir),new:realpathSync(newDir)}
  assert.notEqual(roots.old,roots.new)
  const report = {deployments:{}, unsupported:[], exchanges:[], refused:0}
  const keys = []
  const sides = ['old','new']
  const refusal = async promise => {
    await assert.rejects(promise,TypeError)
    report.refused++
  }
  try {
    for (const side of sides) {
      const sdk = await installedSDK(roots[side])
      const client = channels[side] = channel(side,roots[side])
      report.deployments[side] = {version:sdk.version,pid:client.pid}
    }
    assert.notEqual(channels.old.pid,channels.new.pid)
    for (const [key,tree] of Object.entries(trees)) {
      const version = key.slice(-4)
      assert.equal(tree.alula_version,version)
      const load = side=>channels[side].request({op:'load',key,tree})
      assert.equal((await load('new')).alula_version,version)
      if (mode==='--legacy' && ['0.37','0.38'].includes(version)) {
        await refusal(load('old'))
        report.unsupported.push(key)
      } else {
        assert.equal((await load('old')).alula_version,version)
        keys.push(key)
      }
    }
    for (const key of keys) {
      for (const [origin,other] of [['old','new'],['new','old']]) {
        const {pending,completed,revision,writes} = await exchange(key,origin,other)
        for (const side of sides) {
          for (const checkpoint of [pending,completed]) {
            for (const foreign of keys) if (foreign!==key)
              await refusal(step(side,{key:foreign,checkpoint}))
            await refusal(step(side,{key,checkpoint,tree:trees[key],revision:true}))
            await refusal(step(side,{key,checkpoint:{...checkpoint,state:'Missing'}}))
            await refusal(step(side,{key,checkpoint:{...checkpoint,data:{}}}))
          }
        }
        report.exchanges.push({key,origin,other,revision,writes})
      }
      await assert.rejects(exchange(key,'old','new',true),{code:'ERR_ASSERTION',message:/Duplicate host write/})
    }

    // Submit all first requests before awaiting any result, with a unique
    // payload on every chain so that a crossed IPC reply is observable.
    const chains = Array.from({length:64},async (_,i)=>{
      const key = keys[Math.floor(i/2)%keys.length]
      const side = sides[i%2], peer = sides[1-i%2]
      const text = 'parallel-'+i
      const {start} = model(key)
      let run = await step(side,{key,signal:start,input:text})
      if (start==='edit') run = await step(side,{key,checkpoint:run.checkpoint,signal:'send'})
      const final = await step(peer,{key,checkpoint:run.checkpoint,signal:'confirm'})
      assert.equal(final.status,'applied')
      assert.equal(final.snapshot.answer,text)
    })
    for (const side of sides) assert.equal(channels[side].live,32)
    await Promise.all(chains)
    report.parallel = chains.length
  } finally {
    await Promise.all(Object.values(channels).map(c=>c.stop()))
  }
  for (const side of sides) {
    const c = channels[side]
    assert.deepEqual(c.exit,{code:0,signal:null},c.stderr)
    assert.equal(c.live,0)
    Object.assign(report.deployments[side],{requests:c.sent,peak:c.peak})
  }
  return {...report,ok:true}
}
try {
  console.log(JSON.stringify(await verify(...process.argv.slice(2))))
} catch (error) {
  console.log(JSON.stringify({ok:false,error:error.stack}))
  process.exitCode = 1
}
