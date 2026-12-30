// Three independent checks: a small model, installed JS and the native test interpreter.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename, join, resolve} from 'node:path'
import {installedSDK} from './installed-sdk.mjs'

const fixture = name => new URL(name.startsWith('move/') ? '../fixtures/' + name : '../test/native-session/fixtures/' + name, import.meta.url)

// An independent statement of both machines: every row is its number, the next state
// and what it writes: the input, "", nothing or, at the end, the answer.
const machines = {
  Move: {file: 'move', field: 'drop', fieldless: ['confirm', 'cancel'], datum: 'pending', initial: 'Ready', end: 'Applied',
    rows: {Ready: {drop: [1, 'Waiting', 'input']}, Waiting: {confirm: [1, 'Applied', 'answer'], cancel: [2, 'Ready', '']}}},
  Note: {file: 'note', field: 'edit', fieldless: ['send', 'confirm', 'cancel'], datum: 'note', initial: 'Draft', end: 'Done',
    rows: {Draft: {edit: [1, 'Draft', 'input'], send: [2, 'Review', 'keep']}, Review: {confirm: [1, 'Done', 'answer'], cancel: [2, 'Draft', '']}}}
}
const trees = ['034','036','037','038'].flatMap(tag => Object.entries(machines).map(([name,machine]) => {
  const legacy = name==='Move' ? 'move/move.json' : 'note/note.alula.json'
  const path = tag==='034' ? legacy : tag+'/'+machine.file+'.json'
  return {id:tag+'-'+name,tag,name,machine,tree:JSON.parse(readFileSync(fixture(path)))}
}))
const fresh = t => ({state: t.machine.initial, data: {[t.machine.datum]: ''}, answer: null})

function advance(t, before, name, input) {
  const row = t.machine.rows[before.state]?.[name]
  if (!row) return before
  const [, state, writes] = row, data = writes === 'input' ? input : writes === '' ? '' : before.data[t.machine.datum]
  return {state, data: {[t.machine.datum]: data}, answer: state === t.machine.end ? data : null}
}

const count = 2400, invalid = 160
const pieces = ['', ' ', '\n', '"', '\\', 'e\u0301', '🧑‍💻', 'Задача', 'null', '[]', 'a:b', '\t', 'a'.repeat(256)]
const expect = ({state,data,answer}) => ({state,data,outcome:answer === null ? 'none' : 'answer:'+answer})

// Each case owns a stream, so replay needs no earlier scenarios.
function scenario(t, seed, id) {
  const block = createHash('sha512').update(seed+':'+id).digest()
  let cursor = 0
  const pick = list => list[block[cursor++] % list.length]
  const steps = [], m = t.machine
  let model = fresh(t)
  function signal(name, input) {
    const event = {kind:'signal',name}
    if (input !== undefined) event.input = input
    model = advance(t, model, name, input)
    steps.push({do:'feed',event,expect:expect(model)})
  }
  function restart() { steps.push({do:'restart',expect:expect(model)}) }
  steps.push({do:'feed',event:{kind:'start'},expect:expect(model)})
  signal(m.field, pick(pieces)+id)
  restart()
  const signals = [m.field,...m.fieldless]
  const length = 4 + block[63] % 8
  for (let i=0; i<length; i++) {
    if (block[62-i] % 4 === 0) restart()
    const name = pick(signals)
    signal(name, name===m.field ? pick(pieces) : undefined)
  }
  if (t.name==='Note') signal('send')
  if (model.state===m.initial) signal(m.field, pick(pieces))
  signal('confirm')
  restart()
  signal('confirm')
  assert.equal(model.state,m.end)
  return {kind:'test', machine:t.name, name:'case-'+id, start_at:1000, steps}
}

function play(t, test) {
  let run = t.factory.create()
  const direct = t.factory.create()
  for (const [i,step] of test.steps.entries()) {
    if (step.do==='restart') {
      const point = JSON.parse(JSON.stringify(run.checkpoint()))
      run = t.factory.resume(point)
      assert.deepEqual(run.checkpoint(),point)
    } else if (step.event.kind==='signal') {
      const {name,input} = step.event
      const from = run.snapshot().state
      const row = t.machine.rows[from]?.[name]?.[0] ?? null
      const result = run.transition(name,input)
      assert.deepEqual([result.from,result.row,result.status],[from,row,row?'applied':'ignored'])
      assert.deepEqual(result.snapshot,direct.feed(name,input))
    }
    assert.deepEqual(expect(run.snapshot()),step.expect,'step '+(i+1))
  }
}

function native(cli, dir, files, negative=false) {
  const r = spawnSync(cli,['test',dir,'-v'],{encoding:'utf8',timeout:90000,maxBuffer:8*1024**2})
  if (r.error) throw r.error
  const lines = r.stdout.trimEnd().split(/\r?\n/)
  const summary = lines.pop()
  const reports = lines.filter(line=>/^(ok|FAIL) /.test(line))
  const names = reports.map(line=>basename(line.slice(line.indexOf(' ')+1)))
  const failed = reports.find(line=>line.startsWith('FAIL '))
  const expected = (negative ? 0 : files.length)+' of '+files.length+' tests passed'
  const good = r.status===(negative ? 1 : 0) && !r.stderr && summary===expected &&
    reports.every(line=>line.startsWith(negative?'FAIL ':'ok ')) &&
    names.sort().join('\n')===files.slice().sort().join('\n') &&
    (negative ? lines.filter(line=>line.includes('test: $.steps[1].event.input:')).length===files.length
      : lines.length===files.length)
  if (!good) {
    const file = (failed && !negative) ? basename(failed.slice(5)) : files.find(f=>!names.includes(f))
    throw Object.assign(new Error('Native batch mismatch: '+summary+' '+(r.stderr||lines.join('\n')).slice(0,320)),{file})
  }
}

const [app, executable, seedArg='1592598566', onlyArg, ...extra] = process.argv.slice(2)
const seed = Number(seedArg), only = Number(onlyArg)
const report = {ok:false,seed,scenarios:0,steps:0,restarts:0,refused:0}
const digest = createHash('sha256')
const temp = mkdtempSync(join(tmpdir(),'Alula generated '))
try {
  assert.ok(!extra.length && Number.isSafeInteger(seed) && seed>=0 && seed<=0xffffffff)
  if (onlyArg!==undefined) assert.ok(Number.isInteger(only) && only>=1 && only<=count+invalid)
  const {loadSession} = await installedSDK(app)
  const cli = resolve(executable)
  for (const t of trees) {
    assert.equal(t.tree.alula_version,'0.'+t.tag.slice(1))
    t.factory = loadSession(t.tree)
  }
  const hashes = new Set(), paths = new Set()
  report.trees = Object.fromEntries(trees.map(t=>[t.id,0]))
  for (let first=1; first<=count+invalid; first+=400) {
    const last = Math.min(first+399,count+invalid)
    if (only && (only<first || only>last)) continue
    const dir = join(temp,String(first)), files = []
    const negative = first>count
    for (const t of trees) {
      const folder = join(dir,String(t.id))
      mkdirSync(folder,{recursive:true})
      writeFileSync(join(folder,t.machine.file+'.alula.json'),JSON.stringify(t.tree))
    }
    for (let id=only||first; id<=(only||last); id++) {
      const t = trees[(id-1)%trees.length]
      const test = scenario(t,seed,id)
      const file = id+'.alula.test.json'
      report.replay = {seed,id}
      if (negative) {
        test.steps.length = 2
        const bad = id%3===0 ? true : -id
        test.steps[1].event.input = bad
        const run = t.factory.create()
        assert.throws(()=>run.transition(t.machine.field,bad),TypeError)
        assert.deepEqual(run.snapshot(),fresh(t))
        report.refused++
      } else {
        play(t,test)
        report.trees[t.id]++
        paths.add(test.steps.map(s=>s.event?.name ?? s.do).join('/'))
        const key = createHash('sha256').update(JSON.stringify(test.steps)).digest('hex')
        assert.ok(!hashes.has(key),'Duplicate scenario')
        hashes.add(key)
        report.scenarios++
        report.steps += test.steps.length
        report.restarts += test.steps.filter(s=>s.do==='restart').length
      }
      if (only) report.scenario = test
      const text = JSON.stringify(test)
      digest.update(text)
      writeFileSync(join(dir,String(t.id),file),text)
      files.push(file)
    }
    delete report.replay
    try { native(cli,dir,files,negative) }
    catch (error) {
      report.replay = {seed,id:error.file ? parseInt(error.file,10) : null,first,last}
      throw error
    }
    rmSync(dir,{recursive:true,force:true})
  }
  report.distinctSignalSequences = paths.size
  if (!only) {
    assert.equal(report.refused, invalid)
    assert.equal(hashes.size, count)
    assert.ok(paths.size >= 2000, 'Too few distinct signal sequences')
    for (const n of Object.values(report.trees)) assert.equal(n,count/trees.length)
  }
  report.digest = digest.digest('hex')
  report.ok = true
} catch (error) {
  report.error = error.stack
  process.exitCode = 1
} finally {
  rmSync(temp,{recursive:true,force:true})
}
console.log(JSON.stringify(report))
