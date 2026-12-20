import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadDecision,load} from 'alula'
import {loadSession} from 'alula/session'
import {assertContract} from 'alula/contract'

const read = name=>JSON.parse(readFileSync(new URL('../fixtures/'+name+'.json',import.meta.url)))
const task = ()=>read('kanban/task')
const move = ()=>read('move/move')
const cases = words=>words.split(' ').map(name=>({name}))
const decision = ()=>({
  profile:'alula/decision/1',machine:'Task',revision:1,alula_version:'0.34',
  input:{fields:[{name:'input_event',type:'InputEvent'},{name:'phase',type:'Phase'}]},
  types:{variants:[
    {name:'Decision',cases:cases('Done Todo InProgress Deny')},
    {name:'Phase',cases:cases('Done InProgress Todo')},
    {name:'InputEvent',cases:cases('Start Complete Return Reopen')}
  ]},
  ends:{result:'Decision'}
})
const expectedSession = ()=>({
  profile:'alula/session/1',machine:'Move',revision:1,alula_version:'0.34',
  initial:'Ready',ends:{result:'str'},
  states:[{name:'Waiting',kind:'appeal'},{name:'Ready',kind:'appeal'},{name:'Applied',kind:'end'}],
  parties:[
    {name:'reviewer',id:'reviewer',kind:'human',signals:[{name:'cancel',fields:[]},{name:'confirm',fields:[]}]},
    {name:'ui',id:'ui',kind:'free_input',signals:[{name:'drop',fields:[{name:'card',type:'str'}]}]}
  ]
})
const decisionApi=loadDecision(task()),factory=loadSession(move())

function rejects(loaded,wanted,path) {
  assert.throws(()=>assertContract(loaded,wanted),
    error=>error instanceof TypeError && error.message.includes(path),'Expected a TypeError at '+path)
}

test('public contracts accept shuffled named sets and return the trusted loader output unchanged',()=>{
  const input=decision()
  const before=structuredClone(input)
  const decide=assertContract(decisionApi,Object.freeze(input))
  assert.equal(decide,decisionApi)
  assert.deepEqual(input,before)
  assert.equal(decide({phase:'Todo',input_event:'Start'}).name,'InProgress')
  assert.equal(assertContract(factory,expectedSession()),factory)
  const run=factory.create()
  run.feed('drop','keep')
  for(const api of [decide,factory]) assert.equal(assertContract(api,api.describe()),api)
  assert.equal(run.feed('confirm').answer,'keep')
  for(const invalid of [run,load(task()),task(),null,{},42]) rejects(invalid,decision(),'$')
  rejects(decide,expectedSession(),'$.profile')
  rejects(factory,decision(),'$.profile')
})

test('a missing version is explicit null and the remaining header is mandatory',()=>{
  for (const [original,open,contract] of [[task,loadDecision,decision],[move,loadSession,expectedSession]]) {
    const tree=original(),want=contract()
    for(const key of Object.keys(want)) {
      const missing=contract()
      delete missing[key]
      rejects(open(tree),missing,'$.'+key)
    }
    for (const [key,value] of Object.entries({profile:'other',alula_version:null,revision:'1',machine:'wrong'}))
      rejects(open(tree),{...want,[key]:value},'$.'+key)
    delete tree.alula_version
    const absent=open(tree)
    rejects(absent,want,'$.alula_version')
    assert.equal(assertContract(absent,{...want,alula_version:null}),absent)
  }
})

test('the host cannot miss an input, result, variant, party, signal, field or state change',()=>{
  for(const [path,edit] of [
    ['$.input.fields[0].name',x=>x.input.fields[0].name='missing'],
    ['$.input.fields[0].type',x=>x.input.fields[0].type='Phase'],
    ['$.input.fields',x=>x.input.fields.pop()],
    ['$.types.variants[0].cases',x=>x.types.variants[0].cases.pop()],
    ['$.types.variants[0].cases[0].name',x=>x.types.variants[0].cases[0].name='Unknown'],
    ['$.types.variants[1].name',x=>x.types.variants[1].name='Decision'],
    ['$.types.variants[0].cases[2].name',x=>x.types.variants[0].cases[2].name='Done'],
    ['$.input.fields[1].name',x=>x.input.fields[1].name='input_event'],
    ['$.ends.result',x=>x.ends.result='Phase'],
    ['$.states',x=>x.initial='Choose'],
    ['$.initial',x=>x.states=[]],
    ['$.types.variants[1].cases[0].order',x=>x.types.variants[1].cases[0].order=2],
    ['$.input.fields[0].optional',x=>x.input.fields[0].optional=false],
    ['$["wrong.name"]',x=>x['wrong.name']='rejected'],
    ['$.__proto__',x=>Object.defineProperty(x,'__proto__',{value:'other',enumerable:true})]
  ]) {
    const want=decision()
    edit(want)
    rejects(decisionApi,want,path)
  }
  for(const [path,edit] of [
    ['$.initial',x=>x.initial='Waiting'],
    ['$.states[1].name',x=>x.states[1].name='Waiting'],
    ['$.states[2].kind',x=>x.states[2].kind='appeal'],
    ['$.parties[0].id',x=>x.parties[0].id='ui'],
    ['$.parties[1].name',x=>x.parties[1].name='reviewer'],
    ['$.parties[1].kind',x=>x.parties[1].kind='human'],
    ['$.parties[0].signals',x=>x.parties[1].signals.push(x.parties[0].signals.pop())],
    ['$.parties[0].signals[1].name',x=>x.parties[0].signals[1].name='cancel'],
    ['$.parties[1].signals[0].fields',x=>x.parties[1].signals[0].fields.pop()],
    ['$.parties[1].signals[0].fields[0].name',x=>x.parties[1].signals[0].fields[0].name='other'],
    ['$.parties[1].signals[0].fields[0].type',x=>x.parties[1].signals[0].fields[0].type='bool'],
    ['$.parties[1].signals[0].fields[0].future',x=>x.parties[1].signals[0].fields[0].future=0],
    ['$.parties[0].signals[0].fields',x=>delete x.parties[0].signals[0].fields],
    ['$.input.fields',x=>x.input={fields:[{name:'extra',type:'str'}]}]
  ]) {
    const want=expectedSession()
    edit(want)
    rejects(factory,want,path)
  }
})

test('data-only requirements cannot invoke a getter or hide extra requirements',()=>{
  let calls=0
  const want=decision()
  Object.defineProperty(want.input.fields[0],'type',{enumerable:true,get(){calls++;return 'InputEvent'}})
  rejects(decisionApi,want,'$.input.fields[0].type')
  assert.equal(calls,0)
  for (const edit of [
    x=>Object.defineProperty(x,'x',{value:1}),x=>x[Symbol('x')]=true,x=>x[4]='x',
    x=>x.push(undefined),x=>x.push(x)
  ]) {
    const spec=expectedSession()
    edit(spec.parties[0].signals)
    rejects(factory,spec,'$.parties[0].signals')
  }
})

test('new descriptive metadata is ignored, unknown consumer requirements are rejected',()=>{
  const spec=structuredClone(factory.describe())
  spec.future=true
  spec.parties[0].signals[0].fields[0].metadata={note:'later'}
  const trusted={describe:()=>spec,create:()=>assert.fail('opened'),resume:()=>assert.fail('resumed')}
  assert.equal(assertContract(trusted,expectedSession()),trusted)
  rejects(trusted,{...expectedSession(),future:true},'$.future')
})

test('selecting the detailed contract pins explain names but not row behavior',()=>{
  const tree=task()
  const input={phase:'Todo',input_event:'Start'}
  const renamed='AnotherEnd'
  for(const r of tree.states[0].rows) if (r.to==='Work') r.to=renamed
  tree.states.find(x=>x.name==='Work').name=renamed
  tree.ends.rows.find(x=>x.state==='Work').state=renamed
  const next=assertContract(loadDecision(tree),decision())
  assert.deepEqual(next(input),decisionApi(input))
  assert.notEqual(next.explain(input).end,decisionApi.explain(input).end)
  rejects(next,decisionApi.describe(),'$.states')
  const changed=task()
  changed.ends.rows.find(x=>x.state==='Work').answer.value.name='Deny'
  const different=assertContract(loadDecision(changed),decisionApi.describe())
  assert.notDeepEqual(different(input),decisionApi(input))
})

test('a shared contract does not make checkpoints portable between different machines',()=>{
  const tree=move()
  tree.data[0].initial.expr.value='other'
  const other=assertContract(loadSession(tree),expectedSession())
  assert.throws(()=>other.resume(factory.create().checkpoint()),TypeError)
})

test('a host can require session data names without coupling to their initial values',()=>{
  const want={...expectedSession(),data:[{name:'pending',type:'str'}]}
  assert.equal(assertContract(factory,want),factory)
  const changed=move()
  changed.data[0].initial.expr.value='another default'
  const other=assertContract(loadSession(changed),want)
  assert.throws(()=>other.resume(factory.create().checkpoint()))
  rejects(factory,{...want,data:[]},'$.data')
  rejects(factory,{...want,data:[{name:'Pending',type:'str'}]},'$.data[0].name')
  rejects(factory,{...want,data:[{name:'pending',type:'int'}]},'$.data[0].type')
  rejects(decisionApi,{...decision(),data:[]},'$.data')
})

test('omitting unused profile collections still requires them to be empty on the machine',()=>{
  const trustedDecision=()=>assert.fail('decided')
  Object.defineProperty(trustedDecision,'describe',{value:()=>({...decisionApi.describe(),parties:factory.describe().parties})})
  rejects(trustedDecision,decision(),'$.parties')
  for (const key of ['input','types']) {
    const spec={...factory.describe(),[key]:decisionApi.describe()[key]}
    const trustedSession={describe:()=>spec,create:()=>assert.fail('created'),resume:()=>assert.fail('resumed')}
    rejects(trustedSession,expectedSession(),'$.'+key)
  }
})
