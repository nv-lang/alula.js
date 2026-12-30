import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadPausable} from 'alula/pausable'
import {pausableCases} from '../scripts/pausable-cases.mjs'
import {chatTrace,checkChat} from '../scripts/chat-trace.mjs'

const suites=()=>[pausableCases(),pausableCases(true)]
test('Pausable compares original and modified histories with JSON restore at every step',async()=>{
  for(const suite of suites()) {
    const traces=await chatTrace(suite,loadPausable)
    suite.cases.forEach((s,i)=>checkChat(s,traces[i]))
  }
})

const cli=process.env.ALULA_CLI_038
test('Pausable native full observations and wrong pausable controls',{skip:!cli},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'pausable-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  copyFileSync(new URL('./pausable/journal.md',import.meta.url),join(dir,'journal.md'))
  const tree=join(dir,'pausable.alula.json'),file=join(dir,'trace.alula.test.json')
  function compare(scenario,wrong) {
    writeFileSync(file,JSON.stringify(scenario))
    const result=spawnSync(cli,['run',tree,file],{encoding:'utf8',timeout:15000})
    assert.equal(result.status,wrong?1:0,result.stdout+result.stderr)
    if(wrong) assert.match(result.stdout+result.stderr,wrong)
    else assert.equal(result.stdout.trim(),'ok')
  }
  for(const suite of suites()) {
    writeFileSync(tree,JSON.stringify(suite.tree))
    const traces=await chatTrace(suite,loadPausable)
    suite.cases.forEach((scenario,i)=>{
      checkChat(scenario,traces[i])
      scenario.steps.forEach((step,j)=>step.expect=traces[i][j][0])
      compare(scenario)
    })
    const wrong=suite.cases.find(s=>s.name==='resume twice')
    wrong.steps[1].expect.cancelled=[]
    compare(wrong,/cancelled:/)
    const failure=suite.cases.find(s=>s.name==='failure')
    failure.steps[2].expect.outcome='none'
    compare(failure,/outcome:/)
  }
})

test('Pausable refuses library drift, broken guards and inconsistent checkpoints',()=>{
  const {tree}=pausableCases()
  for(const change of [t=>t.alula_version='0.39',t=>t.common_events[0].cond.op='or',
    t=>t.includes[0].hash='different',t=>t.includes[0].args[2].value.value='manual',
    t=>t.common_events[0].actions.pop(),t=>t.states[4].rows[0].to='Work',
    t=>t.ends.rows[1].answer.code.name='Missing',t=>t.common_events[0].event.bind.author='bad']) {
    const bad=structuredClone(tree)
    change(bad)
    assert.throws(()=>loadPausable(bad),TypeError)
  }
  const f=loadPausable(tree),m=f.create()
  for(const step of pausableCases().cases.find(s=>s.name==='resume twice').steps.slice(0,2)) m.feed(step.event)
  const point=m.checkpoint()
  assert.throws(()=>loadPausable(pausableCases(true).tree).restore(point),TypeError)
  for(const bad of [{history:[]},{cancelled:[]},{sent:[]},{state:'Work'},{data:{...point.data,previous:null}}])
    assert.throws(()=>f.restore({...point,...bad}),TypeError)
})

test('Pausable limits replay, isolates requests and refuses unsupported input atomically',()=>{
  const f=loadPausable(pausableCases(true).tree),m=f.create({startAt:10})
  m.feed({kind:'start'})
  const saved=m.checkpoint()
  for(const bad of [null,{kind:'start'},{get kind(){assert.fail()}},{kind:'signal',name:'cancel_request',input:{id:'x'}}]) {
    assert.throws(()=>m.feed(bad),TypeError)
    assert.deepEqual(m.checkpoint(),saved)
  }
  assert.deepEqual(f.restore(saved).pending(),{id:'runner-1',deadline:90,input:{prompt:'second job'}})
  for(let i=1;i<4096;i++) m.restart()
  const full=m.checkpoint()
  assert.throws(()=>m.restart(),/history limit/)
  assert.deepEqual(f.restore(full).checkpoint(),full)
  assert.deepEqual(m.checkpoint(),full)
})
