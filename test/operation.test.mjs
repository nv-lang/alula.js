import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {loadOperation} from 'alula/operation'
import {load,loadDecision} from 'alula'
import {loadSession} from 'alula/session'
import {loadLocal} from 'alula/local'

const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)))
const calc=()=>read('operations/calc.alula.json')
const router=()=>read('router/router.alula.json')
const start=(start=0,label='abc')=>({kind:'start',input:{start,label}})
const run=(tree,options={})=>loadOperation(tree).create({startAt:1000,...options}).feed(start())

test('all upstream Router steps including ordered duplicate notes',()=>{
  const files=readdirSync(new URL('router/tests/',import.meta.url))
  assert.equal(files.length,4)
  for(const file of files) {
    const scenario=read('router/tests/'+file)
    const machine=loadOperation(router()).create({startAt:scenario.start_at})
    for(const {event,expect} of scenario.steps) {
      const actual=machine.feed(event)
      for(const [key,value] of Object.entries(expect))
        if(key==='data') for(const [k,v] of Object.entries(value)) assert.deepEqual(actual.data[k],v)
        else assert.deepEqual(actual[key],value)
    }
  }
  for(const name of ['A','B']) for(const size of [9,10,99,100]) {
    const mode={$variant:'Mode',name}
    const step=loadOperation(router()).create().feed({kind:'start',input:{mode,size}})
    assert.equal(step.outcome,size>=100?'refusal:NoResult':'answer:'+(name==='A'?'alpha':'beta')+(size<10?':small':':large'))
  }
})

test('parameter bounds, isolated collections, snapshots and terminal replay',()=>{
  const tree=calc(), factory=loadOperation(tree)
  tree.states.length=0
  for(const params of [{'calc.step':0},{STEP:1},{'calc.step':2**53},{'calc.step':1n<<63n}])
    assert.throws(()=>factory.create({params}),TypeError)
  const machine=factory.create({params:{'calc.step':1},startAt:9})
  const step=machine.feed(start())
  assert.deepEqual(step.data,{count:4,began:9,label:'abc',log:['up','up'],table:{k:4},stop:'done'})
  step.data.table.k=7
  step.data.log.pop()
  step.journal[0].params.label='bad'
  assert.equal(machine.snapshot().data.table.k,4)
  assert.equal(machine.snapshot().journal[0].params.label,'abc')
  assert.deepEqual(machine.feed(start()).journal,[])
  assert.deepEqual(factory.create().feed(start()).data.log,['up'])
})

test('signed arithmetic faults, exact large answers, truncating division and remainder',()=>{
  for(const [op,rhs,expected] of [['/',0,'division_by_zero'],['%',0,'division_by_zero'],['*',1n<<62n,'overflow'],
    ['+',9223372036854775807n,'overflow'],['-',5,'bound_violation']]) {
    const tree=calc()
    Object.assign(tree.definitions[0].body,{op,right:{op:'lit',value:rhs}})
    const step=run(tree)
    assert.equal(step.outcome,'refusal:NoResult')
    assert.deepEqual(step.journal[1],{code:'machine_error',params:{reason:expected}})
    assert.equal(step.journal[2].params.data,'count=0; label=abc; began=1000; log=[]; table={}; stop=')
  }
  for(const [op,n] of [['/',-2],['%',-1]]) {
    const tree=calc()
    tree.ends.rows[0].answer.value={op,left:{op:'lit',value:-7},right:{op:'lit',value:3}}
    tree.states[3].reads=[]
    assert.equal(run(tree).outcome,'answer:'+n)
  }
  const exact=run(calc(),{params:{'calc.step':(1n<<62n)-1n}})
  assert.equal(exact.data.count,9223372036854775806n)
  assert.equal(exact.outcome,'answer:9223372036854775806')
})

test('loop defect rolls back pending actions and data',()=>{
  const tree=calc()
  tree.definitions[0].body.right.value=0
  const step=run(tree)
  assert.equal(step.state,'Start')
  assert.deepEqual(step.data,{count:null,label:null,began:0,log:[],table:{},stop:''})
  assert.deepEqual(step.journal,[{code:'machine_defect',params:{kind:'chain_too_long',message:'more than 1000 transitions in one step'}}])
})

test('invalid input, invariant and data-only checks',()=>{
  const factory=loadOperation(calc())
  for(const [input,params] of [[{}, {reason:'missing',field:'start'}],[null,{reason:'json'}],
    [start(-1).input,{reason:'type',field:'start'}],[start(101).input,{reason:'invariant',index:'0'}]]) {
    const step=factory.create().feed({kind:'start',input})
    assert.equal(step.outcome,'refusal:NoResult')
    assert.deepEqual(step.journal,[{code:'input_rejected',params}])
  }
  assert.throws(()=>factory.create().feed(start(2**53)),TypeError)
  assert.throws(()=>factory.create().feed({get kind(){assert.fail()}}),TypeError)
})

test('dictionary keys remain data and length sees earlier writes',()=>{
  const tree=calc()
  tree.states[2].rows[0].actions[2].target.path[0].key.value='__proto__'
  tree.states[3].reads=['table','log']
  const length=name=>({op:'call',fn:'length',args:[{op:'name',name}]})
  tree.ends.rows[0].answer.value={op:'+',left:length('table'),right:length('log')}
  const step=run(tree)
  assert.equal(step.outcome,'answer:2')
  assert.deepEqual(step.data.table,{['__proto__']:4})
})

test('static rejection even on untaken branches and isolation of old loaders',()=>{
  for(const tree of [calc(),router()]) for(const loader of [load,loadDecision,loadSession,loadLocal])
    assert.throws(()=>loader(tree),TypeError)
  for(const mutate of [
    t=>delete t.alula_version,t=>t.alula_version='0.39',t=>t.states[1].reads=[],
    t=>t.states[2].rows[0].actions[1].value.value=true,t=>t.states[2].rows[0].to='Unknown',
    t=>t.states[2].rows[0].actions.push({do:'tool'}),t=>t.definitions[0].body.op='**',
    t=>t.states[1].rows.reverse(),t=>t.states[4].entry.push({do:'journal_all'}),
    t=>t.states[0].rows[0].event.kind='timer',t=>t.data[3].initial.expr.items.push(1)
  ]) {
    const tree=calc()
    mutate(tree)
    assert.throws(()=>loadOperation(tree),/Unsupported Alula/)
  }
  const tree=router()
  tree.states[0].rows.pop()
  assert.throws(()=>loadOperation(tree),/incomplete fork/)
})
