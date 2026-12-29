import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {after, test} from 'node:test'
import {session, resume, sessionProfile} from 'alula/session'

const here = fileURLToPath(new URL('./', import.meta.url))
const root = fileURLToPath(new URL('../../', import.meta.url))
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const localPath = /\/home\/|\/Users\/|[A-Z]:\\/

// Move is the source and the tree of the package; Note is written for this test. Each test
// file is one scenario: the steps with their expectations are shared by JS and the CLI.
const machines = {
  Move: {
    source: join(root, 'fixtures/move/move.alula.md'), tree: join(root, 'fixtures/move/move.json'),
    tests: join(here, 'fixtures/move'), signals: ['drop', 'confirm', 'cancel'], field: 'drop', datum: 'pending'
  },
  Note: {
    source: join(here, 'fixtures/note/note.alula.md'), tree: join(here, 'fixtures/note/note.alula.json'),
    tests: join(here, 'fixtures/note'), signals: ['edit', 'send', 'confirm', 'cancel'], field: 'edit', datum: 'note'
  }
}
for (const machine of Object.values(machines)) machine.compiled = read(machine.tree)
const scenarios = Object.fromEntries(Object.entries(machines).flatMap(([name, machine]) =>
  readdirSync(machine.tests).filter(file => file.endsWith('.alula.test.json'))
    .map(file => [name + '/' + file, read(join(machine.tests, file))])))

// Status and row of every step, one token per step, as transition() reports it: aN is the
// applied row N, i is an ignored known signal, - is not a signal. Written by hand from the
// state tables. The CLI shows neither the status nor the row: a step is visible there only
// through the state, the data and the answer after it.
const transitions = {
  'Move/lifecycle.alula.test.json': '- a1 - - a1 i i i',
  'Move/cancel.alula.test.json': '- a1 a2 i i a1 a1',
  'Move/other-state.alula.test.json': '- a1 i a1',
  'Move/empty.alula.test.json': '- a1 a1',
  'Move/unicode.alula.test.json': '- a1 a2 a1 a1',
  'Note/self-loop.alula.test.json': '- a1 i a1 a1 a2 i a2 i a2 a1 i i i i',
  'Note/empty-note.alula.test.json': '- a2 a1'
}

// Where each machine stands after its field signal, fed with "7" or "a".
const stands = {Move: 'Waiting', Note: 'Draft'}
const fed = {Move: '7', Note: 'a'}
// The JS API takes a name and, for a field signal, a string. Each call throws TypeError
// before any change. The CLI has no such calls: its own boundary is in `boundary` below.
const strict = machine => [
  ['bogus'], [], [null], [''], [machine.field], [machine.field, null], [machine.field, 7],
  [machine.field, {text: 'a'}], [machine.field, ['a']], [machine.field, undefined],
  [machine.signals.at(-2), ''], [machine.signals.at(-2), null], [machine.signals.at(-2), 'x']
]
// One boundary case after an initial field signal. `refused` is a test file the
// CLI rejects before any run. `accepted` is a step the CLI runs with the expectation given:
// an unknown name stays, a missing or null input becomes "", an object or an array becomes
// its JSON text, an input of a fieldless signal is dropped. Nothing here is promised to
// match the JS API, which throws on all of it.
const boundary = {
  Move: [
    {why: 'unknown name', event: {kind: 'signal', name: 'bogus'}, accepted: {state: 'Waiting', data: {pending: '7'}}},
    {why: 'field signal without input', event: {kind: 'signal', name: 'drop'}, accepted: {state: 'Waiting', data: {pending: '7'}}},
    {why: 'field signal with null input', event: {kind: 'signal', name: 'drop', input: null}, accepted: {state: 'Waiting', data: {pending: '7'}}},
    {why: 'field signal with an object input', event: {kind: 'signal', name: 'drop', input: {card: '9'}}, accepted: {state: 'Waiting', data: {pending: '7'}}},
    {why: 'fieldless signal with an empty input', event: {kind: 'signal', name: 'confirm', input: ''}, accepted: {state: 'Applied', outcome: 'answer:7'}},
    {why: 'fieldless signal with null input', event: {kind: 'signal', name: 'confirm', input: null}, accepted: {state: 'Applied', outcome: 'answer:7'}},
    {why: 'number input', event: {kind: 'signal', name: 'drop', input: 7}, refused: true},
    {why: 'extra key in the event', event: {kind: 'signal', name: 'drop', input: 'x', extra: 1}, refused: true},
    {why: 'signal without a name', event: {kind: 'signal'}, refused: true},
    {why: 'unknown event kind', event: {kind: 'bogus'}, refused: true}
  ],
  Note: [
    {why: 'unknown name', event: {kind: 'signal', name: 'bogus'}, accepted: {state: 'Draft', data: {note: 'a'}}},
    {why: 'field signal without input', event: {kind: 'signal', name: 'edit'}, accepted: {state: 'Draft', data: {note: ''}}},
    {why: 'field signal with null input', event: {kind: 'signal', name: 'edit', input: null}, accepted: {state: 'Draft', data: {note: ''}}},
    {why: 'field signal with an object input', event: {kind: 'signal', name: 'edit', input: {text: 'b'}}, accepted: {state: 'Draft', data: {note: '{"text":"b"}'}}},
    {why: 'field signal with an array input', event: {kind: 'signal', name: 'edit', input: ['a']}, accepted: {state: 'Draft', data: {note: '["a"]'}}},
    {why: 'fieldless signal with an empty input', event: {kind: 'signal', name: 'send', input: ''}, accepted: {state: 'Review', data: {note: 'a'}}},
    {why: 'fieldless signal with null input', event: {kind: 'signal', name: 'send', input: null}, accepted: {state: 'Review', data: {note: 'a'}}},
    {why: 'number input', event: {kind: 'signal', name: 'edit', input: 7}, refused: true},
    {why: 'extra key in the event', event: {kind: 'signal', name: 'edit', input: 'x', extra: 1}, refused: true},
    {why: 'signal without a name', event: {kind: 'signal'}, refused: true},
    {why: 'unknown event kind', event: {kind: 'bogus'}, refused: true}
  ]
}

const isSignal = step => step.event?.kind === 'signal'
// A valid signal is a name and, for a field signal, a string.
const args = event => event.input === undefined ? [event.name] : [event.name, event.input]
const fresh = machine => ({state: machine.compiled.initial, data: {[machine.datum]: ''}, answer: null})
// The snapshot of an expectation; the data and the answer it does not name are those of the
// step before. The answer of an appeal is null.
const snapshot = (expect, before) => ({state: expect.state,
  data: expect.data ?? before.data, answer: expect.outcome === undefined ? before.answer : expect.outcome.slice('answer:'.length)})
// Fill omitted values from the hand-written steps, independently of either engine.
function expectedSteps(name) {
  let prior = fresh(machines[name.split('/')[0]])
  return scenarios[name].steps.map(step => {
    prior = snapshot(step.expect, prior)
    return prior
  })
}

function nativeExpectation({state, data, answer}) {
  return {state, data, outcome: answer === null ? 'none' : 'answer:' + answer}
}

function lateSignals(machine) {
  return machine.signals.flatMap(name => name === machine.field
    ? ['', 'late'].map(input => ({kind: 'signal', name, input}))
    : [{kind: 'signal', name}])
}
const clone = value => JSON.parse(JSON.stringify(value))

// Replays one scenario through transition() and checks the status and the snapshot of every
// step. Returns the snapshot after every step. Throws AssertionError on the first difference.
function replay(name, change, trees) {
  const machineName = name.split('/')[0]
  const machine = machines[machineName]
  const scenario = change ? change(scenarios[name]) : scenarios[name]
  const tokens = (transitions[name] ?? '').split(' ')
  assert.equal(tokens.length, scenario.steps.length, 'every step has a status token: ' + name)
  const run = session(trees?.[machineName] ?? machine.compiled)
  assert.deepEqual(run.snapshot(), fresh(machine), name + ' start')
  let before = fresh(machine)
  return scenario.steps.map((step, i) => {
    const label = `${name} step ${i + 1}`
    if (isSignal(step)) {
      const prior = run.snapshot().state
      const result = run.transition(...args(step.event))
      // Ignoring a known signal selects no row.
      assert.deepEqual([result.status, result.row], tokens[i] === 'i' ? ['ignored', null] : ['applied', +tokens[i].slice(1)], label + ' status and row')
      assert.equal(result.from, prior, label + ' from')
      assert.deepEqual(result.snapshot, run.snapshot(), label + ' returned snapshot')
    } else {
      // Start, time and pump steps have no counterpart in the profile: nothing is sent.
      assert.equal(tokens[i], '-', label + ' is not a signal')
    }
    before = snapshot(step.expect, before)
    assert.deepEqual(run.snapshot(), before, label)
    return before
  })
}

function checkJavaScript() {
  // JS side: the scenarios and the lifecycle of the profile, without the CLI.
  test('scenarios: status and snapshot after every step', () => {
    assert.deepEqual(Object.keys(scenarios).sort(), Object.keys(transitions).sort(), 'scenario inventory')
    const steps = Object.values(scenarios).flatMap(s => s.steps)
    assert.equal(steps.length, 45)
    assert.equal(steps.filter(isSignal).length, 36)
    for (const name of Object.keys(scenarios)) {
      replay(name)
      for (const trees of [trees036, trees037, trees038]) replay(name, undefined, trees)
    }
  })

  test('signals outside the API throw TypeError before any change', () => {
    for (const [name, machine] of Object.entries(machines)) {
      const run = session(machine.compiled)
      run.feed(machine.field, fed[name])
      const before = run.snapshot()
      assert.equal(before.state, stands[name])
      for (const bad of strict(machine)) {
        for (const other of [run, resume(machine.compiled, clone(run.checkpoint())), session(machine.compiled)]) {
          const start = other.snapshot()
          assert.throws(() => other.feed(...bad), TypeError, `${name} feed(${bad})`)
          assert.throws(() => other.transition(...bad), TypeError, `${name} transition(${bad})`)
          assert.deepEqual(other.snapshot(), start)
        }
      }
    }
  })

  test('checkpoint is portable JSON and the next step after resume matches', () => {
    assert.equal(sessionProfile, 'alula/session/1')
    for (const [name, scenario] of Object.entries(scenarios)) {
      const machine = machines[name.split('/')[0]]
      const run = session(machine.compiled)
      for (const [i, step] of scenario.steps.entries()) {
        // A restart before the next input: at the start and after every step.
        const prior = run.snapshot()
        const point = clone(run.checkpoint())
        assert.deepEqual(Object.keys(point), ['profile', 'tree', 'state', 'data'])
        assert.equal(point.profile, sessionProfile)
        assert.doesNotMatch(point.tree + JSON.stringify(point.data), localPath)
        const back = resume(machine.compiled, clone(point))
        assert.deepEqual(back.snapshot(), prior, `${name} step ${i + 1} restored`)
        assert.deepEqual(back.checkpoint(), point, 'the restored session gives the same checkpoint')
        if (isSignal(step)) {
          const result = back.transition(...args(step.event))
          assert.deepEqual(result.snapshot, snapshot(step.expect, prior), `${name} step ${i + 1} after the restart`)
          assert.deepEqual(run.transition(...args(step.event)), result, 'the first session takes the same step')
        }
        // The restarted session changes neither the first one nor a third from the same point.
        assert.deepEqual(resume(machine.compiled, point).snapshot(), prior)
      }
      const end = run.snapshot()
      const point = clone(run.checkpoint())
      const back = resume(machine.compiled, clone(point))
      assert.deepEqual(back.snapshot(), end)
      // A restart at the end: nothing is resumed, every signal is ignored, the answer stays.
      for (const event of lateSignals(machine)) {
        const result = back.transition(...args(event))
        assert.deepEqual(result, {status: 'ignored', row: null, from: end.state, snapshot: end}, name + ' ' + event.name + ' after the end')
      }
      assert.deepEqual(back.checkpoint(), point)
      assert.deepEqual(resume(machine.compiled, back.checkpoint()).snapshot(), end, 'a restart of a restart')
      assert.deepEqual(session(machine.compiled).snapshot(), fresh(machine))
    }
  })

  test('resume rejects a checkpoint of another machine or a changed tree', () => {
    const {Move, Note} = machines
    const run = session(Move.compiled)
    run.feed('drop', '7')
    const point = clone(run.checkpoint())
    assert.throws(() => resume(Note.compiled, point), TypeError)
    for (const change of [tree => { tree.machine = 'Move!' }, tree => { tree.states[0].rows[0].actions[0].value = {op: 'lit', value: 'other'} }]) {
      const other = structuredClone(Move.compiled)
      change(other)
      assert.doesNotThrow(() => session(other), 'the changed tree must itself be supported')
      assert.throws(() => resume(other, point), TypeError, change.toString())
    }
    assert.equal(resume(structuredClone(Move.compiled), clone(point)).snapshot().data.pending, '7')
  })
}

function compareNative(variable, version, trees) {
  const reference = 'alula ' + version
  const executable = process.env[variable]
  assert.ok(executable !== '', variable + ' must name an executable')
  const cli = executable && /[\\/]/.test(executable) ? resolve(executable) : executable
  let temporary
  function workspace() {
    return temporary ??= mkdtempSync(join(tmpdir(), 'native session '))
  }
  after(() => { if (temporary) rmSync(temporary, {recursive: true, force: true}) })

  // One CLI call with an argument list; a path with a space stays one argument.
  function alula(...argv) {
    const result = spawnSync(cli, argv, {encoding: 'utf8', cwd: workspace(), timeout: 30000})
    if (result.error) throw result.error
    result.stdout = result.stdout.replaceAll('\r\n', '\n')
    result.stderr = result.stderr.replaceAll('\r\n', '\n')
    return result
  }
  function write(name, value) {
    const file = join(workspace(), name)
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
    return file
  }
  // A scenario of one machine, run on the copy of the machine in the temporary folder.
  function runScenario(name, scenario) {
    return alula('run', join(workspace(), 'fixtures', name, name + '.alula.json'),
      write(name + '.alula.test.json', scenario))
  }
  // The CLI folder with both machines and their scenarios: the files of the checkout are copied
  // under the names the CLI looks for, the checkout itself is not touched.
  function copyFixtures() {
    for (const [name, machine] of Object.entries(machines)) {
      const folder = join(workspace(), 'fixtures', name)
      mkdirSync(folder, {recursive: true})
      cpSync(machine.source, join(folder, name + '.alula.md'))
      write(join('fixtures', name, name + '.alula.json'), trees[name])
      for (const file of readdirSync(machine.tests).filter(file => file.endsWith('.alula.test.json'))) {
        cpSync(join(machine.tests, file), join(folder, file))
      }
    }
    return join(workspace(), 'fixtures')
  }
  const native = (name, body) => test(reference + ' ' + name, {skip: cli ? false : variable + ' is not set'}, body)

  // Both sides: one list of scenarios, JS through transition(), the CLI through the test files.
  native('the committed trees are what the CLI compiles from the sources, without local paths', () => {
    const version = alula('version')
    assert.equal(version.status, 0, version.stderr)
    assert.ok(version.stdout.startsWith(reference + ' ('), version.stdout)
    for (const [name, machine] of Object.entries(machines)) {
      assert.doesNotMatch([readFileSync(machine.source, 'utf8'), readFileSync(machine.tree, 'utf8')].join(''), localPath)
      const compiled = alula('compile', machine.source)
      assert.equal(compiled.status, 0, compiled.stderr)
      assert.deepEqual(JSON.parse(compiled.stdout), trees[name], name + ' compiles into the expected tree')
    }
  })

  native('scenarios: one alula test on a copy under a path with a space', () => {
    const result = alula('test', copyFixtures(), '-v')
    const count = Object.keys(scenarios).length
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, new RegExp(`^${count} of ${count} tests passed$`, 'm'))
    const passed = result.stdout.split('\n').filter(line => line.startsWith('ok '))
    assert.equal(passed.length, count)
    for (const [name, file] of Object.keys(scenarios).map(key => key.split('/'))) {
      assert.ok(passed.some(line => line.replaceAll('\\', '/').endsWith(name + '/' + file)), file + ' is in the report')
    }
  })

  // The CLI restarts a running instance with {"do":"restart"}: the state and the data stay, the
  // next signal goes on from them. The snapshots come from the expectations of the scenario
  // files. A native restart and a JSON checkpoint of JS are not carried from one to the other.
  function withRestart(scenario, snapshots, after, tail = []) {
    const expect = nativeExpectation(snapshots[after])
    const steps = scenario.steps.map((step, index) => ({...step, expect: nativeExpectation(snapshots[index])}))
    return {...scenario, name: 'restart', steps: steps.slice(0, after + 1)
      .concat([{do: 'restart', expect}], steps.slice(after + 1), tail)}
  }
  native('native restart after every step: the same next step to the end', () => {
    copyFixtures()
    for (const name of Object.keys(scenarios)) {
      const snapshots = expectedSteps(name)
      for (const after of snapshots.keys()) {
        const result = runScenario(name.split('/')[0], withRestart(scenarios[name], snapshots, after))
        assert.equal(result.status, 0, `${name} restart after step ${after + 1}: ` + result.stdout + result.stderr)
        assert.equal(result.stdout.trim(), 'ok')
      }
    }
  })

  native('native restart before the first step and twice in a row', () => {
    copyFixtures()
    for (const [name, scenario] of Object.entries(scenarios)) {
      const machine = name.split('/')[0]
      const initial = nativeExpectation(fresh(machines[machine]))
      const result = runScenario(machine, {...scenario, name: 'restart-first', steps: [{do: 'restart', expect: initial}].concat(scenario.steps)})
      assert.equal(result.status, 0, name + ': ' + result.stdout + result.stderr)
      const twice = withRestart(scenario, expectedSteps(name), 0)
      twice.steps.splice(2, 0, {...twice.steps[1]})
      const again = runScenario(machine, twice)
      assert.equal(again.status, 0, name + ' twice: ' + again.stdout + again.stderr)
    }
  })

  native('nothing is resumed after the end: a restart and every signal leave the final answer', () => {
    copyFixtures()
    for (const [name, scenario] of Object.entries(scenarios)) {
      const [machine] = name.split('/')
      const expected = expectedSteps(name)
      const expect = nativeExpectation(expected.at(-1))
      const probes = lateSignals(machines[machine]).map(event => ({do: 'feed', event, expect}))
      const result = runScenario(machine, withRestart(scenario, expected, expected.length - 1, probes))
      assert.equal(result.status, 0, name + ': ' + result.stdout + result.stderr)
    }
  })

  native('in an appeal the CLI answer is none, as JS has null', () => {
    copyFixtures()
    for (const name of Object.keys(scenarios)) {
      const [machine] = name.split('/')
      const tree = trees[machine]
      const run = session(tree)
      const snapshots = expectedSteps(name)
      // A restart keeps the appeal: with an expected answer its only difference is "got none".
      for (const after of snapshots.keys()) {
        const step = scenarios[name].steps[after]
        if (isSignal(step)) run.feed(...args(step.event))
        const restored = resume(tree, clone(run.checkpoint())).snapshot()
        assert.deepEqual(restored, snapshots[after], name + ' after step ' + (after + 1))
        if (snapshots[after].answer !== null) continue
        const scenario = withRestart(scenarios[name], snapshots, after)
        scenario.steps[after + 1].expect = {outcome: 'answer:x'}
        const result = runScenario(machine, scenario)
        assert.equal(result.status, 1, name + ': ' + result.stdout + result.stderr)
        assert.equal(result.stdout, `test "restart": 1 difference(s)\n  - step ${after + 2} (restart): outcome: expected answer:x, got none\n`)
        assert.equal(restored.answer, null)
      }
    }
  })

  native('the boundary of the CLI test codec: refused files, adapted inputs, unknown names', () => {
    const folder = copyFixtures()
    assert.equal(Object.values(boundary).flat().length, 21)
    for (const [name, machine] of Object.entries(machines)) {
      const before = {do: 'feed', event: {kind: 'signal', name: machine.field, input: fed[name]}, expect: {state: stands[name]}}
      for (const {why, event, accepted, refused} of boundary[name]) {
        const report = `${name}: ${why}: `
        if (refused) {
          // The file is wrong for the schema of a test: no step is run, nothing is compared.
          const result = alula('run', join(folder, name, name + '.alula.json'),
            write(name + '.alula.test.json', {kind: 'test', machine: name, name: 'invalid', start_at: 1000, steps: [before, {do: 'feed', event, expect: {}}]}))
          assert.equal(result.status, 1, report + result.stdout + result.stderr)
          assert.match(result.stderr, /test: \$\.steps\[1\]\.event/, report)
          assert.equal(result.stdout.trim(), '', report)
          continue
        }
        // The JS API refuses the same input before any change; what the CLI does is recorded here.
        const run = session(trees[name])
        run.feed(machine.field, fed[name])
        const beforeJS = run.snapshot()
        assert.throws(() => run.feed(event.name, event.input), TypeError, report)
        assert.throws(() => run.transition(event.name, event.input), TypeError, report)
        assert.deepEqual(run.snapshot(), beforeJS, report)
        const result = runScenario(name, {kind: 'test', machine: name, name: 'adapted', start_at: 1000, steps: [before, {do: 'feed', event, expect: accepted}]})
        assert.equal(result.status, 0, report + result.stdout + result.stderr)
      }
    }
  })

  native('a wrong expectation is red on both sides for that step alone', () => {
    copyFixtures()
    const mutations = [
      {name: 'Move/cancel.alula.test.json', step: 2, expect: {state: 'Waiting'}, report: 'step 3 (feed): state: expected Waiting, got Ready'},
      {name: 'Move/lifecycle.alula.test.json', step: 4, expect: {outcome: 'answer:8'}, report: 'step 5 (feed): outcome: expected answer:8, got answer:7'},
      {name: 'Note/self-loop.alula.test.json', step: 2, expect: {data: {note: ''}}, report: 'step 3 (feed): data note: expected "", got "a b"'}
    ]
    for (const {name, step, expect, report} of mutations) {
      const change = scenario => {
        const mutant = structuredClone(scenario)
        Object.assign(mutant.steps[step].expect, expect)
        return mutant
      }
      // JS: the difference of that step, not a load error. CLI: one difference, that step.
      assert.throws(() => replay(name, change, trees), {name: 'AssertionError', message: new RegExp('^' + name.replaceAll('.', '\\.') + ' step ' + (step + 1) + '\\n')})
      const result = runScenario(name.split('/')[0], change(scenarios[name]))
      assert.equal(result.status, 1, name + ': ' + result.stdout + result.stderr)
      assert.equal(result.stderr, '')
      assert.equal(result.stdout, `test "${scenarios[name].name}": 1 difference(s)\n  - ${report}\n`)
    }
  })
}

const trees034 = Object.fromEntries(Object.entries(machines).map(([name, machine]) => [name, machine.compiled]))
const trees036 = Object.fromEntries(Object.keys(machines).map(name =>
  [name, read(join(here, 'fixtures/036', name.toLowerCase() + '.json'))]))
const trees037 = Object.fromEntries(Object.keys(machines).map(name =>
  [name, read(join(here, 'fixtures/037', name.toLowerCase() + '.json'))]))

const trees038 = Object.fromEntries(Object.keys(machines).map(name =>
  [name, read(join(here, 'fixtures/038', name.toLowerCase() + '.json'))]))

if (import.meta.main) {
  checkJavaScript()
  compareNative('ALULA_CLI', '0.34.1', trees034)
}

export function compareNative036() {
  compareNative('ALULA_CLI_036', '0.36.0', trees036)
}

export function compareNative037() {
  compareNative('ALULA_CLI_037', '0.37.0', trees037)
}

export function compareNative038() {
  compareNative('ALULA_CLI_038', '0.38.0', trees038)
}
