// Long-run transitions, heap growth by series and a real SIGKILL between a
// durable host write and its checkpoint. Run with --expose-gc.
import assert from 'node:assert/strict'
import {spawn, execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {arch, cpus, platform, release, tmpdir, totalmem, availableParallelism} from 'node:os'
import {join, sep} from 'node:path'
import {pathToFileURL} from 'node:url'

// Inputs are read inside the checked block so a missing fixture is reported.
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
let trees, task, pairs, inputs
function inputsFromCheckout() {
  trees = {
    '0.34': read('fixtures/move/move.json'),
    '0.36': read('test/native-session/fixtures/036/move.json'),
    '0.37': read('test/native-session/fixtures/037/move.json'),
    '0.38': read('test/native-session/fixtures/038/move.json')
  }
  for (const [v, text] of Object.entries(trees)) assert.equal(JSON.parse(text).alula_version, v)
  task = read('test/kanban038/task.alula.json')
  pairs = JSON.parse(read('test/data/kanban-matrix.json')).pairs
  inputs = pairs.map(({phase, event}) => ({phase, input_event: event}))
}
const series = 20, warmup = 3
const perSeries = {decisions: 100000, cycles: 1500}
const minTransitions = 2000000
// Retained heap after GC may not grow by more than this across the measured
// series: total, relative to the first series, or per series.
const limits = {growthBytes: 4 * 1024 * 1024, growthRatio: 0.05, slopeBytes: 16 * 1024}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

function install(dir) {
  const root = realpathSync(dir)
  const require = createRequire(join(root, 'package.json'))
  function entry(name) {
    const file = realpathSync(require.resolve(name))
    assert.ok(file.startsWith(join(root, 'node_modules/alula') + sep), name + ' escapes the consumer')
    return import(pathToFileURL(file))
  }
  const manifest = join(root, 'node_modules/alula/package.json')
  return {entry, version: JSON.parse(readFileSync(manifest, 'utf8')).version,
    digest: createHash('sha256').update(readFileSync(manifest)).digest('hex')}
}

// Least-squares slope of retained heap against the transition count.
function judge(heaps, counts, transitionsPerSeries) {
  const center = counts.reduce((a, b) => a + b, 0) / counts.length
  const mean = heaps.reduce((a, b) => a + b, 0) / heaps.length
  const slope = heaps.reduce((s, h, i) => s + (counts[i] - center) * (h - mean), 0) /
    counts.reduce((s, c) => s + (c - center) ** 2, 0)
  const first = median(heaps.slice(0, 3)), last = median(heaps.slice(-3))
  const growthBytes = last - first
  const allowed = Math.max(limits.growthBytes, limits.growthRatio * first)
  const slopeBytes = slope * transitionsPerSeries
  return {first, last, growthBytes, allowed, slopeBytesPerSeries: slopeBytes, limits,
    regression: growthBytes > allowed || slopeBytes > limits.slopeBytes}
}

async function measure(consumer, {decisions, cycles}, leak) {
  const sdk = {}
  async function entry(name) {
    return sdk[name] ??= await consumer.entry(name)
  }
  const {loadDecision} = await entry('alula')
  const {loadSession} = await entry('alula/session')
  const heaps = [], rss = [], elapsed = []
  let transitions = 0
  const retained = []
  for (let s = 0; s < series + warmup; s++) {
    const started = process.hrtime.bigint()
    const decide = loadDecision(JSON.parse(task))
    for (let i = 0; i < decisions; i++) {
      assert.equal(decide(inputs[i % inputs.length]).name, pairs[i % inputs.length].decision)
      transitions++
    }
    for (const [v, text] of Object.entries(trees)) {
      const factory = loadSession(JSON.parse(text))
      const pending = factory.create()
      pending.transition('drop', 'c')
      const point = JSON.stringify(pending.checkpoint())
      assert.equal(factory.describe().alula_version, v)
      for (let i = 0; i < cycles; i++) {
        const card = 'card-' + i % 97
        const run = factory.create()
        assert.equal(run.transition('confirm').status, 'ignored')
        assert.equal(run.transition('drop', card).snapshot.data.pending, card)
        assert.equal(run.transition('drop', 'other').snapshot.data.pending, card)
        assert.equal(run.transition('cancel').snapshot.data.pending, '')
        assert.equal(run.transition('drop', card).status, 'applied')
        assert.equal(run.transition('confirm').snapshot.answer, card)
        assert.equal(factory.resume(JSON.parse(point)).transition('confirm').snapshot.answer, 'c')
        transitions += 7
        if (leak) retained.push(run.snapshot())
      }
    }
    elapsed.push(Number(process.hrtime.bigint() - started))
    global.gc()
    heaps.push(process.memoryUsage().heapUsed)
    rss.push(process.memoryUsage().rss)
  }
  return {transitions, heaps, rss, elapsed, retained: retained.length}
}

// Run one host step. With `killOn` the process is killed with SIGKILL as
// soon as it reports that step, before anything else can happen.
function host(child, args, killOn) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [child, ...args], {stdio: ['pipe', 'pipe', 'pipe']})
    let buffer = '', stderr = ''
    const timer = setTimeout(() => { proc.kill('SIGKILL'); reject(new Error('host step timed out')) }, 60000)
    proc.stderr.on('data', chunk => { stderr += chunk })
    proc.stdin.on('error', () => {})
    proc.stdout.on('data', chunk => {
      buffer += chunk
      let end
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 1)
        if (!line.trim()) continue
        let message
        try { message = JSON.parse(line) } catch { continue }
        if (message.step === 'failed') {
          clearTimeout(timer)
          proc.kill('SIGKILL')
          reject(new Error('host step failed: ' + message.error))
        } else if (message.step === killOn) proc.kill('SIGKILL')
        else if (message.step === 'done') {
          clearTimeout(timer)
          proc.stdin.end()
          resolve({...message, signal: null, code: 0, stderr})
        }
      }
    })
    proc.on('exit', (code, signal) => {
      if (!killOn) return
      clearTimeout(timer)
      try {
        assert.equal(signal, 'SIGKILL', 'host was not interrupted')
        assert.equal(code, null)
        assert.equal(stderr, '')
        resolve({signal, code, stderr})
      } catch (error) { reject(error) }
    })
  })
}

async function interruption(consumer, dir) {
  const tree = join(dir, 'move-038.json'), foreign = join(dir, 'move-037.json')
  writeFileSync(tree, trees['0.38'])
  writeFileSync(foreign, trees['0.37'])
  const child = new URL('./endurance-child.mjs', import.meta.url).pathname
  const base = [consumer, tree, foreign]
  const ledger = file => readFileSync(join(dir, file), 'utf8').split('\n').filter(Boolean)
    .map(line => JSON.parse(line))
  const report = {points: {}, journal: 0, refusals: 0}
  // Each point kills a fresh host at a different moment of the same Move.
  for (const [name, killed] of [['afterCheckpoint', 'saved'], ['afterEffect', 'effect']]) {
    const journal = join(dir, name + '.journal')
    const saved = join(dir, name + '.saved.json')
    const out = join(dir, name + '.out.json')
    writeFileSync(journal, '')
    const id = 'move:' + name
    const killedOpen = await host(child, [...base, journal, saved, saved, id, 'open'], 'saved')
    if (killed === 'effect') {
      const killedCommit = await host(child, [...base, journal, saved, out, id, 'commit'], 'effect')
      assert.equal(ledger(name + '.journal').length, 1, 'effect is not durable before the kill')
      Object.assign(killedOpen, killedCommit)
    } else {
      assert.equal(ledger(name + '.journal').length, 0)
    }
    assert.throws(() => readFileSync(out), 'a killed host wrote its completed checkpoint')
    const retried = await host(child, [...base, journal, saved, out, id, 'retry', '--dedup'])
    assert.equal(retried.skipped, killed === 'effect')
    assert.equal(retried.refused, 3)
    report.refusals += retried.refused
    assert.equal(ledger(name + '.journal').length, 1, 'retry duplicated a host write')
    const replayed = await host(child, [...base, journal, out, out + '.replay', id, 'replay', '--dedup'])
    assert.equal(replayed.status, 'ignored')
    assert.equal(ledger(name + '.journal').length, 1, 'terminal replay duplicated a host write')
    report.journal += ledger(name + '.journal').length
    report.points[name] = {killed, effectBeforeKill: killed === 'effect', retried: retried.status,
      skippedWrite: retried.skipped, hostWrites: 1}
  }
  // Injected fault: a retry that ignores the ledger must be reported.
  const control = join(dir, 'control.journal')
  copyFileSync(join(dir, 'afterEffect.journal'), control)
  const faulty = await host(child, [...base, control, join(dir, 'afterEffect.saved.json'),
    join(dir, 'control.out.json'), 'move:afterEffect', 'retry', '--no-dedup'])
  assert.equal(faulty.skipped, false)
  const writes = ledger('control.journal').length
  assert.equal(writes, 2, 'the fault control did not duplicate the write')
  report.duplicateWriteDetected = writes !== 1
  return report
}

async function verify(consumerDir, cli) {
  inputsFromCheckout()
  assert.equal(typeof global.gc, 'function', 'Run with --expose-gc')
  assert.equal(Number(process.versions.node.split('.')[0]), 24, 'Node 24 is required')
  const consumer = install(consumerDir)
  const dir = mkdtempSync(join(tmpdir(), 'alula-endurance-'))
  try {
    const started = Date.now()
    const run = await measure(consumer, perSeries, false)
    assert.equal(run.retained, 0)
    const heaps = run.heaps.slice(warmup)
    const counts = heaps.map((_, i) => (i + warmup) * (perSeries.decisions + 7 * perSeries.cycles * 4))
    const memory = judge(heaps, counts, counts[1] - counts[0])
    const ms = run.elapsed.slice(warmup)
    // The same judge must fail on a series that retains every session.
    const leak = await measure(consumer, {decisions: 20000, cycles: 500}, true)
    assert.ok(leak.retained > 0)
    const leakHeaps = leak.heaps.slice(warmup)
    const leakCounts = leakHeaps.map((_, i) => (i + warmup) * (20000 + 7 * 500 * 4))
    const control = judge(leakHeaps, leakCounts, leakCounts[1] - leakCounts[0])
    const transitions = run.transitions + leak.transitions
    assert.ok(transitions >= minTransitions, 'too few transitions')
    assert.ok(control.regression, 'the leak control was not detected')
    let identity = null
    try {
      identity = {version: execFileSync(cli, ['--version'], {encoding: 'utf8'}).trim(),
        sha256: createHash('sha256').update(readFileSync(cli)).digest('hex')}
    } catch { /* The CLI is recorded when present; the check does not run it. */ }
    return {ok: !memory.regression && control.regression, transitions, measuredTransitions: run.transitions,
      minTransitions, decisions: perSeries.decisions * (series + warmup), sessionTransitionsPerCycle: 7,
      memory: {...memory, series, warmup, samples: run.heaps, nsPerTransition: median(ms) / counts[1]},
      rss: run.rss, leakControl: {retained: leak.retained, growthBytes: control.growthBytes,
        slopeBytesPerSeries: control.slopeBytesPerSeries, detected: control.regression},
      interruption: await interruption(consumerDir, dir),
      sdk: {package: consumer.version, manifestSha256: consumer.digest, entry: 'alula/session and alula via createRequire'},
      cli: identity, seconds: (Date.now() - started) / 1000,
      environment: {node: process.version, v8: process.versions.v8, os: platform(), release: release(),
        arch: arch(), cpu: cpus()[0].model, parallelism: availableParallelism(), totalMemory: totalmem()},
      inputs: {format: ['0.34', '0.36', '0.37', '0.38'], decisionPairs: inputs.length,
        taskBytes: Buffer.byteLength(task), treesBytes: Object.values(trees).map(t => Buffer.byteLength(t))}}
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

try {
  const [consumerDir, cli, ...extra] = process.argv.slice(2)
  assert.equal(extra.length, 0, 'Usage: verify-endurance.mjs ABS_CONSUMER_DIR ABS_CLI')
  assert.ok(consumerDir?.startsWith('/'), 'ABS_CONSUMER_DIR must be absolute')
  const report = await verify(consumerDir, cli)
  console.log(JSON.stringify(report))
  if (!report.ok) process.exitCode = 1
} catch (error) {
  console.log(JSON.stringify({ok: false, error: error.stack}))
  process.exitCode = 1
}
