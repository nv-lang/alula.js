import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadGate} from 'alula/gate'
import {gateCases} from '../scripts/gate-cases.mjs'
import {chatTrace,checkChat} from '../scripts/chat-trace.mjs'

const suites=()=>[gateCases(),gateCases(true)]
test('Gate compares original and modified histories with JSON restore at every step',async()=>{
  for(const suite of suites()) {
    const traces=await chatTrace(suite,loadGate)
    suite.cases.forEach((s,i)=>checkChat(s,traces[i]))
  }
})

const cli=process.env.ALULA_CLI_038
test('Gate native full observations and wrong gate controls',{skip:!cli},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'gate-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  copyFileSync(new URL('./gate/journal.md',import.meta.url),join(dir,'journal.md'))
  const tree=join(dir,'gate.alula.json'),file=join(dir,'trace.alula.test.json')
  function compare(scenario,wrong) {
    writeFileSync(file,JSON.stringify(scenario))
    const result=spawnSync(cli,['run',tree,file],{encoding:'utf8',timeout:15000})
    assert.equal(result.status,wrong?1:0,result.stdout+result.stderr)
    if(wrong) assert.match(result.stdout+result.stderr,wrong)
    else assert.equal(result.stdout.trim(),'ok')
  }
  for(const suite of suites()) {
    writeFileSync(tree,JSON.stringify(suite.tree))
    const traces=await chatTrace(suite,loadGate)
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
    const renamed=JSON.stringify(suite.tree,(_,v)=>v==='previous'?'saved':v)
    assert.throws(()=>loadGate(JSON.parse(renamed)),/@previous datum/)
    writeFileSync(tree,renamed)
    compare(suite.cases[0],/@previous needs the datum previous/)
  }
})

test('Gate checks guard, cancellation, bindings and checkpoint reachability',()=>{
  const {tree}=gateCases()
  for(const change of [t=>t.alula_version='0.39',t=>t.common_events[0].cond.op='or',
    t=>t.common_events[0].actions.pop(),t=>t.states[1].rows[0].to='Work',
    t=>t.ends.rows[1].answer.code.name='Missing',t=>t.common_events[0].event.bind.author='bad']) {
    const bad=structuredClone(tree)
    change(bad)
    assert.throws(()=>loadGate(bad),TypeError)
  }
  const f=loadGate(tree),m=f.create()
  for(const step of gateCases().cases.find(s=>s.name==='resume twice').steps.slice(0,2)) m.feed(step.event)
  const point=m.checkpoint()
  assert.throws(()=>loadGate(gateCases(true).tree).restore(point),TypeError)
  for(const bad of [{seq:2},{cancelled:[]},{sent:[]},{state:'Work'},{data:{...point.data,previous:null}}])
    assert.throws(()=>f.restore({...point,...bad}),TypeError)
})

test('Gate validation is atomic and ordinary restore consumes no event ID',()=>{
  const f=loadGate(gateCases(true).tree),m=f.create()
  m.feed({kind:'start'})
  const saved=m.checkpoint()
  for(const bad of [{kind:'start'},{get kind(){assert.fail()}},{kind:'signal',name:'freeze',input:{author:'a'}}]) {
    assert.throws(()=>m.feed(bad),TypeError)
    assert.deepEqual(m.checkpoint(),saved)
  }
  const back=f.restore(saved)
  assert.equal(back.pending().id,'runner-1')
  assert.equal(back.feed({kind:'signal',name:'freeze',input:{author:'a',source:'x'}}).journal[0].params.event,'input-3')
  assert.equal(back.pending(),null)
})
