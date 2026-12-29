import assert from 'node:assert/strict'
import {test} from 'node:test'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {load, loadDecision, start} from 'alula'
import {assertContract} from 'alula/contract'

export function checkKanban(url, version, variable) {
  const path = name => fileURLToPath(new URL(name, url))
  const read = name => JSON.parse(readFileSync(path(name), 'utf8'))
  const mixed = read('mixed.alula.json')
  const direct = read('task.alula.json')
  const mirrored = read('mirror.json')
  const {pairs} = read('../data/nova-reference.json')
  const ends = {Todo:'Queue', InProgress:'Work', Done:'Finish', Deny:'Reject'}
  const cli = process.env[variable]

  test(`${version} reads enum inputs directly or from declared mirrors in both decision APIs`, () => {
    assert.deepEqual(direct.data, [])
    assert.equal(Object.keys(pairs).length, 12)
    for (const tree of [direct, mirrored, mixed]) {
      const typed = load(tree)
      const named = loadDecision(tree)
      assert.equal(named.describe().alula_version, version)
      assert.equal(assertContract(named, named.describe()), named)
      for (const other of ['0.34','0.35','0.36','0.37','0.38','0.39'].filter(v => v !== version)) {
        assert.throws(() => assertContract(named, {...named.describe(), alula_version:other}), TypeError)
      }
      for (const [pair, name] of Object.entries(pairs)) {
        const [phase, input_event] = pair.split(' ')
        const expected = {$variant:'Decision', name}
        assert.deepEqual(typed(start(phase, input_event)), expected)
        assert.deepEqual(named({phase, input_event}), expected)
        assert.equal(named.explain({phase, input_event}).end, ends[name])
      }
    }
  })

  test(`direct access is confined to ${version} input fields and cannot spoof state reads`, () => {
    const stale = structuredClone(mixed)
    stale.states[0].reads = []
    assert.throws(() => loadDecision(stale), TypeError)
    for (const mutate of [
      t => t.input.fields.push({name:'unused',type:'Phase'}),
      (t, left) => { left.of.name = 'other' },
      (t, left) => { left.of.op = 'field' },
      (t, left) => { left.of.extra = true },
      (t, left) => { left.name = 'absent' },
      (t, left) => { left.name = 'input_event' },
      (t, left) => { left.extra = 1 },
      (t, left) => { delete left.of; left.op = 'name' },
      t => { t.states[0].reads = ['phase'] },
      t => { t.data = [{...mirrored.data[0],name:'absent'}] },
      t => { t.data = mirrored.data; t.alula_version = '0.34' },
      t => { t.data = mirrored.data; t.alula_version = '0.35' },
      t => { t.alula_version = '0.39' },
      t => { t.data = mirrored.data; t.alula_version = '0.39' }
    ]) {
      const t = structuredClone(direct)
      mutate(t, t.states[0].rows[0].cond.left.left)
      for (const open of [load, loadDecision]) assert.throws(() => open(t), TypeError)
    }
  })

  test(`Alula ${version} compiles all three representations and agrees on every Kanban transition`,
    {skip:!cli && 'Set ' + variable}, t => {
      const dir = mkdtempSync(join(tmpdir(), 'task-'))
      t.after(() => rmSync(dir, {recursive:true,force:true}))
      function run(...args) {
        const result = spawnSync(cli,args,{encoding:'utf8',timeout:30000})
        assert.equal(result.status,0,result.error?.message ?? result.stdout + result.stderr)
        return result.stdout
      }
      assert.equal(run('version').trim(), 'alula ' + version + '.0 (Алула ' + version + ')')
      for (const [file,tree] of [['task',direct],['mirror',mirrored],['mixed',mixed]]) {
        const compiled = join(dir,file+'.alula.json')
        run('compile',path(file+'.alula.md'),'-o',compiled)
        assert.deepEqual(JSON.parse(readFileSync(compiled,'utf8')),tree)
        const fixture = join(dir,'transition.alula.test.json')
        for (const [pair,name] of Object.entries(pairs)) {
          const input = start(...pair.split(' '))
          const outcome = 'answer:'+JSON.stringify({$variant:'Decision',name})
          const expect = {state:ends[name],outcome,open:[],sent:[]}
          writeFileSync(fixture,JSON.stringify({kind:'test', machine:'Task', name:pair, start_at:1000,
            steps:[{do:'feed',event:{kind:'start',input},expect}]}))
          run('run',compiled,fixture)
        }
      }
    })
}
