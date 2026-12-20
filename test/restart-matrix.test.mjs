import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {resume, session} from 'alula/session'

const tree = JSON.parse(readFileSync(new URL('../fixtures/move/move.json', import.meta.url)))
const cli = process.env.ALULA_CLI

// Enumerate every five-signal history, including ignored signals before and after the end.
// A distinct drop value at each step exposes accidental reuse of a cancelled input.
function* histories(prefix = []) {
  if (prefix.length === 5) {
    yield prefix
    return
  }
  for (const name of ['drop', 'confirm', 'cancel']) {
    const event = name === 'drop' ? {name, input: String(prefix.length + 1)} : {name}
    yield* histories([...prefix, event])
  }
}

const inputs = ['', '  ', '\\', '👋🏾', 'Задача–1', '[]', '{"card":"x"}', 'a\nb',
  'a\tb', 'null', '"', 'false', '42', 'e\u0301', 'a:b', '🧑‍💻']
const cases = [...histories(), ...inputs.map(input => [
  {name: 'drop', input}, {name: 'confirm'}, {name: 'cancel'},
  {name: 'drop', input: 'late'}, {name: 'confirm'},
])]

// A separate specification of the Move fixture. Neither implementation supplies
// the other one's expected values. An empty final answer differs from no answer.
const ready = {state: 'Ready', data: {pending: ''}, answer: null}
function next(before, {name, input}) {
  if (before.state === 'Ready' && name === 'drop')
    return {state: 'Waiting', data: {pending: input}, answer: null}
  if (before.state === 'Waiting' && name === 'cancel') return ready
  if (before.state === 'Waiting' && name === 'confirm')
    return {state: 'Applied', data: before.data, answer: before.data.pending}
  return before
}

test('Move preserves the next step through 1,295 JSON checkpoint round trips', () => {
  assert.equal(cases.length, 259)
  assert.equal(new Set(cases.map(events => JSON.stringify(events))).size, 259)
  for (const events of cases) {
    const direct = session(tree)
    let restored = direct
    let expected = ready
    for (const [i, event] of events.entries()) {
      const context = JSON.stringify(events) + ' step ' + (i + 1)
      restored = resume(tree, JSON.parse(JSON.stringify(restored.checkpoint())))
      assert.deepEqual(restored.snapshot(), expected, context)
      const after = next(expected, event)
      const result = restored.transition(event.name, event.input)
      assert.equal(result.status, after === expected ? 'ignored' : 'applied', context)
      assert.equal(result.from, expected.state, context)
      assert.deepEqual(result.snapshot, after, context)
      assert.deepEqual(direct.feed(event.name, event.input), after, context)
      expected = after
    }
  }
})

function expect({state, data, answer}) {
  return {state, data, outcome: answer === null ? 'none' : 'answer:' + answer}
}

test('Alula 0.34.1 restarts Move before every signal in the same 259 histories',
  {skip: cli ? false : 'set ALULA_CLI to run the native restart matrix'}, t => {
    const dir = mkdtempSync(join(tmpdir(), 'alula-restart-'))
    t.after(() => rmSync(dir, {recursive: true, force: true}))
    writeFileSync(join(dir, 'move.alula.json'), JSON.stringify(tree))
    for (const [index, history] of cases.entries()) {
      const name = 'move-' + index
      let expected = ready
      const steps = [{do: 'feed', event: {kind: 'start'}, expect: expect(expected)}]
      for (const event of history) {
        steps.push({do: 'restart', expect: expect(expected)})
        expected = next(expected, event)
        steps.push({do: 'feed', event: {kind: 'signal', ...event}, expect: expect(expected)})
      }
      writeFileSync(join(dir, name + '.alula.test.json'),
        JSON.stringify({kind: 'test', machine: 'Move', name, start_at: 1000, steps}))
    }
    const run = (...args) => {
      const result = spawnSync(cli, args, {encoding: 'utf8', timeout: 90000})
      if (result.error) throw result.error
      const output = result.stdout + '\n' + result.stderr
      assert.equal(result.status, 0, output)
      return output
    }
    assert.match(run('--version'), /^alula 0\.34\.1\b/)
    assert.match(run('test', dir), /^259 of 259 tests passed\s*$/m)
  })
