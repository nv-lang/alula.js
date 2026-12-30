import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadVariants} from 'alula/variants'
import {chatTrace,checkChat} from '../scripts/chat-trace.mjs'
import {variantCases,alternateVariants} from '../scripts/variant-cases.mjs'

test('Variants interprets both programs with recovery after every step',async()=>{
  for(const suite of [variantCases(),alternateVariants()]) {
    const traces=await chatTrace(suite,loadVariants)
    suite.cases.forEach((s,i)=>checkChat(s,traces[i]))
  }
})

test('Variants reconstructs pending request inputs and rejects inconsistent checkpoints',()=>{
  const {tree,cases}=alternateVariants()
  const factory=loadVariants(tree)
  const run=factory.create({startAt:1000})
  const [start,again]=cases[0].steps
  run.feed(start.event)
  assert.deepEqual(run.pending(),{id:'agent-1',deadline:1250,input:{task:'dispatch',attempts:0}})
  run.feed(again.event)
  const saved=run.checkpoint()
  const back=factory.restore(saved)
  assert.deepEqual(back.pending(),{id:'agent-2',deadline:1250,input:{task:'dispatch',attempts:2}})
  assert.deepEqual(back.snapshot().journal,[])
  assert.throws(()=>loadVariants(variantCases().tree).restore(saved),TypeError)
  for(const change of [p=>p.history.pop(),p=>p.view.pending.id='agent-8',p=>p.view.data.attempts++,
    p=>p.view.sent.reverse(),p=>p.view.pending.deadline++,p=>p.tree+=' ',p=>p.profile='other']) {
    const bad=structuredClone(saved)
    change(bad)
    assert.throws(()=>factory.restore(bad),TypeError)
  }
  for(const invalid of [{kind:'start'},{...again.event,name:'bad'},{...again.event,request:''}]) {
    assert.throws(()=>run.feed(invalid),TypeError)
    assert.deepEqual(run.checkpoint(),saved)
  }
})

test('Variants rejects unsupported rows, types and request expressions',()=>{
  for(const mutate of [t=>t.alula_version='0.39',t=>t.types.variants[0].cases.pop(),
    t=>t.states[0].rows[0].event.bind.text='foreign',t=>t.states[0].rows[1].restart=false,
    t=>t.states[0].accept[0].actions[0].value.right.value=0,
    t=>t.states[0].inputs[1].value.name='unknown',t=>t.ends.rows[0].answer.value.name='tries',
    t=>t.states[0].silence.value=-1,t=>t.states[0].rows[3].event.reasons=['Wrong']]) {
    const {tree}=variantCases()
    mutate(tree)
    assert.throws(()=>loadVariants(tree),TypeError)
  }
})

const cli=process.env.ALULA_CLI_038
test('Variants full traces replay on native CLI with negative controls',{skip:!cli},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'variants-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  copyFileSync(new URL('./variants/journal.md',import.meta.url),join(dir,'journal.md'))
  const tree=join(dir,'machine.alula.json')
  const file=join(dir,'trace.alula.test.json')
  function compare(scenario,wrong) {
    writeFileSync(file,JSON.stringify(scenario))
    const result=spawnSync(cli,['run',tree,file],{encoding:'utf8',timeout:15000})
    assert.equal(result.status,wrong?1:0,result.stdout+result.stderr)
    if(wrong) assert.match(result.stdout+result.stderr,wrong)
    else assert.equal(result.stdout.trim(),'ok')
  }
  for(const suite of [variantCases(),alternateVariants()]) {
    writeFileSync(tree,JSON.stringify(suite.tree))
    const traces=await chatTrace(suite,loadVariants)
    suite.cases.forEach((scenario,i)=>{
      checkChat(scenario,traces[i])
      scenario.steps.forEach((step,j)=>step.expect=traces[i][j][0])
      compare(scenario)
    })
    const wrong=suite.cases[0]
    if(suite.tree.machine==='Dispatch') {
      const bad=structuredClone(wrong)
      bad.steps[1].expect.data.attempts=1
      compare(bad,/attempts/)
    }
    wrong.steps[1].expect.journal=[]
    compare(wrong,/journal:/)
  }
})
