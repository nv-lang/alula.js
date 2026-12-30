import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadVariants} from 'alula/variants'
import {chatTrace,checkChat} from '../scripts/chat-trace.mjs'
import {variantCases,alternateVariants,variantSuites} from '../scripts/variant-cases.mjs'

test('Variants interprets both programs with recovery after every step',async()=>{
  for(const suite of variantSuites()) {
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
  for(const suite of variantSuites()) {
    writeFileSync(tree,JSON.stringify(suite.tree))
    const traces=await chatTrace(suite,loadVariants)
    suite.cases.forEach((scenario,i)=>{
      checkChat(scenario,traces[i])
      scenario.steps.forEach((step,j)=>step.expect=traces[i][j][0])
      compare(scenario)
    })
    if(suite.kind==='timerEffects') {
      for(const [name,field,value] of [
        ['retire unsent','sent',['agent-1','agent-3','agent-4','agent-5','agent-6']],
        ['retire unsent','cancelled',[]],
        ['queued wins 0','outcome','answer:second'],
        ['pump first -1','cancelled',['agent-1']],
        ['retry pump 0','cancelled',['agent-1']],
        ['retry queued 1','sent',['agent-1','agent-2','agent-2']]
      ]) {
        const bad=structuredClone(suite.cases.find(s=>s.name===name))
        bad.steps.at(-1).expect[field]=value
        compare(bad,new RegExp(field+':'))
      }
      continue
    }
    if(suite.kind==='dispatch') {
      const wrong=structuredClone(suite.cases.find(s=>s.name==='start then dispatch'))
      wrong.steps.at(-1).expect.sent.push('agent-1')
      compare(wrong,/sent:/)
      const cancelled=structuredClone(suite.cases.find(s=>s.name==='cancel before send'))
      cancelled.steps.at(-1).expect.cancelled=[]
      compare(cancelled,/cancelled:/)
      continue
    }
    if(suite.kind==='inbox') {
      const wrong=structuredClone(suite.cases.find(s=>s.name==='deadline at position 17'))
      wrong.steps.find(s=>s.do==='pump').expect.queue=[]
      compare(wrong,/queue:/)
      continue
    }
    if(suite.kind==='deadlines') {
      const early=structuredClone(suite.cases.find(s=>s.name==='deadline -1'))
      early.steps.find(s=>s.do==='pump').expect.cancelled=["agent-1"]
      compare(early,/cancelled/)
      const due=structuredClone(suite.cases.find(s=>s.name==='deadline 0'))
      due.steps.find(s=>s.do==='pump').expect.journal=[]
      compare(due,/journal:/)
      continue
    }
    const wrong=suite.cases[0]
    if(suite.kind==='alternate') {
      const bad=structuredClone(wrong)
      bad.steps[1].expect.data.attempts=1
      compare(bad,/attempts/)
    }
    wrong.steps[1].expect.journal=[]
    compare(wrong,/journal:/)
  }
})

test('Variants deadline is inclusive and a delivered answer wins at pump after restart',()=>{
  const factory=loadVariants(variantCases().tree)
  const start=()=>{const r=factory.create({startAt:10});r.feed({kind:'start'});return r}
  const run=start()
  run.advance(4999)
  assert.deepEqual(run.pump().open,['agent-1'])
  run.advance(1)
  const point=run.checkpoint()
  assert.equal(point.profile,'alula/variants/2')
  const bad=structuredClone(point)
  bad.view.now++
  assert.throws(()=>factory.restore(bad),TypeError)
  const timed=factory.restore(point)
  assert.deepEqual(timed.pump().cancelled,['agent-1'])
  assert.deepEqual(factory.restore(timed.checkpoint()).pump().journal,[])
  const answer={kind:'answer',name:'answer',request:'agent-1',input:{case:'Done',fields:{text:'winner'}}}
  run.deliver(answer)
  const saved=run.checkpoint()
  for(const invalid of [()=>run.deliver({...answer,request:'unknown'}),()=>run.advance(-1),()=>run.advance(Number.MAX_SAFE_INTEGER),
    ()=>run.feed({kind:'pump'}),()=>run.advance(1.5)]) {
    assert.throws(invalid,TypeError)
    assert.deepEqual(run.checkpoint(),saved)
  }
  assert.equal(factory.restore(saved).pump().outcome,'answer:winner')
  assert.equal(timed.feed(answer).outcome,'refusal:NoResult')
})

test('Variants stale replies cannot exhaust history, event 4097 fails atomically',()=>{
  const factory=loadVariants(variantCases().tree)
  const run=factory.create()
  const retry=n=>({kind:'answer',name:'answer',request:'agent-'+n,input:{case:'Retry',fields:{}}})
  run.feed({kind:'start'})
  run.feed(retry(1))
  const before=run.checkpoint()
  for(let i=0;i<4100;i++) run.feed(retry(1))
  assert.deepEqual(run.checkpoint(),before)
  assert.throws(()=>run.deliver(retry(1)),TypeError)
  const legacy=structuredClone(before)
  legacy.history.push(retry(1))
  assert.deepEqual(factory.restore(legacy).checkpoint(),before)
  for(let i=2;i<=4095;i++) run.feed(retry(i))
  const saved=run.checkpoint()
  assert.equal(saved.history.length,4096)
  assert.equal(saved.view.data.tries,4095)
  const back=factory.restore(JSON.parse(JSON.stringify(saved)))
  for(const live of [run,back]) {
    const observation=live.snapshot()
    assert.throws(()=>live.feed(retry(4096)),/history limit/)
    assert.deepEqual(live.snapshot(),observation)
    assert.deepEqual(live.checkpoint(),saved)
  }
  saved.history.push(retry(4096))
  assert.throws(()=>factory.restore(saved),/history limit/)
})

test('Variants quantum checks silence after 16 deliveries and restores remaining input',()=>{
  for(const suite of variantSuites().filter(s=>s.kind==='inbox')) {
    const factory=loadVariants(suite.tree)
    for(const n of [15,16,17]) {
      const scenario=suite.cases.find(s=>s.name==='deadline at position '+n)
      const live=factory.create()
      for(const {do:action,event,ms} of scenario.steps) {
        if(action==='pump') break
        if(action==='advance') live.advance(ms)
        else if(action!=='restart') live[action](event)
      }
      const saved=live.checkpoint()
      assert.equal(saved.profile,'alula/variants/3')
      assert.equal(saved.view.inbox.length,n)
      const bad=structuredClone(saved)
      bad.view.inbox.reverse()
      assert.throws(()=>factory.restore(bad),TypeError)
      const back=factory.restore(saved)
      const first=back.pump()
      assert.equal(first.outcome,n===17?'refusal:NoResult':'answer:winner')
      assert.deepEqual(first.queue,n===17?['in answer']:[])
      assert.deepEqual(first.cancelled,n===17?['agent-2']:[])
      const next=factory.restore(back.checkpoint())
      const second=next.pump()
      assert.deepEqual(second.queue,[])
      assert.deepEqual(second.journal,[])
      assert.deepEqual(second.cancelled,first.cancelled)
      assert.equal(next.checkpoint().profile,'alula/variants/3')
    }
  }
})

test('Variants rejects a failed batch atomically and consumes replies in arrival order',()=>{
  const {tree,cases}=alternateVariants()
  const factory=loadVariants(tree)
  const [start,again,,complete]=cases[0].steps
  const done={...complete.event,request:'agent-1'}
  for(const first of [again.event,done]) {
    const run=factory.create()
    run.feed(start.event)
    run.deliver(first)
    run.deliver(first===done?again.event:done)
    const result=run.pump()
    assert.equal(result.outcome,first===done?'answer:yes':'none')
    assert.equal(result.data.attempts,2)
    assert.equal(result.journal.length,1)
  }
  const run=factory.create({startAt:Number.MAX_SAFE_INTEGER-250})
  run.feed(start.event)
  run.deliver(again.event)
  run.deliver(done)
  run.advance(1)
  const saved=run.checkpoint()
  assert.throws(()=>run.pump(),/deadline/)
  assert.deepEqual(run.checkpoint(),saved)
})

test('Variants restore prunes only obsolete sends and preserves the request sequence',()=>{
  const {tree,cases}=alternateVariants()
  const factory=loadVariants(tree)
  const [start,again]=cases[0].steps
  const run=factory.create()
  assert.throws(()=>run.dispatch(),TypeError)
  run.accept(start.event)
  assert.deepEqual(run.accept(again.event).queue,['send agent-1','send agent-2'])
  const saved=run.checkpoint()
  assert.deepEqual(run.dispatch().sent,['agent-1','agent-2'])
  const recovered=factory.restore(saved)
  assert.deepEqual(recovered.snapshot().queue,['send agent-2'])
  const pruned=recovered.checkpoint()
  assert.deepEqual(pruned.recoveries,[2])
  assert.deepEqual(factory.restore(pruned).checkpoint(),pruned)
  assert.deepEqual(recovered.dispatch().sent,['agent-2'])
  const after=recovered.checkpoint()
  assert.deepEqual(factory.restore(after).dispatch().sent,['agent-2'])
  recovered.accept({...again.event,request:'agent-2'})
  assert.equal(recovered.pending().id,'agent-3')
  for(const change of [p=>p.recoveries.pop(),p=>p.recoveries.push(2),
    p=>p.view.sent.push('agent-2'),p=>p.profile='alula/variants/3']) {
    const bad=structuredClone(after)
    change(bad)
    assert.throws(()=>factory.restore(bad),TypeError)
  }
})

test('Variants dispatch drains local effects once across restart and preserves pending work on errors',()=>{
  const factory=loadVariants(variantCases().tree)
  const live=factory.create()
  live.accept({kind:'start'})
  const saved=live.checkpoint()
  assert.throws(()=>live.accept({kind:'dispatch'}),TypeError)
  assert.deepEqual(live.checkpoint(),saved)
  const cancel={kind:'timeout',name:'timeout',request:'agent-1'}
  assert.deepEqual(live.accept(cancel).queue,['send agent-1','cancel agent-1'])
  const back=factory.restore(live.checkpoint())
  assert.deepEqual(back.snapshot().queue,['cancel agent-1'])
  for(const run of [live,back]) {
    const result=run.dispatch()
    assert.deepEqual(result.sent,[])
    assert.deepEqual(result.cancelled,['agent-1'])
    const held=run.checkpoint()
    assert.deepEqual(run.dispatch(),result)
    assert.deepEqual(run.checkpoint(),held)
    assert.deepEqual(factory.restore(held).dispatch(),result)
  }
})

test('Variants late deliveries after a restored timeout cannot change receipts',()=>{
  for(const {tree,cases} of [variantCases(),alternateVariants()]) {
    const factory=loadVariants(tree)
    const run=factory.create({startAt:1000})
    run.accept({kind:'start'})
    run.dispatch()
    run.advance(run.pending().deadline-1000)
    run.pump()
    const closed=factory.restore(JSON.parse(JSON.stringify(run.checkpoint())))
    const saved=closed.checkpoint()
    assert.deepEqual(closed.snapshot().cancelled,['agent-1'])
    const reply=cases[0].steps[1].event
    assert.equal(reply.request,'agent-1')
    for(let i=0;i<2;i++) {
      assert.throws(()=>closed.deliver(reply),TypeError)
      assert.deepEqual(closed.checkpoint(),saved)
    }
  }
})
