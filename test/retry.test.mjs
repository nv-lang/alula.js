import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadRetry} from 'alula/retry'
import {retryCases,boundedRetry} from '../scripts/retry-cases.mjs'
import {chatTrace,checkChat} from '../scripts/chat-trace.mjs'

const suites=()=>[retryCases(),boundedRetry(),boundedRetry(2),boundedRetry(5)]
test('Retry compares original and bounded histories with JSON restore at every step',async()=>{
  for(const suite of suites()) {
    const traces=await chatTrace(suite,loadRetry)
    suite.cases.forEach((s,i)=>checkChat(s,traces[i]))
  }
})

const cli=process.env.ALULA_CLI_038
test('Retry native full observations and wrong retry controls',{skip:!cli},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'retry-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  copyFileSync(new URL('./retry/journal.md',import.meta.url),join(dir,'journal.md'))
  const tree=join(dir,'retry.alula.json'),file=join(dir,'trace.alula.test.json')
  function compare(scenario,wrong) {
    writeFileSync(file,JSON.stringify(scenario))
    const result=spawnSync(cli,['run',tree,file],{encoding:'utf8',timeout:15000})
    assert.equal(result.status,wrong?1:0,result.stdout+result.stderr)
    if(wrong) assert.match(result.stdout+result.stderr,wrong)
    else assert.equal(result.stdout.trim(),'ok')
  }
  for(const suite of suites()) {
    writeFileSync(tree,JSON.stringify(suite.tree))
    const traces=await chatTrace(suite,loadRetry)
    suite.cases.forEach((scenario,i)=>{
      checkChat(scenario,traces[i])
      scenario.steps.forEach((step,j)=>step.expect=traces[i][j][0])
      compare(scenario)
    })
    const exhausted=suite.cases.find(s=>s.name==='exhaustion')
    if(exhausted) {
      exhausted.steps.at(-3).expect.outcome='none'
      compare(exhausted,/outcome:/)
    } else {
      const wrong=suite.cases.find(s=>s.name==='no language retry cap')
      wrong.steps[3].expect.open=[]
      compare(wrong,/open:/)
    }
  }
})

test('Retry rejects invalid bindings, guards, payloads and checkpoints without mutation',()=>{
  for(const change of [t=>t.alula_version='0.39',t=>t.states[0].rows[1].cond={op:'lit',value:true},
    t=>t.states[0].rows[0].event.bind='missing',t=>t.states[1].rows[0].actions[0].value.value=-1,
    t=>t.states.at(-1).rows[0].cond.left.name='other',t=>t.states.at(-1).rows[0].cond.right.value=0,
    t=>t.states.at(-1).rows[1].to=t.initial,t=>t.ends.rows[0].answer.value.fn='wrong',
    t=>t.ends.rows[1].answer.code.name='Other',t=>t.parties[1].counter=t.parties[0].counter]) {
    const {tree}=boundedRetry()
    change(tree)
    assert.throws(()=>loadRetry(tree),TypeError)
  }
  const {tree,cases}=boundedRetry()
  const factory=loadRetry(tree)
  const run=factory.create({startAt:1000})
  run.feed(cases[0].steps[0].event)
  assert.deepEqual(run.pending(),{id:'agent-1',input:{prompt:'changed'},deadline:1250})
  const point=run.checkpoint()
  for(const change of [p=>p.history.pop(),p=>p.profile='other',p=>p.view.pending.id='agent-2',
    p=>p.view.data.attempts++,p=>p.view.sent.push('agent-2'),p=>p.view.now++]) {
    const bad=structuredClone(point)
    change(bad)
    assert.throws(()=>factory.restore(bad),TypeError)
  }
  assert.throws(()=>loadRetry(boundedRetry(5).tree).restore(point),TypeError)
  for(const bad of [{kind:'start'},{kind:'signal',name:'comment',input:false},
    {kind:'failure',name:'failure',request:'agent-1',code:'Unknown'},
    {kind:'answer',name:'answer',request:'agent-1',input:3}]) {
    assert.throws(()=>run.feed(bad),TypeError)
    assert.deepEqual(run.checkpoint(),point)
  }
})

test('Retry preserves request identity on stale failure and rolls back an overflowing deadline',()=>{
  const {tree,cases}=boundedRetry()
  const factory=loadRetry(tree)
  const [start,first]=cases[0].steps
  const run=factory.create()
  run.feed(start.event)
  run.feed(first.event)
  const point=run.checkpoint()
  run.feed(first.event)
  assert.deepEqual(run.checkpoint(),point)
  const limit=factory.create({startAt:Number.MAX_SAFE_INTEGER-250})
  limit.feed(start.event)
  limit.advance(250)
  const held=limit.checkpoint()
  assert.throws(()=>limit.pump(),/deadline/)
  assert.deepEqual(limit.checkpoint(),held)
})
