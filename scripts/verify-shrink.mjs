// Reduce generated failing Move traces on installed packages, keeping one discrepancy.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {installedSDK} from './installed-sdk.mjs'
import {reduceTrace} from './shrink-trace.mjs'

// The deliberate error: a session opened from a checkpoint misreports two signals.
// Its state moves on, so each lie is visible only at the command that tells it.
const fault = {
  drop: 'data is reported empty',
  cancel: 'the state is reported unchanged',
}
function candidate(factory) {
  const wrap = (session, resumed) => ({
    checkpoint: () => session.checkpoint(),
    snapshot: () => session.snapshot(),
    transition(name, input) {
      const before = session.snapshot(), result = session.transition(name, input)
      if (resumed && before.state === 'Ready' && name === 'drop') return {...result, snapshot: {...result.snapshot, data: ''}}
      if (resumed && before.state === 'Waiting' && name === 'cancel') return {...result, snapshot: before}
      return result
    }
  })
  return {create: () => wrap(factory.create(), false), resume: point => wrap(factory.resume(point), true)}
}

// An independent statement of Move: every row is its number, the next state
// and what it writes: the input, "" or, at the end, the answer.
const rows = {Ready: {drop: [1, 'Waiting', 'input']}, Waiting: {confirm: [1, 'Applied', 'answer'], cancel: [2, 'Ready', '']}}
const flat = ({state, data: {pending}, answer}) => ({state, data: pending, outcome: answer === null ? 'none' : 'answer:' + answer})
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Expectations come from the model again for every candidate, never from the trace.
function* expected(commands) {
  let state = 'Ready', data = '', answer = null
  for (const c of commands) {
    if (c.do !== 'signal') { yield {state, data, outcome: answer === null ? 'none' : 'answer:' + answer}; continue }
    const row = rows[state]?.[c.name]
    const seen = {from: state, row: row?.[0] ?? null, status: row ? 'applied' : 'ignored'}
    if (row) {
      const [, next, writes] = row
      data = writes === 'input' ? c.input : writes === '' ? '' : data
      state = next
      answer = next === 'Applied' ? data : null
    }
    yield {...seen, state, data, outcome: answer === null ? 'none' : 'answer:' + answer}
  }
}
function* observed(commands, factory) {
  let run = factory.create()
  for (const c of commands) {
    if (c.do === 'restart') run = factory.resume(JSON.parse(JSON.stringify(run.checkpoint())))
    else if (c.do === 'signal') {
      const {from, row, status, snapshot} = run.transition(c.name, c.input)
      yield {from, row, status, ...flat(snapshot)}
      continue
    } else assert.equal(c.do, 'start')
    yield flat(run.snapshot())
  }
}
function discrepancy(commands, factory) {
  const want = [...expected(commands)], seen = [...observed(commands, factory)]
  const at = want.findIndex((step, i) => !same(step, seen[i]))
  if (at < 0) return null
  const key = Object.keys(want[at]).find(k => !same(want[at][k], seen[at][k]))
  const c = commands[at], where = c.do === 'signal' ? `signal ${c.name} in ${want[at].from}` : `restart in ${want[at].state}`
  return `${where}: ${key}`
}

const pieces = ['', ' ', '\n', '"', '\\', 'e\u0301', '🧑‍💻', 'Задача', 'null', '[]', 'a:b', '\t', 'a'.repeat(256)]
// Fourteen commands. The cancel after a restart reports the first lie, the
// drop after the next restart the second one.
function trace(seed, tree) {
  const block = createHash('sha512').update(seed + ':' + tree).digest()
  let cursor = 0
  const pick = list => list[block[cursor++] % list.length]
  const filler = (count, names) => Array.from({length: count}, () => {
    const what = pick(names)
    return what === 'restart' ? {do: 'restart'} : what === 'drop' ? {do: 'signal', name: 'drop', input: pick(pieces) + seed} : {do: 'signal', name: what}
  })
  return [{do: 'start'}, {do: 'signal', name: 'drop', input: pick(pieces) + seed}, {do: 'restart'}, {do: 'signal', name: 'cancel'},
    ...filler(3, ['restart', 'confirm', 'cancel']), {do: 'restart'}, {do: 'signal', name: 'drop', input: pick(pieces) + seed},
    ...filler(5, ['restart', 'drop', 'confirm', 'cancel'])]
}
const freeze = value => { Object.freeze(value); Object.values(value).forEach(v => v && typeof v === 'object' && freeze(v)); return value }
const text = commands => commands.map(c => JSON.stringify(c)).join('/')

const [oldArg, newArg, ...extra] = process.argv.slice(2)
const report = {ok: false, fault, trees: {}, traces: [], commands: 0, reduced: 0, probes: 0, otherFailures: 0, minimal: 0, controls: {}}
try {
  assert.ok(oldArg && newArg && !extra.length, 'Usage: node scripts/verify-shrink.mjs ABS_OLD_APP ABS_NEW_APP')
  const apps = {}
  for (const [side, dir] of [['old', oldArg], ['new', newArg]]) apps[side] = {...await installedSDK(dir), directory: dir}
  report.apps = Object.fromEntries(Object.entries(apps).map(([side, {version}]) => [side, {version}]))
  const fixtures = fileURLToPath(new URL('../fixtures/move/', import.meta.url)), retained = join(fixtures, '..', '..', 'test/native-session/fixtures')
  const trees = ['move.json', '036/move.json', '037/move.json', '038/move.json'].map(file => {
    const tree = JSON.parse(readFileSync(join(file === 'move.json' ? fixtures : retained, file)))
    return {id: tree.alula_version, machine: tree.machine, tree}
  })
  assert.ok(trees.every(t => t.machine === 'Move'))
  for (const t of trees) {
    t.factories = Object.fromEntries(Object.entries(apps).map(([side, app]) => [side, app.loadSession(t.tree)]))
    report.trees[t.id] = 0
  }

  // One reduction under a predicate that records every candidate and what it showed.
  async function shrink(commands, factory, accepts, promised = true) {
    const log = []
    const reduced = await reduceTrace(commands, c => {
      const found = discrepancy(c, factory), kept = accepts(found)
      log.push(text(c) + '=' + found + (kept ? ' kept' : ''))
      return promised ? Promise.resolve(kept) : kept
    })
    return {reduced, log}
  }
  // The audit does not trust the reducer: the same discrepancy, and lost without any command.
  function audit(commands, factory, target) {
    assert.equal(discrepancy(commands, factory), target, 'Discrepancy changed')
    for (let i = 0; i < commands.length; i++)
      assert.notEqual(discrepancy(commands.toSpliced(i, 1), factory), target, 'Command ' + i + ' is not needed')
  }

  for (const t of trees) for (const seed of [1, 2, 3]) {
    const commands = freeze(trace(seed, t.id))
    assert.deepEqual(Object.values(t.factories).map(f => discrepancy(commands, f)), [null, null], 'Installed packages disagree with the model')
    const subject = candidate(t.factories.new)
    assert.equal(discrepancy(commands.filter(c => c.do !== 'restart'), subject), null, 'The error needs a resumed session')
    const target = discrepancy(commands, subject), other = 'signal drop in Ready: data'
    assert.equal(target, 'signal cancel in Waiting: state')
    const strict = found => found === target
    const first = await shrink(commands, subject, strict)
    const {reduced, log} = first
    report.probes += log.length
    report.otherFailures += log.filter(l => l.endsWith('=' + other)).length
    audit(reduced, subject, target)
    // A second run with a plain boolean predicate and a run on the other package repeat the probes and the result.
    const again = await shrink(commands, subject, strict, false)
    const cross = await shrink(commands, candidate(t.factories.old), strict)
    assert.deepEqual([again.log, cross.log], [log, log], 'Reduction is not deterministic')
    assert.deepEqual([again.reduced, cross.reduced], [reduced, reduced])
    assert.deepEqual(reduced.map(c => c.do + (c.name ?? '')), ['signaldrop', 'restart', 'signalcancel'])
    report.commands += commands.length
    report.reduced += reduced.length
    report.minimal += reduced.length
    report.trees[t.id]++
    report.traces.push({tree: t.id, seed, before: commands.length, after: reduced.length, probes: log.length, identity: target,
      digest: createHash('sha256').update(log.join('\n')).digest('hex')})

    if (t === trees[0] && seed === 1) {
      const controls = report.controls
      // Accepting any failure lets the block pass drop the first lie and keep the second.
      const {reduced: loose} = await shrink(commands, subject, found => found !== null)
      controls.looseAfter = loose.length
      controls.looseIdentity = discrepancy(loose, subject)
      assert.equal(controls.looseIdentity, other)
      assert.throws(() => audit(loose, subject, target), /Discrepancy changed/)
      // A kept command that is not needed, a trace that never failed and a predicate without a boolean.
      const padded = reduced.toSpliced(0, 0, commands[0])
      assert.equal(discrepancy(padded, subject), target)
      assert.throws(() => audit(padded, subject, target), /not needed/)
      await assert.rejects(reduceTrace(commands.filter(c => c.do !== 'restart'), async () => false), /does not reproduce/)
      await assert.rejects(reduceTrace(commands, async () => 'yes'), /must return a boolean/)
      // A tail command goes, and a deleted command frees an earlier one.
      assert.deepEqual(await reduceTrace(['a', 'b', 'c'], c => c.includes('b')), ['b'])
      assert.deepEqual(await reduceTrace(['a', 'b', 'c', 'd'], c => c.includes('d') && (!c.includes('c') || c.includes('a') && c.includes('b'))), ['d'])
      controls.tailAndNonMonotonic = 2
    }
  }
  assert.equal(report.traces.length, trees.length * 3)
  assert.ok(report.otherFailures > 0, 'No probe offered a different failure')
  assert.deepEqual(await reduceTrace([1],()=>true),[])
  const nonMonotonic = list=>['abc','ab','b'].includes(list.join(''))
  assert.deepEqual(await reduceTrace(['a','b','c'],nonMonotonic),['b'])
  report.ok = true
} catch (error) {
  report.error = error.stack
  process.exitCode = 1
}
console.log(JSON.stringify(report))
