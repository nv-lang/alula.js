import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadDecision} from 'alula'
import {loadSession} from 'alula/session'
import {assertContract} from 'alula/contract'

const plain = x => JSON.parse(JSON.stringify(x))
const read = path => JSON.parse(readFileSync(new URL('../fixtures/'+path, import.meta.url)))
const str = (name,value) => ({name,type:'str',initial:{expr:{op:'lit',value}}})

// Move plus two unused string data. `card` shares its name with the drop signal field.
function triple() {
  const tree = read('move/move.json')
  tree.data.push(str('note','note'),str('card',''))
  return tree
}

// A signal-only machine without any data.
function bare() {
  const row = (n,name,to) => ({n,event:{kind:'signal',name},to})
  const wait = (name,rows) => ({name,kind:'appeal',reads:[],party:'host',rows})
  return {
    kind:'machine',alula_version:'0.34',machine:'Lock',revision:1,title:'Lock',data:[],
    parties:[{name:'host',id:'host',kind:'free_input',signals:[{name:'open'},{name:'shut'}]}],
    initial:'Closed',states:[wait('Closed',[row(1,'open','Open')]),wait('Open',[row(1,'shut','ClosedEnd')]),
      {name:'ClosedEnd',kind:'end',reads:[]}],
    ends:{result:'str',rows:[{state:'ClosedEnd',n:1,when:{op:'lit',value:true},
      answer:{kind:'answer',value:{op:'lit',value:'closed'}}}]}
  }
}

// Written by hand from the trees, never derived from describe().
const moveData = () => [{name:'pending',type:'str'},{name:'note',type:'str'},{name:'card',type:'str'}]
const moveContract = () => ({
  profile:'alula/session/1',machine:'Move',revision:1,alula_version:'0.34',
  initial:'Ready',ends:{result:'str'},
  states:[{name:'Ready',kind:'appeal'},{name:'Waiting',kind:'appeal'},{name:'Applied',kind:'end'}],
  parties:[
    {name:'ui',id:'ui',kind:'free_input',signals:[{name:'drop',fields:[{name:'card',type:'str'}]}]},
    {name:'reviewer',id:'reviewer',kind:'human',signals:[{name:'confirm',fields:[]},{name:'cancel',fields:[]}]}
  ]
})
const lockContract = () => ({
  profile:'alula/session/1',machine:'Lock',revision:1,alula_version:'0.34',
  initial:'Closed',ends:{result:'str'},
  states:[{name:'Closed',kind:'appeal'},{name:'Open',kind:'appeal'},{name:'ClosedEnd',kind:'end'}],
  parties:[{name:'host',id:'host',kind:'free_input',signals:[{name:'open',fields:[]},{name:'shut',fields:[]}]}]
})
const decisionContract = () => ({
  profile:'alula/decision/1',machine:'Task',revision:1,alula_version:'0.34',
  input:{fields:[{name:'phase',type:'Phase'},{name:'input_event',type:'InputEvent'}]},
  types:{variants:[
    {name:'Phase',cases:[{name:'Todo'},{name:'InProgress'},{name:'Done'}]},
    {name:'InputEvent',cases:[{name:'Start'},{name:'Complete'},{name:'Return'},{name:'Reopen'}]},
    {name:'Decision',cases:[{name:'Todo'},{name:'InProgress'},{name:'Done'},{name:'Deny'}]}
  ]},
  ends:{result:'Decision'},
  initial:'Choose',
  states:[{name:'Choose',kind:'fork'},{name:'Queue',kind:'end'},{name:'Work',kind:'end'},
    {name:'Finish',kind:'end'},{name:'Reject',kind:'end'}]
})

const factory = loadSession(triple())

function immutable(value) {
  if (value && typeof value === 'object') {
    assert.ok(Object.isFrozen(value))
    for (const entry of Object.values(value)) immutable(entry)
  }
}

function rejects(loaded,wanted,label='$.data') {
  assert.throws(()=>assertContract(loaded,wanted),
    error=>error instanceof TypeError && error.message.includes(label),'Expected a TypeError at '+label)
}

const [pending,note,card] = moveData()
const orders = [[pending,note,card],[pending,card,note],[note,pending,card],[note,card,pending],[card,pending,note],[card,note,pending]]

test('describe lists session data as frozen name and type pairs in tree order',()=>{
  const before = factory.describe()
  assert.deepEqual(before.data,moveData())
  assert.deepEqual(Object.keys(before.data[0]).sort(),['name','type'])
  immutable(before.data)
  for (const change of [
    data=>data.push({name:'extra',type:'str'}),data=>data.pop(),data=>data.reverse(),
    data=>{data[0].name='other'},data=>{data[0].type='bool'},
    data=>{data[0].initial={expr:{op:'lit',value:''}}},data=>delete data[0].type
  ]) assert.throws(()=>change(before.data),TypeError)
  for (const leak of ['initial','expr','"value"'])
    assert.equal(JSON.stringify(before.data).includes(leak),false,leak)
  assert.equal('tree' in before,false)
})

test('data follows the tree order and never depends on initial values or later tree edits',()=>{
  const first = loadSession(triple())
  const other = triple()
  other.data[1].initial.expr.value = 'changed'
  other.data[2].initial.expr.value = 'changed too'
  assert.deepEqual(loadSession(other).describe().data,first.describe().data)
  const shuffled = triple()
  shuffled.data.reverse()
  const second = loadSession(shuffled)
  assert.deepEqual(second.describe().data,[...moveData()].reverse())
  assert.notDeepEqual(second.describe().data,first.describe().data)
  assert.equal(assertContract(first,moveContract()),first)
  assert.equal(assertContract(second,moveContract()),second)
  const tree = triple()
  const loaded = loadSession(tree)
  const described = plain(loaded.describe())
  assert.notEqual(loaded.describe().data,tree.data)
  tree.data[0].name='edited'
  tree.data.push(str('added',''))
  assert.deepEqual(plain(loaded.describe()),described)
})

test('a transition changes only the data of its own session and restores it on the way back',()=>{
  const first = factory.create(),second = factory.create()
  const ready = {state:'Ready',data:{pending:'',note:'note',card:''}}
  const pick = run => {const {state,data} = run.checkpoint(); return {state,data}}
  const moved = {state:'Waiting',data:{pending:'moved',note:'note',card:''}}
  assert.deepEqual(pick(first),ready)
  assert.deepEqual(pick(second),ready)
  first.feed('drop','moved')
  assert.deepEqual(pick(first),moved)
  assert.deepEqual(pick(second),ready)
  first.feed('cancel')
  assert.deepEqual(pick(first),ready)
  first.feed('drop','again')
  assert.equal(first.feed('confirm').answer,'again')
  assert.deepEqual(pick(second),ready)
  second.feed('drop','kept')
  assert.equal(second.feed('confirm').answer,'kept')
})

test('without a data requirement the previous agreement still holds, with it the set is exact',()=>{
  // A loader from before data was described: its description has no data at all.
  const {data:described,...withoutData} = factory.describe()
  assert.equal(described.length,3)
  const legacy = {describe:()=>withoutData,create:()=>assert.fail('created'),resume:()=>assert.fail('resumed')}
  assert.equal('data' in legacy.describe(),false)
  assert.equal(assertContract(legacy,moveContract()),legacy)
  assert.equal(assertContract(factory,{...moveContract(),data:moveData()}),factory)
  const empty = loadSession(bare())
  assert.deepEqual(empty.describe().data,[])
  assert.equal(assertContract(empty,{...lockContract(),data:[]}),empty)
  assert.equal(orders.length,6)
  for (const data of orders)
    assert.equal(assertContract(factory,{...moveContract(),data}),factory)
  for (const data of [[],moveData()]) rejects(legacy,{...moveContract(),data})
  for (const data of [
    [],[{name:'pending',type:'str'}],[...moveData(),{name:'extra',type:'str'}],
    [{name:'Pending',type:'str'},{name:'note',type:'str'},{name:'card',type:'str'}],
    [moveData()[0],moveData()[0],moveData()[2]],
    [{name:'pending',type:'bool'},{name:'note',type:'str'},{name:'card',type:'str'}],
    [{name:'pending',type:{op:'lit',value:'str'}},{name:'note',type:'str'},{name:'card',type:'str'}],
    [{name:'pending',type:['str']},{name:'note',type:'str'},{name:'card',type:'str'}],
    [{...pending,type:{name:'str'}},note,card],
    [{name:'pending',type:'str',initial:{expr:{op:'lit',value:''}}},{name:'note',type:'str'},{name:'card',type:'str'}],
    [{key:'pending',type:'str'},{name:'note',type:'str'},{name:'card',type:'str'}],
    {},null,'str',{length:3},[null],['pending'],[[]]
  ]) rejects(factory,{...moveContract(),data})
  rejects(empty,{...lockContract(),data:[{name:'pending',type:'str'}]})
  rejects(factory,{...moveContract(),data:moveData(),items:[]},'$.items')
  rejects(factory,{...moveContract(),date:moveData()},'$.date')
  const objectField = moveContract()
  objectField.parties[0].signals[0].fields[0].type={name:'str'}
  rejects(factory,{...objectField,data:moveData()},'$.parties[0].signals[0].fields[0].type')
})

test('data requirements never run getters and a decision contract cannot carry data',()=>{
  let calls = 0
  const counting = () => {calls++; return 'str'}
  const onField = {...moveContract(),data:moveData()}
  Object.defineProperty(onField.data[0],'type',{enumerable:true,get:counting})
  rejects(factory,onField)
  const onList = {...moveContract(),data:moveData()}
  Object.defineProperty(onList,'data',{enumerable:true,get:counting})
  rejects(factory,onList)
  assert.equal(calls,0)
  const decide = loadDecision(read('kanban/task.json'))
  assert.equal(assertContract(decide,decisionContract()),decide)
  rejects(decide,{...decisionContract(),data:[]})
  rejects(decide,{...decisionContract(),data:[{name:'phase',type:'Phase'},{name:'input_event',type:'InputEvent'}]})
})

test('a data name equal to a field or __proto__ is matched as an ordinary name',()=>{
  const ui = factory.describe().parties.find(party=>party.name==='ui')
  assert.equal(ui.signals[0].fields[0].name,'card')
  assert.deepEqual(factory.describe().data[2],{name:'card',type:'str'})
  rejects(factory,{...moveContract(),data:[moveData()[0],moveData()[1],{name:'card',type:'bool'}]})
  const tree = read('move/move.json')
  tree.data.push(str('__proto__',''))
  const special = loadSession(tree)
  const both = () => [{name:'pending',type:'str'},{name:'__proto__',type:'str'}]
  assert.deepEqual(special.describe().data,both())
  assert.equal(assertContract(special,{...moveContract(),data:both()}),special)
  assert.equal(assertContract(special,{...moveContract(),data:[...both()].reverse()}),special)
  rejects(special,{...moveContract(),data:[{name:'pending',type:'str'},{name:'__Proto__',type:'str'}]})
  rejects(special,{...moveContract(),data:[{name:'pending',type:'str'}]})
})

test('a rejected data contract never opens or resumes a trusted loader',()=>{
  let creations = 0,resumes = 0
  const trusted = Object.assign(()=>assert.fail('called as a function'),{
    describe:factory.describe,
    create() {creations++; return factory.create()},
    resume(checkpoint) {resumes++; return factory.resume(checkpoint)}
  })
  for (const data of [[],[{name:'pending',type:'str'}],[{name:'other',type:'str'}]])
    rejects(trusted,{...moveContract(),data})
  rejects(trusted,{...moveContract(),extra:true},'$.extra')
  assert.deepEqual([creations,resumes],[0,0])
  assert.equal(assertContract(trusted,{...moveContract(),data:moveData()}),trusted)
  trusted.create().feed('drop','x')
  trusted.resume(factory.create().checkpoint())
  assert.deepEqual([creations,resumes],[1,1])
})

test('a consistent rename of one variable passes under the same machine and revision',()=>{
  const tree = triple()
  tree.data[0].name = 'carried'
  for (const state of tree.states) {
    if (state.reads) state.reads = state.reads.map(name=>name==='pending'?'carried':name)
    for (const row of state.rows ?? []) for (const action of row.actions ?? [])
      if (action.target==='pending') action.target='carried'
  }
  tree.ends.rows[0].answer.value.name='carried'
  const renamed = assertContract(loadSession(tree),{...moveContract(),
    data:[{name:'carried',type:'str'},...moveData().slice(1)]})
  assert.equal(renamed.describe().machine,factory.describe().machine)
  assert.equal(renamed.describe().revision,factory.describe().revision)
  rejects(renamed,{...moveContract(),data:moveData()})
  // The same declared contract does not make trees with other initial values interchangeable.
  const other = triple()
  other.data[0].initial.expr.value='start'
  const sibling = assertContract(loadSession(other),{...moveContract(),data:moveData()})
  assert.deepEqual(sibling.describe(),factory.describe())
  const pick = source => {const {state,data} = source.create().checkpoint(); return {state,data}}
  const fresh = pick(factory)
  assert.deepEqual(fresh,{state:'Ready',data:{pending:'',note:'note',card:''}})
  assert.deepEqual(pick(sibling),{state:'Ready',data:{pending:'start',note:'note',card:''}})
  const pair = source => {const run = source.create(); run.feed('drop','same value'); return [source,run]}
  const original = pair(factory),started = pair(sibling),moved = pair(renamed)
  const waiting = run => {const {state,data} = run.checkpoint(); return {state,data}}
  const assigned = {state:'Waiting',data:{pending:'same value',note:'note',card:''}}
  assert.deepEqual(waiting(original[1]),assigned)
  assert.deepEqual(waiting(started[1]),assigned)
  assert.deepEqual(waiting(moved[1]),{state:'Waiting',data:{carried:'same value',note:'note',card:''}})
  // The live sessions agree, yet a checkpoint only restores on its own tree.
  for (const [home,run] of [original,started,moved]) {
    assert.equal(home.resume(run.checkpoint()).feed('confirm').answer,'same value')
    for (const other of [factory,sibling,renamed].filter(source=>source!==home))
      assert.throws(()=>other.resume(run.checkpoint()),TypeError)
  }
  assert.deepEqual(pick(factory),fresh)
  assert.deepEqual(pick(sibling),{state:'Ready',data:{pending:'start',note:'note',card:''}})
})
