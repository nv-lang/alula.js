import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loadLocal} from 'alula/local'
import {load,loadDecision} from 'alula'
import {loadSession} from 'alula/session'
import {assertContract} from 'alula/contract'
import flags from './admission/fixtures-038/flags.json' with {type:'json'}
import access from './local/access.alula.json' with {type:'json'}
import move from './native-session/fixtures/038/move.json' with {type:'json'}
import note from './native-session/fixtures/038/note.json' with {type:'json'}

const copy = obj => JSON.parse(JSON.stringify(obj))
const member = {valid:true,mode:{$variant:'Role',name:'Member'},note:'review'}
const edit = (original,fn) => {
  const value = copy(original)
  fn(value)
  assert.notDeepEqual(value,original)
  return value
}

test('local explicitly opts in without widening other loaders',()=>{
  for (const loadTree of [load,loadDecision,loadSession]) assert.throws(()=>loadTree(flags),TypeError)
  const factory = loadLocal(flags)
  const contract = factory.describe()
  assert.equal(contract.profile,'alula/local/1')
  assert.equal(contract.alula_version,'0.38')
  assert.ok(Object.isFrozen(contract.types.variants[0].cases))
  assert.equal(assertContract(factory,contract),factory)
  for (const mutate of [v=>v.profile='alula/session/1',v=>v.data[0].type='str',
    v=>v.types.variants[0].cases.pop(),v=>v.states[1].kind='appeal'])
    assert.throws(()=>assertContract(factory,edit(contract,mutate)),TypeError)
})

test('all flag combinations including a restart between observations',()=>{
  const factory = loadLocal(flags)
  for (const [work,slot,expected,row] of [[false,false,'Idle',1],[false,true,'Idle',1],
    [true,false,'Defer',2],[true,true,'Reserve',3]]) {
    let run = factory.create()
    if (work) run.transition('work_waiting')
    run = factory.resume(copy(run.checkpoint()))
    if (slot) run.transition('slot_available')
    const result = run.transition('decide')
    assert.deepEqual(result.path,[{state:'Collect',row:3},{state:'Choose',row}])
    assert.deepEqual(result.snapshot.answer,{$variant:'Plan',name:expected})
    assert.equal(run.transition('work_waiting').status,'ignored')
    assert.deepEqual(factory.resume(copy(run.checkpoint())).snapshot(),result.snapshot)
  }
})

test('select the first true row and evaluate multiple immediate forks',()=>{
  for (const valid of [false,true]) for (const name of ['Guest','Member']) for (const note of ['','🪶']) {
    const run=loadLocal(access).create()
    const result=run.transition('set',{valid,mode:{$variant:'Role',name,fields:{}},note})
    assert.equal(result.status,'applied')
    assert.equal(result.snapshot.state,'Draft')
    const done=run.transition('submit')
    const approved=valid && name==='Member'
    assert.deepEqual(done.snapshot.answer,{$variant:'Result',name:approved?'Approve':note?'Review':'Deny'})
    assert.equal(done.path.length,approved || (valid && !note)?2:3)
  }
})

test('Move and Note agree with string sessions and reject foreign checkpoints',()=>{
  for (const [tree,first,key] of [[move,'drop','card'],[note,'edit','text']]) {
    const local=loadLocal(tree), original=loadSession(tree)
    let a=local.create()
    const b=original.create()
    for (const [event,value] of [['confirm'],[first,'7'],...(tree===note?[['send']]:[]),['confirm']]) {
      const result=a.transition(event,value===undefined?{}:{[key]:value})
      const prior=b.transition(event,value)
      assert.equal(result.status,prior.status)
      assert.deepEqual(result.snapshot,prior.snapshot)
      assert.throws(()=>original.resume(a.checkpoint()),TypeError)
      assert.throws(()=>local.resume(b.checkpoint()),TypeError)
      a=local.resume(copy(a.checkpoint()))
    }
  }
})

test('invalid input and accessors cannot change a session',()=>{
  const run=loadLocal(access).create()
  const before=run.checkpoint()
  let reads=0
  for (const input of [null,{},[],{...member,other:1},{...member,valid:1},{...member,note:false},
    {...member,mode:'Member'},{...member,mode:{$variant:'Role',name:'Unknown'}},
    {...member,get mode(){reads++;return member.mode}}]) {
    assert.throws(()=>run.transition('set',input),TypeError)
    assert.deepEqual(run.checkpoint(),before)
  }
  assert.equal(reads,0)
  assert.throws(()=>run.transition('unknown'),TypeError)
  assert.throws(()=>run.transition('submit',member),TypeError)
})

test('checkpoint identity, typed data, stable cursors and value isolation',()=>{
  const tree=copy(access)
  const factory=loadLocal(tree)
  const run=factory.create()
  const fields=copy(member)
  run.transition('set',fields)
  const saved=run.checkpoint()
  fields.mode.name='Guest'
  run.snapshot().data.role.name='Guest'
  tree.states.length=0
  assert.deepEqual(run.checkpoint(),saved)
  for (const mutate of [v=>v.state='Verify',v=>v.profile='alula/session/1',v=>v.data.role.name='Other',
    v=>v.data.verified='true',v=>delete v.data.reason,v=>v.data.extra=false,v=>v.tree+=' '])
    assert.throws(()=>factory.resume(edit(saved,mutate)),TypeError)
  assert.throws(()=>loadLocal({...access,revision:2}).resume(saved),TypeError)
  const restored=loadLocal(Object.fromEntries(Object.entries(access).reverse())).resume(saved)
  saved.data.role.name='Guest'
  assert.equal(restored.transition('submit').snapshot.answer.name,'Approve')
  assert.equal(factory.create().snapshot().data.role.name,'Guest')
})

test('reject malformed or unsupported rows even on untaken branches',()=>{
  for (const mutate of [v=>delete v.alula_version,v=>v.alula_version='0.39',v=>v.alula_version=0.38,
    v=>v.types.variants[0].cases.push({name:'Guest'}),v=>v.data[0].type='int',
    v=>v.states[1].rows[0].cond.left.op='call',v=>v.states[2].rows[0].cond.right.value=true,
    v=>v.states[2].rows[1].else=false,v=>v.states[2].rows[0].n=2,v=>v.states[1].reads.pop(),
    v=>v.states[1].rows[0].to='unknown',v=>v.states[0].rows[0].event.bind.mode='ok',
    v=>v.states[0].rows[0].actions[0].target='role',v=>v.states[0].rows[0].actions[0].do='send',
    v=>v.ends.rows[1].answer.value.name='Unknown',v=>v.states[0].kind='operation'])
    assert.throws(()=>loadLocal(edit(access,mutate)),TypeError)
})

test('reject an automatic cycle even when all ends remain reachable',()=>{
  const cycle=edit(access,v=>v.states[2].rows[0].to='Check')
  assert.throws(()=>loadLocal(cycle),/automatic cycle/)
  const invalid=edit(flags,v=>v.states[1].rows[0].to='@same')
  assert.throws(()=>loadLocal(invalid),TypeError)
})

import ledger from './local/ledger.alula.json' with {type:'json'}
import balance from './local/balance.alula.json' with {type:'json'}
import {integerCases,replayIntegers} from '../scripts/local-integers.mjs'

test('local integers replay generated inputs and terminal records',async()=>{
  assert.deepEqual(await replayIntegers({trees:{ledger,balance},cases:integerCases()},loadLocal),
    {cases:170,steps:1020,restarts:340,terminal:170,refused:5})
})

test('local integers reject malformed code and preserve version boundaries',()=>{
  for(const change of [t=>t.alula_version='0.39',t=>t.data[0].initial.expr.value=1.5,
    t=>t.ends.rows[0].answer.value.right={op:'lit',value:false},
    t=>t.ends.rows[0].answer.value.extra=true,t=>t.states[1].rows[1].cond.op='*'])
    assert.throws(()=>loadLocal(edit(ledger,change)),TypeError)
  for(const loader of [load,loadDecision,loadSession]) assert.throws(()=>loader(ledger),TypeError)
})

test('local integers reject unsafe intermediates before cancellation',()=>{
  const run=loadLocal(balance).create()
  run.transition('add',{amount:-(2**51),scale:1})
  const saved=run.checkpoint()
  assert.throws(()=>run.transition('add',{amount:2**52,scale:2}),TypeError)
  assert.deepEqual(run.checkpoint(),saved)
})

test('local integers reject failing answers without moving the cursor',()=>{
  for(const op of ['/','%','+']){
    const tree=edit(ledger,t=>t.ends.rows[2].answer.value={op,left:{op:'lit',value:Number.MAX_SAFE_INTEGER},
      right:{op:'lit',value:op==='+'?1:0}})
    const machine=loadLocal(tree)
    const run=machine.create()
    run.transition('add',{amount:4,scale:0})
    const saved=run.checkpoint()
    assert.throws(()=>run.transition('finish'),TypeError)
    assert.deepEqual(run.checkpoint(),saved)
    assert.throws(()=>machine.resume({...saved,state:'Empty'}),TypeError)
    run.transition('add',{amount:1,scale:2})
    assert.equal(run.transition('finish').snapshot.answer,2)
  }
})

test('local integers preserve signed boundaries and reject foreign records',()=>{
  const machine=loadLocal(ledger)
  for(const amount of [Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER]){
    const run=machine.create()
    run.transition('add',{amount,scale:-3})
    const saved=run.checkpoint()
    assert.throws(()=>loadLocal(balance).resume(saved),TypeError)
    assert.throws(()=>machine.resume(edit(saved,t=>t.data.total=2**53)),TypeError)
    const result=machine.resume(copy(saved)).transition('finish').snapshot
    assert.equal(result.answer,Number(amount<0?BigInt(amount)%-3n:BigInt(amount)/-3n))
  }
})

test('local integers check ordering and short circuit invalid right operands',()=>{
  for(const op of ['>','>=','<','<=']){
    const tree=copy(balance)
    tree.states[1].rows[0].cond.right.op=op
    const run=loadLocal(tree).create()
    run.transition('add',{amount:0,scale:0})
    assert.equal(run.transition('finish').snapshot.answer,0)
    const active=loadLocal(tree).create()
    active.transition('add',{amount:-2,scale:2})
    assert.equal(active.transition('finish').snapshot.answer,op.length===2?2:5)
  }
})

import scores from './local/scores.alula.json' with {type:'json'}
import labels from './local/labels.alula.json' with {type:'json'}
import switches from './local/switches.alula.json' with {type:'json'}
import {vectorCases,replayVectors} from '../scripts/local-vectors.mjs'

test('local lists replay all three primitive types',async()=>{
  assert.deepEqual(await replayVectors({trees:{scores,labels,switches},cases:vectorCases()},loadLocal),
    {cases:108,steps:648,restarts:216,terminal:108,refused:15})
})

test('list inputs, returned data, terminal answers and checkpoints have separate ownership',()=>{
  const machine=loadLocal(labels)
  const run=machine.create()
  const values=['b','a']
  run.transition('add',{values})
  values.reverse()
  const saved=run.checkpoint()
  const resumed=machine.resume(saved)
  saved.data.items.length=0
  for(const instance of [run,resumed]){
    const {snapshot}=instance.transition('finish')
    snapshot.answer.push('changed')
    snapshot.data.items.reverse()
    assert.deepEqual(instance.snapshot(),{state:'Credit',data:{items:['b','a']},answer:['b','a']})
  }
  assert.deepEqual(machine.create().snapshot().data.items,[])
})

test('list checkpoints reject foreign trees and malformed values',()=>{
  const machine=loadLocal(scores)
  const saved=machine.create().checkpoint()
  assert.throws(()=>loadLocal(labels).resume(saved),TypeError)
  for(const items of [[false],[1.5],[[]],[2**53],new Array(2),[null]])
    assert.throws(()=>machine.resume({...saved,data:{items}}),TypeError)
})

test('list expressions check empty answers, mixed types, arity and calls in unreachable branches',()=>{
  for(const mutate of [
    t=>t.ends.rows[0].answer.value.items=[],
    t=>t.ends.rows[0].answer.value.items[1]={op:'lit',value:true},
    t=>t.ends.rows[0].answer.value.items[0].args.pop(),
    t=>t.ends.rows[0].answer.value.items[0].fn='other',
    t=>t.states[1].rows[1].cond.left.args[0]={op:'lit',value:'text'},
    t=>t.states[0].rows[0].actions[0].value.op='*',
    t=>t.parties[0].signals[0].fields[0].type='[]str',
    t=>t.data[0].type='[][]int'
  ]) assert.throws(()=>loadLocal(edit(scores,mutate)),TypeError)
})

test('list growth stops atomically at the local size limit',()=>{
  const run=loadLocal(scores).create()
  run.transition('add',{values:Array(65536).fill(1)})
  const before=run.checkpoint()
  assert.throws(()=>run.transition('add',{values:[2]}),/list size/)
  assert.deepEqual(run.checkpoint(),before)
  assert.deepEqual(run.transition('finish').snapshot.answer,[5,65534])
})

test('local lists require named fields and retain strict version and profile boundaries',()=>{
  for(const loader of [load,loadDecision,loadSession]) assert.throws(()=>loader(scores),TypeError)
  assert.throws(()=>loadLocal({...scores,alula_version:'0.39'}),TypeError)
  const run=loadLocal(scores).create()
  assert.throws(()=>run.transition('add',[1,2]),TypeError)
  assert.deepEqual(run.transition('finish').snapshot.answer,[])
})

import {callbackCases} from '../scripts/local-callbacks.mjs'
import totals from './local/totals.alula.json' with {type:'json'}
import tokens from './local/tokens.alula.json' with {type:'json'}
import poll from './local/poll.alula.json' with {type:'json'}

const foldOf=t=>t.ends.rows[1].answer.value.items[0].args[2]

test('callbacks replay typed histories with ordered folds and two restarts',async()=>{
  assert.deepEqual(await replayVectors({trees:{totals,tokens,poll},cases:callbackCases()},loadLocal),
    {cases:108,steps:648,restarts:216,terminal:108,refused:15})
})

test('callback bodies and bindings are validated before the first event',()=>{
  for(const change of [
    t=>foldOf(t).params=['s','s'],
    t=>foldOf(t).params=['items','v'],
    t=>foldOf(t).params.pop(),
    t=>foldOf(t).body={op:'lit',value:false},
    t=>foldOf(t).body=t.ends.rows[1].answer.value.items[1],
    t=>t.ends.rows[0].answer.value.fn='other',
    t=>t.states[1].rows[1].cond.args[1].body={op:'lit',value:1},
    t=>t.states[1].rows[1].cond.args[1].body={op:'==',left:{op:'name',name:'items'},right:{op:'name',name:'items'}}
  ]) assert.throws(()=>loadLocal(edit(totals,change)),TypeError)
})

test('an overflowing fold leaves the draft usable',()=>{
  const run=loadLocal(totals).create()
  run.transition('add',{values:[Number.MAX_SAFE_INTEGER]})
  const before=run.checkpoint()
  assert.throws(()=>run.transition('finish'),/local integer/)
  assert.deepEqual(run.checkpoint(),before)
  run.transition('add',{values:[-1]})
  assert.deepEqual(run.transition('finish').snapshot.answer,[1])
})

test('any and all stop at the decisive element',()=>{
  for(const fn of ['any','all']){
    const machine=loadLocal(edit(totals,t=>{
      const cond=t.states[1].rows[1].cond
      cond.fn=fn
      cond.args[1].body={op:fn==='any'?'>':'<',left:{op:'/',left:{op:'lit',value:1},
        right:{op:'name',name:'v'}},right:{op:'lit',value:0}}
    }))
    for(const values of [[1,0],[0,1]]){
      const run=machine.create()
      run.transition('add',{values})
      if(values[0]) assert.equal(run.transition('finish').snapshot.state,fn==='any'?'Debit':'Credit')
      else assert.throws(()=>run.transition('finish'),/zero divisor/)
    }
  }
})

test('fold captures the outer list across restart without leaking bindings',()=>{
  const machine=loadLocal(edit(totals,t=>{
    foldOf(t).body={op:'+',left:{op:'name',name:'s'},right:{op:'call',fn:'length',args:[{op:'name',name:'items'}]}}
  }))
  const run=machine.create()
  run.transition('add',{values:[3,2]})
  const saved=run.checkpoint()
  assert.throws(()=>loadLocal(totals).resume(saved),TypeError)
  const {snapshot}=machine.resume(saved).transition('finish')
  assert.deepEqual(snapshot.data,{items:[3,2]})
  assert.deepEqual(snapshot.answer,[11,2])
})

test('empty inputs preserve the seed, any is false and all is true',()=>{
  for(const tree of [totals,poll]){
    const machine=loadLocal(edit(tree,t=>t.states[1].rows[0].cond.right.value=-1))
    const {snapshot}=machine.create().transition('finish')
    assert.equal(snapshot.state,tree===totals?'Credit':'Debit')
    assert.deepEqual(snapshot.answer,tree===totals?[7,0]:[0])
  }
})

import {rangeCases} from '../scripts/local-ranges.mjs'
import windowTree from './local/window.alula.json' with {type:'json'}
import fence from './local/fence.alula.json' with {type:'json'}
import offsets from './local/offsets.alula.json' with {type:'json'}

test('range histories restore both inputs and the terminal answer',async()=>{
  assert.deepEqual(await replayVectors({trees:{window:windowTree,fence,offsets},cases:rangeCases()},loadLocal),
    {cases:108,steps:648,restarts:216,terminal:108,refused:15})
})

function rangeDraft(tree,value){
  const machine=loadLocal(tree)
  const run=machine.create()
  run.transition('add',{values:[value]})
  return machine.resume(JSON.parse(JSON.stringify(run.checkpoint())))
}

test('the native range budget includes exactly ten thousand elements',()=>{
  for(const [tree,value,first,last] of [[windowTree,-9997,-9997,2],[fence,9997,-2,9997]]){
    const {snapshot:{answer}}=rangeDraft(tree,value).transition('finish')
    assert.equal(answer.length,10000)
    assert.equal(answer[0],first)
    assert.equal(answer.at(-1),last)
  }
})

test('range allocation fails atomically and the bounds can be corrected',()=>{
  for(const [tree,value] of [[windowTree,-9998],[fence,9998],[windowTree,Number.MIN_SAFE_INTEGER]]){
    const run=rangeDraft(tree,value)
    const saved=run.checkpoint()
    assert.throws(()=>run.transition('finish'),/range size/)
    assert.deepEqual(run.checkpoint(),saved)
    run.transition('add',{values:[-value]})
    assert.deepEqual(run.transition('finish').snapshot.answer,tree===fence?[-2,-1,0]:[0,1,2])
  }
})

test('inclusive upper bound addition cannot round past the safe integer limit',()=>{
  const run=rangeDraft(fence,Number.MAX_SAFE_INTEGER)
  const before=run.checkpoint()
  assert.throws(()=>run.transition('finish'),/local integer/)
  assert.deepEqual(run.checkpoint(),before)
})

test('range endpoints stay exact near both safe integer limits',()=>{
  const m=Number.MAX_SAFE_INTEGER
  for(const [lo,hi,expected] of [[m,-m,[]],[-m,-m+2,[-m,-m+1]],[m-2,m,[m-2,m-1]]]){
    const tree=edit(windowTree,t=>t.ends.rows[lo<0?0:1].answer.value.args[1]={op:'lit',value:hi})
    assert.deepEqual(rangeDraft(tree,lo).transition('finish').snapshot.answer,expected)
  }
})

test('range arguments are checked even on untaken branches and inside lambdas',()=>{
  for(const args of [[],[{op:'lit',value:1}], [true,1].map(value=>({op:'lit',value})),
    [1,'2'].map(value=>({op:'lit',value}))])
    assert.throws(()=>loadLocal(edit(windowTree,t=>t.ends.rows[0].answer.value.args=args)),TypeError)
  assert.throws(()=>loadLocal(edit(totals,t=>{
    foldOf(t).body={op:'call',fn:'length',args:[windowTree.ends.rows[0].answer.value]}
  })),/callback range/)
})
