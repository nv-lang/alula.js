import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {loadNested} from 'alula/nested'
import {independentCases,nativeNested,nestedTrace,checkNested,groupCases} from '../scripts/nested-cases.mjs'
const cli=process.env.ALULA_CLI_038

test('Compile both independent sources from scratch and reject an unbound name',{skip:!cli},()=>{
  const cwd=mkdtempSync(join(tmpdir(),'index-card-'))
  try {
    const compile=name=>spawnSync(resolve(cli),['compile',name+'.alula.md','-o',name+'.alula.json','--force'],{cwd,encoding:'utf8',timeout:30000})
    const root='test/independent'
    for(const f of ['libs','registry.md','journal.md','Caption.alula.md','IndexCard.alula.md'])
      cpSync(join(root,f),join(cwd,f),{recursive:true})
    for(const name of ['Caption','IndexCard']) {
      const result=compile(name)
      assert.equal(result.status,0,result.stdout+result.stderr)
      const file=name+'.alula.json'
      assert.deepEqual(readFileSync(join(cwd,file)),readFileSync(join(root,file)))
    }
    const source=join(cwd,'Caption.alula.md')
    writeFileSync(source,readFileSync(source,'utf8').replace('count + 2','missingScore + 2'))
    const bad=compile('Caption')
    assert.equal(bad.status,1,bad.stdout+bad.stderr)
    assert.match(bad.stdout+bad.stderr,/missingScore/)
  } finally {rmSync(cwd,{recursive:true,force:true})}
})

test('Independent pair agrees with CLI before and after restart, deadline and stale reply',{skip:!cli},async()=>{
  const suite=independentCases()
  const traces=await nestedTrace(suite,loadNested)
  assert.equal(traces.flat().length,31)
  const cases=checkNested(suite,traces)
  nativeNested(cli,suite,cases)
  cases[0].steps.at(-1).expect.outcome='answer:blue6'
  nativeNested(cli,suite,[cases[0]],/outcome:/)
  cases[1].steps[2].expect.queue=[]
  nativeNested(cli,suite,[cases[1]],/queue:/)
})

test('Independent calls bind checkpoints to both complete trees',async()=>{
  const suite=independentCases()
  const f=await loadNested(suite.pair)
  const m=f.create()
  for(const {expect,also,...command} of suite.cases[1].steps.slice(0,3)) m.step(command)
  const saved=JSON.parse(JSON.stringify(m.checkpoint()))
  assert.deepEqual(saved.view.parent.queue,['send writer-1','in answer'])
  for(const change of [p=>p.child.ends.rows[0].answer.value.fields.score.right.value=5,
    p=>p.parent.states[0].inputs[1].value.value=9]) {
    const pair=structuredClone(suite.pair)
    change(pair)
    const other=await loadNested(pair)
    assert.throws(()=>other.restore(saved),TypeError)
    const run=other.create()
    for(const {expect,also,...command} of suite.cases[0].steps) run.step(command)
    assert.equal(run.snapshot().parent.outcome,'answer:blue11')
  }
  assert.equal(f.restore(saved).step({do:'pump'}).parent.outcome,'answer:blue8')
})

test('Reject broken scope, types, transitions, Pause expansion and group semantics',async()=>{
  for(const change of [
    p=>p.parent.states[0].inputs[0].value.name='unknown',
    p=>p.parent.states[0].inputs[1].value.value=Number.MAX_SAFE_INTEGER,
    p=>p.parent.states[0].rows[0].actions[0].params[0].value.name='score',
    p=>p.parent.states[0].rows[0].event.bind='party',
    p=>p.parent.states[0].rows[1].to='Published',
    p=>p.parent.ends.rows[0].answer.value.fn='text',
    p=>p.parent.includes[0].hash='changed',
    p=>p.child.states[0].silence.value=0,
    p=>p.child.states[0].rows[1].event.reasons=[],
    p=>p.child.states[0].rows[0].actions[0].code='unknown',
    p=>p.child.states[0].rows[0].actions[1].target='issue',
    p=>p.child.data[7].name='count',
    p=>p.child.ends.rows[0].answer.value.fields.score.left.name='label',
    p=>p.child.ends.rows[0].answer.value.fields.score.right.value=-1,
    p=>p.child.types.records[0].fields.reverse(),
    p=>p.child.common_events[1].extra=true
  ]) {
    const {pair}=independentCases()
    change(pair)
    await assert.rejects(loadNested(pair),TypeError)
  }
  for(const change of [
    p=>p.data[6].initial.expr.args[2].body.fields.attempt.value=1,
    p=>p.parties[0].counter='unknown[*].attempt',
    p=>p.request_limit.name='missing',
    p=>p.states[1].rows[0].cond.right.value=1,
    p=>p.states[2].rows[1].actions[0].target='answered',
    p=>p.states[3].rows[0].cond.left.right.args[0].name='answered'
  ]) {
    const {pair}=groupCases('batch')
    change(pair.parent)
    await assert.rejects(loadNested(pair),TypeError)
  }
})
