// Compare actual installations. Import and fixture I/O are outside timed loops.
import assert from 'node:assert/strict'
import {readFileSync, realpathSync} from 'node:fs'
import {createRequire} from 'node:module'
import {arch, cpus, platform, release, totalmem, availableParallelism} from 'node:os'
import {join, sep} from 'node:path'
import {pathToFileURL} from 'node:url'

const read = name => readFileSync(new URL('../test/' + name, import.meta.url), 'utf8')
const task = read('kanban038/task.alula.json')
const move = read('native-session/fixtures/038/move.json')
const {pairs} = JSON.parse(read('data/kanban-matrix.json'))
const inputs = pairs.map(({phase, event}) => ({phase, input_event: event}))
const rounds = 9, warmup = 3
const thresholds = {load: 0.35, decision: 0.20, restore: 0.20, heapSession: 0.15}
const iterations = {load: 200, decision: 5000 * inputs.length, restore: 4000, heapSession: 4000}
const median = values => [...values].sort((a,b) => a-b)[Math.floor(values.length/2)]
function summary(samples) {
  const center = median(samples)
  return {samples, median: center, min: Math.min(...samples), max: Math.max(...samples),
    medianAbsoluteDeviation: median(samples.map(n => Math.abs(n-center)))}
}
function judge(previous, candidate, threshold) {
  const ratio = summary(candidate.map((v,i) => v / previous[i]))
  const slower = ratio.samples.filter(v => v > 1 + threshold).length
  return {previous: summary(previous), candidate: summary(candidate), ratio, threshold, slower,
    regression: slower >= 6}
}
async function consumer(dir) {
  const root = realpathSync(dir)
  const require = createRequire(join(root, 'package.json'))
  function entry(name) {
    const file = realpathSync(require.resolve(name))
    assert.ok(file.startsWith(join(root, 'node_modules/alula') + sep))
    return import(pathToFileURL(file))
  }
  const {loadDecision} = await entry('alula')
  const {loadSession} = await entry('alula/session')
  const decide = loadDecision(JSON.parse(task))
  const factory = loadSession(JSON.parse(move))
  assert.equal(inputs.length, 12)
  for (const [i,input] of inputs.entries()) assert.equal(decide(input).name, pairs[i].decision)
  const pending = () => {
    const run = factory.create()
    run.feed('drop', 'card')
    return run
  }
  const checkpoint = JSON.stringify(pending().checkpoint())
  const restore = () => factory.resume(JSON.parse(checkpoint)).transition('confirm')
  assert.equal(restore().snapshot.answer, 'card')
  return {loadDecision, checkpoint, pending, restore, decide}
}
function sample({loadDecision, pending, restore, decide}) {
  global.gc()
  const timed = (count, work) => {
    let sink = 0
    const start = process.hrtime.bigint()
    for (let i=0; i<count; i++) sink += work(i)
    const ns = Number(process.hrtime.bigint()-start)
    assert.ok(sink > 0)
    return ns/count
  }
  const load = timed(iterations.load, () => typeof loadDecision(JSON.parse(task)) === 'function')
  const decision = timed(iterations.decision, i => decide(inputs[i % inputs.length]).name.length)
  const restored = timed(iterations.restore, () => restore().snapshot.answer.length)
  global.gc()
  const before = process.memoryUsage().heapUsed
  const keep = Array.from({length: iterations.heapSession}, pending)
  global.gc()
  const heapSession = (process.memoryUsage().heapUsed - before) / keep.length
  assert.ok(keep.every(run => run.snapshot().state === 'Waiting'))
  return {load, decision, restore: restored, heapSession}
}

async function verify(previous, candidate) {
  assert.equal(typeof global.gc, 'function', 'Run with --expose-gc')
  const apps = [await consumer(previous), await consumer(candidate)]
  assert.notEqual(apps[0].loadDecision, apps[1].loadDecision)
  assert.equal(apps[0].checkpoint, apps[1].checkpoint)
  const values = [[], []]
  for (let i=0; i<warmup+rounds; i++) {
    for (const side of i%2 ? [1,0] : [0,1]) {
      const row = sample(apps[side])
      if (i < warmup) continue
      for (const v of Object.values(row)) assert.ok(Number.isFinite(v) && v > 0, 'Invalid sample')
      values[side].push(row)
    }
  }
  const metrics = {}
  for (const [key,limit] of Object.entries(thresholds)) {
    const [base,next] = values.map(rows => rows.map(row => row[key]))
    metrics[key] = judge(base, next, limit)
  }
  return {ok: Object.values(metrics).every(m => !m.regression), metrics, rounds, warmup, iterations,
    environment: {node: process.version, v8: process.versions.v8, os: platform(), release: release(),
      arch: arch(), cpu: cpus()[0].model, parallelism: availableParallelism(), totalMemory: totalmem()},
    inputs: {format: '0.38', taskBytes: Buffer.byteLength(task), moveBytes: Buffer.byteLength(move),
      checkpointBytes: Buffer.byteLength(apps[0].checkpoint), pairs: inputs.length},
    units: {load: 'ns/op', decision: 'ns/op', restore: 'ns/op', heapSession: 'bytes/session'}}
}
try {
  const report = await verify(...process.argv.slice(2))
  console.log(JSON.stringify(report))
  if (!report.ok) process.exitCode = 1
} catch (error) {
  console.log(JSON.stringify({ok: false, error: error.stack}))
  process.exitCode = 1
}
