import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNested} from 'alula/nested'
import {nestedCases,nestedTrace,checkNested,nativeNested} from '../scripts/nested-cases.mjs'
const cli=process.env.ALULA_CLI_038

test('Nested preserves both machines on every JSON round trip',async()=>{
  for(const changed of [false,true]) {
    const suite=nestedCases(changed)
    assert.equal(suite.cases.length,21)
    const traces=await nestedTrace(suite,loadNested)
    assert.equal(traces.flat().length,90)
    checkNested(suite,traces)
  }
})

test('Nested compares full parent and child observations with native folder execution',{skip:!cli},async()=>{
  for(const changed of [false,true]) {
    const suite=nestedCases(changed)
    const cases=checkNested(suite,await nestedTrace(suite,loadNested))
    nativeNested(cli,suite,cases)
    const ok=cases.find(s=>s.name.startsWith('a call: the nested machine is started'))
    ok.steps[1].also.parent.queue=[]
    nativeNested(cli,suite,[ok],/queue:/)
    const retry=cases.find(s=>s.name.startsWith('a call: the parent restarts in the middle'))
    retry.steps[2].also['callee-1'].sent.push('agent-2')
    nativeNested(cli,suite,[retry],/sent:/)
  }
})

test('Nested rejects other contracts, altered history and foreign pairs',async()=>{
  const {pair}=nestedCases()
  for(const change of [p=>p.child.alula_version='0.39',p=>p.parent.parties[0].nested='other',
    p=>p.child.types.records[0].fields.pop(),p=>p.parent.common_events[0].actions.pop(),
    p=>p.child.params[0].default.value=-1,p=>p.child.ends.rows[0].answer.value.fields.score={op:'name',name:'missing'}]) {
    const bad=structuredClone(pair)
    change(bad)
    await assert.rejects(loadNested(bad),TypeError)
  }
  const f=await loadNested(pair),m=f.create()
  m.step({do:'feed',event:{kind:'start',request:'root',input:{task:'x'}}})
  const point=m.checkpoint()
  const other=await loadNested(nestedCases(true).pair)
  assert.throws(()=>other.restore(point),TypeError)
  point.view['callee-1'].open=[]
  assert.throws(()=>f.restore(point),TypeError)
})

test('Nested rejects malformed responses atomically and preserves a pending send',async()=>{
  const f=await loadNested(nestedCases().pair),m=f.create()
  m.step({do:'accept',event:{kind:'start',request:'root',input:{task:'x'}}})
  const before=m.checkpoint()
  for(const bad of [{do:'feed',on:'callee-1',event:{}},{do:'deliver',event:{kind:'answer',request:'callee-1',input:'{}'}},
    {get do(){assert.fail()}},{do:'dispatch',on:'other'}]) {
    assert.throws(()=>m.step(bad),TypeError)
    assert.deepEqual(m.checkpoint(),before)
  }
  const back=f.restore(before)
  back.step({do:'dispatch'})
  assert.deepEqual(back.step({do:'dispatch'})['callee-1'].sent,['agent-1'])
})
