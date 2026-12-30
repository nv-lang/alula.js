import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadLenses} from 'alula/lenses'
import {lensesCases} from '../scripts/lenses-cases.mjs'
import {chatTrace,checkChat} from '../scripts/chat-trace.mjs'

const suites=()=>[lensesCases(),lensesCases(true)]
test('Lenses compares original and modified histories with JSON restore at every step',async()=>{
  for(const suite of suites()) {
    const traces=await chatTrace(suite,loadLenses)
    suite.cases.forEach((s,i)=>checkChat(s,traces[i]))
  }
})

const cli=process.env.ALULA_CLI_038
test('Lenses native full observations and wrong lenses controls',{skip:!cli},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'lenses-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  copyFileSync(new URL('./lenses/journal.md',import.meta.url),join(dir,'journal.md'))
  const tree=join(dir,'lenses.alula.json'),file=join(dir,'trace.alula.test.json')
  function compare(scenario,wrong) {
    writeFileSync(file,JSON.stringify(scenario))
    const result=spawnSync(cli,['run',tree,file],{encoding:'utf8',timeout:15000})
    assert.equal(result.status,wrong?1:0,result.stdout+result.stderr)
    if(wrong) assert.match(result.stdout+result.stderr,wrong)
    else assert.equal(result.stdout.trim(),'ok')
  }
  for(const suite of suites()) {
    writeFileSync(tree,JSON.stringify(suite.tree))
    const traces=await chatTrace(suite,loadLenses)
    suite.cases.forEach((scenario,i)=>{
      checkChat(scenario,traces[i])
      scenario.steps.forEach((step,j)=>step.expect=traces[i][j][0])
      compare(scenario)
    })
    const wrong=suite.cases.find(s=>s.name==='duplicates')
    wrong.steps[4].expect.open=['a-1']
    compare(wrong,/open:/)
    const reversed=suite.cases.find(s=>s.name==='cba')
    reversed.steps[4].expect.outcome='answer:["a","b","c"]'
    compare(reversed,/outcome:/)
    const renamed=JSON.stringify(suite.tree,(_,v)=>v==='to_send'?'waiting':v)
    assert.throws(()=>loadLenses(JSON.parse(renamed)),/set queue/)
    writeFileSync(tree,renamed)
    const probe=structuredClone(wrong)
    probe.steps.length=3
    probe.steps[0].expect={data:{waiting:['z','a','z']}}
    delete probe.steps[1].expect
    probe.steps[2].expect={open:['z-1','a-1','z-3','a-2','z-4']}
    compare(probe)
  }
})

test('Lenses refuses broken set references and foreign or inconsistent checkpoints',()=>{
  const {tree}=lensesCases()
  for(const change of [t=>t.alula_version='0.39',t=>t.states[1].set.name='done',
    t=>t.states[1].rows[0].actions[1].target='order',t=>t.states[2].rows[0].cond.op='>',
    t=>t.states[1].rows[0].event.bind='other',t=>t.ends.rows[0].answer.value.name='order']) {
    const bad=structuredClone(tree)
    change(bad)
    assert.throws(()=>loadLenses(bad),TypeError)
  }
  const f=loadLenses(tree),m=f.create()
  m.feed({kind:'start',input:{order:['a','a']}})
  const point=m.checkpoint()
  assert.throws(()=>loadLenses(lensesCases(true).tree).restore(point),TypeError)
  point.open.pop()
  assert.throws(()=>f.restore(point),TypeError)
})

test('Lenses isolates request inputs and rejects invalid events atomically',()=>{
  const m=loadLenses(lensesCases(true).tree).create()
  assert.throws(()=>m.feed({kind:'start',input:{members:['a',2]}}),TypeError)
  m.feed({kind:'start',input:{members:['a','b']}})
  m.pending()[1].input.received.push('x')
  m.feed({kind:'answer',name:'answer',request:'a-1',input:''})
  assert.deepEqual(m.pending(),[{id:'b-1',input:{question:'b',received:[]}}])
  const before=m.snapshot()
  for(const bad of [{kind:'start'},{get kind(){assert.fail()}},{kind:'failure',name:'failure',code:'Bad',request:'b-1'}]) {
    assert.throws(()=>m.feed(bad),TypeError)
    assert.deepEqual(m.snapshot(),before)
  }
})
