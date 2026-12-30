// Three independent checks: a small model, installed JS and the native test interpreter.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename, join, resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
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
  let stage
  for (const [i,step] of test.steps.entries()) {
    const command = step.event?.name ?? step.event?.kind ?? step.do
    try {
      if (step.do==='restart') {
        stage = 'checkpoint'
        const point = JSON.parse(JSON.stringify(run.checkpoint()))
        stage = 'resume'
        run = t.factory.resume(point)
        assert.deepEqual(run.checkpoint(),point)
      } else if (step.event.kind==='signal') {
        const {name,input} = step.event
        stage = 'transition'
        const from = run.snapshot().state
        const row = t.machine.rows[from]?.[name]?.[0] ?? null
        const result = run.transition(name,input)
        assert.deepEqual([result.from,result.row,result.status],[from,row,row?'applied':'ignored'])
        stage = 'feed'
        assert.deepEqual(result.snapshot,direct.feed(name,input))
      }
      stage = 'snapshot'
      assert.deepEqual(expect(run.snapshot()),step.expect)
    } catch (error) {
      // Preserve the actual mismatch, not just a generic assertion failure.
      const detail = error.code==='ERR_ASSERTION' ?
        {actual:error.actual,expected:error.expected} : {message:error.message}
      throw Object.assign(error,{step:i+1,signature:{side:'js',stage,command,type:error.name,...detail}})
    }
  }
}

// Keep the mandatory start and rebuild every expectation from the model.
// A removed assignment must not make a stale expected value look like a bug.
function rebuild(t, test, commands) {
  let model = fresh(t)
  const steps = [test.steps[0]]
  for (const {event} of commands) {
    if (event) model = advance(t,model,event.name,event.input)
    steps.push(event ? {do:'feed',event,expect:expect(model)} : {do:'restart',expect:expect(model)})
  }
  return {...test,steps}
}

async function minimize(t, test, original, observe) {
  const {reduceTrace} = await import('./shrink-trace.mjs')
  const commands = test.steps.slice(1)
  let attempts = 0
  const same = candidate => {
    attempts++
    return isDeepStrictEqual(observe(rebuild(t,test,candidate)),original)
  }
  if (!same(commands)) return {reproduced:false}
  const reduced = await reduceTrace(commands,same)
  assert.ok(same(reduced),'Reduced discrepancy changed')
  for (let i=0; i<reduced.length; i++)
    assert.ok(!same(reduced.toSpliced(i,1)),'A remaining command is unnecessary')
  return {reproduced:true,tree:t.id,signature:original,attempts,originalCommands:commands.length,
    remainingCommands:reduced.length,oneMinimal:true,scenario:rebuild(t,test,reduced)}
}

function difference(text,test) {
  // A diagnostic may contain line breaks from the original signal.
  const match = /(?:^|\n)  - step (\d+) \(([^)]+)\): ([\s\S]+?)(?=\r?\n  - step |\r?\n?$)/.exec(text)
  if (!match) return null
  const step = test.steps[Number(match[1])-1]
  return {side:'native',stage:match[2],command:step.event?.name ?? step.event?.kind ?? step.do,detail:match[3]}
}

function nativeSignature(cli, dir, t, test) {
  const file = join(dir,'replay.alula.test.json')
  writeFileSync(file,JSON.stringify(test))
  const tree = join(dir,t.id,t.machine.file+'.alula.json')
  const r = spawnSync(cli,['run',tree,file],{encoding:'utf8',timeout:5000})
  if (r.error) throw r.error
  if (r.status===0 && r.stdout.trim()==='ok') return null
  const signature = difference(r.stdout,test)
  assert.ok(r.status===1 && signature && !r.stderr,'Native discrepancy could not be isolated')
  return signature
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
    const details = []
    if (failed) {
      for (const line of lines.slice(lines.indexOf(failed)+1)) {
        if (/^(ok|FAIL) /.test(line)) break
        details.push(line)
      }
    }
    throw Object.assign(new Error('Native batch mismatch: '+summary+' '+(r.stderr||lines.join('\n')).slice(0,320)),{file,details:details.join('\n')})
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
        try { play(t,test) }
        catch (error) {
          if (error.signature) {
            report.replay.step = error.step
            try {
              report.reduction = await minimize(t,test,error.signature,candidate=>{
                try { play(t,candidate); return null }
                catch (failure) { return failure.signature }
              })
            } catch (failure) { report.reductionError = failure.message }
          }
          throw error
        }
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
      const {id} = report.replay
      if (!negative && error.details && files.includes(id+'.alula.test.json')) {
        const t = trees[(id-1)%trees.length]
        const test = scenario(t,seed,id)
        const observe = candidate => nativeSignature(cli,dir,t,candidate)
        try {
          const signature = difference(error.details,test)
          report.reduction = signature ? await minimize(t,test,signature,observe) : {reproduced:false}
        } catch (failure) { report.reductionError = failure.message }
      }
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
