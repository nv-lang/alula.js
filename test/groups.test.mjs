import test from 'node:test'
import assert from 'node:assert/strict'
import {loadNested} from 'alula/nested'
import {groupCases,nestedTrace,checkNested,nativeNested} from '../scripts/nested-cases.mjs'
const cli=process.env.ALULA_CLI_038

for(const name of ['fan','batch']) {
  test(name+' restores parent and children after each step',async()=>{
    for(const changed of [false,true]) {
      const suite=groupCases(name,changed)
      checkNested(suite,await nestedTrace(suite,loadNested))
    }
  })
  test(name+' compares both queues and all children with CLI',{skip:!cli},async()=>{
    for(const changed of [false,true]) {
      const suite=groupCases(name,changed)
      const cases=checkNested(suite,await nestedTrace(suite,loadNested))
      nativeNested(cli,suite,cases)
      const mixed=cases.at(-2)
      mixed.steps[5].expect.queue.pop()
      nativeNested(cli,suite,[mixed],/queue:/)
      const wrong=cases.at(-1)
      wrong.steps[3].expect.cancelled=[]
      nativeNested(cli,suite,[wrong],/cancelled:/)
    }
  })
}

test('Group limits, duplicate members and malformed trees fail before dispatch',async()=>{
  const {pair}=groupCases('fan')
  const factory=await loadNested(pair)
  for(const value of [0,-1,'1',null]) assert.throws(()=>factory.create({params:{'проект.предел':value}}),TypeError)
  const m=factory.create()
  for(const order of [['a','a'],['a',''],[1]]) {
    assert.throws(()=>m.step({do:'feed',event:{kind:'start',request:'r',input:{order}}}),TypeError)
    assert.deepEqual(m.snapshot(),{})
  }
  for(const mutate of [p=>p.parent.parties[0].nested='wrong',p=>p.parent.states[1].set.name='lost',
    p=>p.parent.params[0].default.value=0,p=>p.parent.states[2].rows[0].cond.op='>']) {
    const bad=structuredClone(pair)
    mutate(bad)
    await assert.rejects(loadNested(bad),TypeError)
  }
})

test('Group checkpoint rejects dropped queues, changed child state and another program',async()=>{
  const suite=groupCases('fan')
  const f=await loadNested(suite.pair),m=f.create()
  for(const {expect,also,...cmd} of suite.cases.at(-2).steps.slice(0,6)) m.step(cmd)
  const cp=m.checkpoint()
  for(const mutate of [p=>p.view.parent.queue.shift(),p=>p.view.parent.queue.pop(),
    p=>p.view['b-1'].state='Ask',p=>p.history.pop()]) {
    const bad=structuredClone(cp)
    mutate(bad)
    assert.throws(()=>f.restore(bad),TypeError)
  }
  for(const other of [groupCases('fan',true),groupCases('batch')]) {
    const factory=await loadNested(other.pair)
    assert.throws(()=>factory.restore(cp),TypeError)
  }
})
