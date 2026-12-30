// Every supported tree version against every loader. A tree is accepted under
// its own version only, a contract names one version and a checkpoint stays
// with the version of its tree. Nothing is relabelled to pass a check.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {load, loadDecision, start} from 'alula'
import {loadSession, sessionProfile} from 'alula/session'
import {assertContract} from 'alula/contract'
import {admissionInterface} from '../scripts/admission-interface.mjs'

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
const kanban = {
  '0.34': ['../fixtures/kanban/task.json'],
  '0.36': ['kanban036/task.alula.json', 'kanban036/mirror.json', 'kanban036/mixed.alula.json'],
  '0.37': ['kanban037/task.alula.json', 'kanban037/mirror.json', 'kanban037/mixed.alula.json'],
  '0.38': ['kanban038/task.alula.json', 'kanban038/mirror.json', 'kanban038/mixed.alula.json']
}
const admission = {
  '0.35': 'admission/fixtures/choose.json',
  '0.36': 'admission/fixtures-036/choose.json',
  '0.37': 'admission/fixtures-037/choose.json',
  '0.38': 'admission/fixtures-038/choose.json'
}
const sessions = {
  Move: {'0.34': '../fixtures/move/move.json', '0.36': 'native-session/fixtures/036/move.json',
    '0.37': 'native-session/fixtures/037/move.json',
    '0.38': 'native-session/fixtures/038/move.json'},
  Note: {'0.34': 'native-session/fixtures/note/note.alula.json', '0.36': 'native-session/fixtures/036/note.json',
    '0.37': 'native-session/fixtures/037/note.json',
    '0.38': 'native-session/fixtures/038/note.json'}
}
const pairs = Object.keys(read('data/nova-reference.json').pairs)
const sessionContract = (version, machine, extra) => ({
  profile: sessionProfile, machine, revision: 1, alula_version: version, ...extra
})

test('each Kanban tree loads in both decision APIs and reports its own version', () => {
  assert.deepEqual(pairs.length, 12)
  const reference = {}
  for (const [version, files] of Object.entries(kanban)) for (const file of files) {
    const tree = read(file)
    assert.equal(tree.alula_version, version)
    const typed = load(tree), named = loadDecision(tree)
    assert.equal(named.describe().alula_version, version)
    for (const pair of pairs) {
      const [phase, input_event] = pair.split(' ')
      const input = start(phase, input_event)
      const a = typed(input), b = named({phase, input_event})
      assert.equal(a.$variant, b.$variant)
      assert.equal(a.name, b.name, file + ' ' + pair)
      assert.deepEqual(reference[pair] ??= a, a, file + ' ' + pair)
    }
  }
  assert.ok(Object.values(reference).every(answer => answer.$variant === 'Decision'))
})

test('the 0.37 Kanban and session trees differ from 0.36 by the version alone', () => {
  for (const name of ['task.alula.json', 'mirror.json', 'mixed.alula.json'])
    assert.deepEqual(read('kanban037/' + name), {...read('kanban036/' + name), alula_version: '0.37'}, name)
  for (const name of ['move.json', 'note.json'])
    assert.deepEqual(read('native-session/fixtures/037/' + name),
      {...read('native-session/fixtures/036/' + name), alula_version: '0.37'}, name)
})

test('a contract names one version and refuses every other supported one', () => {
  const versions = Object.keys(kanban)
  for (const [version, files] of Object.entries(kanban)) for (const file of files) {
    const decide = loadDecision(read(file))
    const expected = decide.describe()
    assert.equal(assertContract(decide, expected), decide)
    for (const other of versions.filter(v => v !== version).concat('0.35', '0.39', null))
      assert.throws(() => assertContract(decide, {...expected, alula_version: other}), TypeError, file + ' ' + other)
  }
  for (const [version, file] of Object.entries(admission)) {
    const decide = loadDecision(read(file))
    assert.equal(assertContract(decide, admissionInterface(version)), decide)
    for (const other of Object.keys(admission).filter(v => v !== version).concat('0.34', '0.39'))
      assert.throws(() => assertContract(decide, admissionInterface(other)), TypeError, file + ' ' + other)
    assert.deepEqual(decide.explain({backlog: 'Waiting', capacity: 'Full'}),
      loadDecision(read('admission/fixtures-037/choose.json')).explain({backlog: 'Waiting', capacity: 'Full'}))
  }
})

test('each session tree opens, answers and holds its contract under its own version', () => {
  const extra = {
    Move: {initial: 'Ready', data: [{name: 'pending', type: 'str'}],
      states: [{name: 'Ready', kind: 'appeal'}, {name: 'Waiting', kind: 'appeal'}, {name: 'Applied', kind: 'end'}],
      parties: [{name: 'ui', id: 'ui', kind: 'free_input', signals: [{name: 'drop', fields: [{name: 'card', type: 'str'}]}]},
        {name: 'reviewer', id: 'reviewer', kind: 'human', signals: [{name: 'confirm', fields: []}, {name: 'cancel', fields: []}]}],
      ends: {result: 'str'}},
    Note: {initial: 'Draft', data: [{name: 'note', type: 'str'}],
      states: [{name: 'Draft', kind: 'appeal'}, {name: 'Review', kind: 'appeal'}, {name: 'Done', kind: 'end'}],
      parties: [{name: 'ui', id: 'ui', kind: 'free_input', signals: [
        {name: 'edit', fields: [{name: 'text', type: 'str'}]}, {name: 'send', fields: []}]},
        {name: 'reviewer', id: 'reviewer', kind: 'human', signals: [{name: 'confirm', fields: []}, {name: 'cancel', fields: []}]}],
      ends: {result: 'str'}}
  }
  for (const [machine, byVersion] of Object.entries(sessions))
    for (const [version, file] of Object.entries(byVersion)) {
      const tree = read(file)
      assert.equal(tree.alula_version, version, file)
      const factory = loadSession(tree)
      assert.equal(factory.describe().alula_version, version)
      assert.equal(assertContract(factory, sessionContract(version, machine, extra[machine])), factory)
      for (const other of ['0.34', '0.35', '0.36', '0.37', '0.38', '0.39'].filter(v => v !== version))
        assert.throws(() => assertContract(factory, sessionContract(other, machine, extra[machine])), TypeError,
          machine + ' ' + version + ' against ' + other)
      const run = factory.create()
      if (machine === 'Move') {
        run.feed('drop', 'карточка 🪁')
        assert.equal(run.snapshot().state, 'Waiting')
        assert.equal(run.feed('confirm').answer, 'карточка 🪁')
        assert.equal(run.snapshot().state, 'Applied')
      } else {
        assert.equal(run.transition('edit', 'a b').snapshot.data.note, 'a b')
        assert.equal(run.feed('send').answer, null)
        assert.equal(run.feed('confirm').answer, 'a b')
      }
    }
})

test('a checkpoint resumes only against a tree of its own version', () => {
  for (const machine of Object.keys(sessions)) {
    const points = {}
    for (const [version, file] of Object.entries(sessions[machine])) {
      const run = loadSession(read(file)).create()
      run.feed(...(machine === 'Move' ? ['drop', '7'] : ['edit', '7']))
      points[version] = JSON.parse(JSON.stringify(run.checkpoint()))
      const snapshot = run.snapshot()
      for (const [other, otherFile] of Object.entries(sessions[machine]))
        if (other === version) assert.deepEqual(loadSession(read(otherFile)).resume(points[version]).snapshot(), snapshot)
        else assert.throws(() => loadSession(read(otherFile)).resume(points[version]), TypeError,
          machine + ' checkpoint ' + version + ' on tree ' + other)
    }
    assert.equal(new Set(Object.values(points).map(point => point.tree)).size, Object.keys(points).length)
  }
})

test('versions outside the supported sets stay refused by every loader', () => {
  for (const [file, open] of [
    ['kanban037/task.alula.json', load], ['kanban037/task.alula.json', loadDecision],
    ['native-session/fixtures/037/move.json', loadSession], ['native-session/fixtures/037/note.json', loadSession]
  ]) for (const version of ['0.33', '0.35', '0.39', '0.38.0', '0.38 ', 0.38, ['0.38'], undefined, '1', '0.37.0', '', null, 0.37, false])
    assert.throws(() => open({...structuredClone(read(file)), alula_version: version}), TypeError, file + ' ' + version)
  for (const version of ['0.33', '0.34', '0.36', '0.37', '0.38', null])
    assert.throws(() => loadSession({...structuredClone(read('admission/fixtures-037/choose.json')), alula_version: version}), TypeError)
})

test('rollback keeps old and new Move records separate and never reapplies a completed signal', () => {
  const old = loadSession(read(sessions.Move['0.37']))
  const current = loadSession(read(sessions.Move['0.38']))
  const save = run => JSON.parse(JSON.stringify(run.checkpoint()))
  const begin = (factory, card) => {
    const run = factory.create()
    assert.equal(run.transition('drop', card).status, 'applied')
    return save(run)
  }
  const beforeUpgrade = begin(old, 'before')
  const afterUpgrade = begin(current, 'after')
  assert.throws(() => current.resume(beforeUpgrade), TypeError)
  assert.throws(() => old.resume(afterUpgrade), TypeError)

  for (const [factory, point, card] of [[old, beforeUpgrade, 'before'], [current, afterUpgrade, 'after']]) {
    const run = factory.resume(point)
    const result = run.transition('confirm')
    assert.equal(result.status, 'applied')
    assert.equal(result.snapshot.answer, card)
    const restarted = factory.resume(save(run))
    const retry = restarted.transition('confirm')
    assert.equal(retry.status, 'ignored')
    assert.deepEqual(retry.snapshot, result.snapshot)
  }
})

test('the shipped compatibility table matches the tested profile corpora', () => {
  const root = new URL('../', import.meta.resolve('alula'))
  const readme = readFileSync(new URL('README.md', root), 'utf8')
  const supported = label => {
    const rows = readme.split(/\r?\n/).filter(line => line.startsWith('| ' + label + ' '))
    assert.equal(rows.length, 1, label)
    return rows[0].split('|')[2].trim().split(/,\s*/).sort()
  }
  assert.deepEqual(supported('Typed Kanban'), Object.keys(kanban).sort())
  assert.deepEqual(supported('Named decisions'),
    [...new Set([...Object.keys(kanban), ...Object.keys(admission)])].sort())
  assert.deepEqual(supported('Local signals'), Object.keys(sessions.Move).sort())
  assert.deepEqual(supported('Stateful local tables'), ['0.38'])
  assert.match(readme, /\]\(CONVENTION\.md\)/)
  assert.ok(readFileSync(new URL('CONVENTION.md', root), 'utf8').trim())
})
