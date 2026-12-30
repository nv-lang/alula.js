// Long-run transitions, heap growth by series and a real SIGKILL between a
// durable host write and its checkpoint. Run with --expose-gc.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {installedSDK} from './installed-sdk.mjs'
import {copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {arch, cpus, platform, release, tmpdir, totalmem, availableParallelism} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

// Inputs are read inside the checked block so a missing fixture is reported.
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
let trees
function inputsFromCheckout() {
  trees = {
    '0.34': read('fixtures/move/move.json'),
    '0.36': read('test/native-session/fixtures/036/move.json'),
    '0.37': read('test/native-session/fixtures/037/move.json'),
    '0.38': read('test/native-session/fixtures/038/move.json')
  }
  for (const [v, text] of Object.entries(trees)) assert.equal(JSON.parse(text).alula_version, v)
}
const series = 20, warmup = 3
const cyclesPerSeries = 3600
// Retained heap after GC may not grow by more than this across the measured
// series: total, relative to the first series, or per series.
const limits = {growthBytes: 4 * 1024 * 1024, growthRatio: 0.05, slopeBytes: 16 * 1024}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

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

function measure({loadSession}, cycles, leak) {
  const heaps = [], rss = [], elapsed = []
  let transitions = 0
  const retained = []
  for (let s = 0; s < series + warmup; s++) {
    const started = process.hrtime.bigint()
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
        if (s >= warmup) transitions += 7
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
    let output = '', stderr = '', interrupted = false
    const timer = setTimeout(() => {
      proc.kill('SIGKILL')
      reject(new Error('Host step timed out'))
    }, 30000)
    proc.on('error', error => { clearTimeout(timer); reject(error) })
    proc.stderr.on('data', chunk => { stderr += chunk })
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', chunk => {
      output += chunk
      if (killOn && output.includes('\n') && !interrupted) {
        try {
          assert.equal(JSON.parse(output).step, killOn, output)
          interrupted = proc.kill('SIGKILL')
        } catch (error) { proc.kill('SIGKILL'); reject(error) }
      }
    })
    proc.on('close', (code, signal) => {
      clearTimeout(timer)
      try {
        assert.equal(stderr, '')
        assert.equal(signal, killOn ? 'SIGKILL' : null)
        assert.equal(code, killOn ? null : 0, output)
        assert.equal(interrupted, Boolean(killOn))
        const msg = JSON.parse(output)
        assert.equal(msg.step, killOn ?? 'done')
        assert.equal(msg.pid, proc.pid)
        resolve(msg)
      } catch (error) { reject(error) }
    })
  })
}

async function interruption(consumer, dir) {
  const tree = join(dir, 'move-038.json'), foreign = join(dir, 'move-037.json')
  writeFileSync(tree, trees['0.38'])
  writeFileSync(foreign, trees['0.37'])
  const child = fileURLToPath(new URL('./endurance-child.mjs', import.meta.url))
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
    await host(child, [...base, journal, saved, saved, id, 'open'], 'saved')
    if (killed === 'effect') {
      await host(child, [...base, journal, saved, out, id, 'commit'], 'effect')
      assert.equal(ledger(name + '.journal').length, 1, 'effect is not durable before the kill')
    } else {
      assert.equal(ledger(name + '.journal').length, 0)
    }
    assert.throws(() => readFileSync(out), {code:'ENOENT'})
    const retried = await host(child, [...base, journal, saved, out, id, 'retry', '--dedup'])
    assert.equal(retried.answer, 'card')
    assert.equal(retried.skipped, killed === 'effect')
    assert.equal(retried.refused, 3)
    report.refusals += retried.refused
    assert.equal(ledger(name + '.journal').length, 1, 'retry duplicated a host write')
    const replayed = await host(child, [...base, journal, out, out + '.replay', id, 'replay', '--dedup'])
    assert.equal(replayed.status, 'ignored')
    assert.equal(ledger(name + '.journal').length, 1, 'terminal replay duplicated a host write')
    const [write] = ledger(name + '.journal')
    assert.deepEqual([write.id, write.answer, replayed.answer], [id, 'card', 'card'])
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

async function verify(consumerDir) {
  inputsFromCheckout()
  assert.equal(typeof global.gc, 'function', 'Run with --expose-gc')
  const consumer = await installedSDK(consumerDir)
  const dir = mkdtempSync(join(tmpdir(), 'Alula endurance '))
  try {
    const run = measure(consumer, cyclesPerSeries, false)
    assert.ok(run.transitions >= 2000000)
    const perSeries = run.transitions / series
    const counts = Array.from({length:series}, (_,i) => (i+1)*perSeries)
    const memory = judge(run.heaps.slice(warmup), counts, perSeries)
    const leak = measure(consumer, 500, true)
    const control = judge(leak.heaps.slice(warmup), counts, perSeries)
    assert.ok(leak.retained > 0 && control.regression, 'Retained snapshots went undetected')
    return {ok: !memory.regression, transitions:run.transitions, series, warmup, perSeries,
      memory: {...memory, heapSamples:run.heaps, rssSamples:run.rss},
      medianNsPerTransition:median(run.elapsed.slice(warmup))/perSeries,
      leakControl:{retained:leak.retained, detected:control.regression, growthBytes:control.growthBytes},
      interruption: await interruption(consumerDir, dir),
      sdk:consumer.version, formats:Object.keys(trees),
      environment:{node:process.version,v8:process.versions.v8,os:platform(),release:release(),
        arch:arch(),cpu:cpus()[0].model,parallelism:availableParallelism(),totalMemory:totalmem()}}
  } finally {
    rmSync(dir, {recursive:true,force:true})
  }
}

try {
  const report = await verify(process.argv[2])
  console.log(JSON.stringify(report))
  if (!report.ok) process.exitCode = 1
} catch (error) {
  console.log(JSON.stringify({ok: false, error: error.stack}))
  process.exitCode = 1
}
