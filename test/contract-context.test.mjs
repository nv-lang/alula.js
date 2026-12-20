// Diagnostics of alula/contract must name the collections a failing path
// belongs to, without printing anything else the loaded machine carries.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadDecision} from 'alula'
import {loadSession} from 'alula/session'
import {assertContract} from 'alula/contract'

const read = name=>JSON.parse(readFileSync(new URL('../fixtures/'+name+'.json',import.meta.url)))
const decisionApi=loadDecision(read('kanban/task'))
const factory=loadSession(read('move/move'))

// Hand-written expectations of the fixtures above; never derived from describe().
const session = ()=>({
  profile:'alula/session/1',machine:'Move',revision:1,alula_version:'0.34',
  initial:'Ready',ends:{result:'str'},data:[{name:'pending',type:'str'}],
  states:[{name:'Waiting',kind:'appeal'},{name:'Ready',kind:'appeal'},{name:'Applied',kind:'end'}],
  parties:[
    {name:'reviewer',id:'reviewer',kind:'human',signals:[{name:'cancel',fields:[]},{name:'confirm',fields:[]}]},
    {name:'ui',id:'ui',kind:'free_input',signals:[{name:'drop',fields:[{name:'card',type:'str'}]}]}
  ]
})
const decision = ()=>({
  profile:'alula/decision/1',machine:'Task',revision:1,alula_version:'0.34',
  input:{fields:[{name:'input_event',type:'InputEvent'},{name:'phase',type:'Phase'}]},
  types:{variants:[
    {name:'Decision',cases:[{name:'Done'},{name:'Todo'},{name:'InProgress'},{name:'Deny'}]},
    {name:'Phase',cases:[{name:'Done'},{name:'InProgress'},{name:'Todo'}]},
    {name:'InputEvent',cases:[{name:'Start'},{name:'Complete'},{name:'Return'},{name:'Reopen'}]}
  ]},
  ends:{result:'Decision'}
})
// A trusted wrapper standing in for a loader result.
const wrapper = spec=>({describe:()=>spec,create(){},resume(){}})

const exact = text=>new RegExp('^'+literal(text)+'$')
const literal = text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const scope = (...names)=>' [scope '+names.map(name=>JSON.stringify(name)).join(' > ')+']'
// Which extra element is named first is not guaranteed.
const missing = (path,names,...choices)=>message=>choices.some(name=>
  message==='Alula contract at '+path+': missing requirement for '+JSON.stringify(name)+(names.length?scope(...names):''))
const mismatch = (path,names,expected,loaded)=>exact('Alula contract at '+path
  +': value does not match the loaded machine'+scope(...names)+' [expected "'+expected+'", loaded "'+loaded+'"]')
const rejects = (loaded,wanted,message,label) => assert.throws(()=>assertContract(loaded,wanted),
  // message is an exact regex or a predicate over the message.
  error=>error instanceof TypeError && (typeof message==='function'?message(error.message):message.test(error.message)),
  'Expected a TypeError: '+label)

test('an absent name reports the expected index and the full chain of names ending with it',()=>{
  for (const [path,names,edit] of [
    // The absent name closes the chain; its parents precede it.
    ['$.input.fields[0].name',['Nowhere'],x=>x.input.fields[0].name='Nowhere'],
    ['$.types.variants[2].cases[3].name',['InputEvent','Nowhere'],x=>x.types.variants[2].cases[3].name='Nowhere'],
    ['$.types.variants[1].name',['Nowhere'],x=>x.types.variants[1].name='Nowhere']
  ]) {
    const want=decision()
    edit(want)
    rejects(decisionApi,want,exact('Alula contract at '+path+': name is absent from this scope'+scope(...names)),path)
  }
  for (const [path,names,edit] of [
    ['$.states[0].name',['Nowhere'],x=>x.states[0].name='Nowhere'],
    ['$.parties[0].signals[0].name',['reviewer','Nowhere'],x=>x.parties[0].signals[0].name='Nowhere'],
    ['$.parties[1].signals[0].fields[0].name',['ui','drop','Nowhere'],x=>x.parties[1].signals[0].fields[0].name='Nowhere'],
    ['$.data[0].name',['Nowhere'],x=>x.data[0].name='Nowhere']
  ]) {
    const want=session()
    edit(want)
    rejects(factory,want,exact('Alula contract at '+path+': name is absent from this scope'+scope(...names)),path)
  }
})

test('an extra loaded element keeps its reason and names only the existing parents',()=>{
  rejects(factory,{...session(),parties:[]},missing('$.parties',[],'ui','reviewer'),'root collection has no suffix')
  rejects(factory,{...session(),data:[]},missing('$.data',[],'pending'),'data collection has no suffix')
  rejects(decisionApi,{...decision(),types:{variants:[]}},missing('$.types.variants',[],'InputEvent','Phase','Decision'),'nested without names')
  const want=session()
  want.parties[1].signals[0].fields=[]
  rejects(factory,want,missing('$.parties[1].signals[0].fields',['ui','drop'],'card'),'field')
  want.parties[1].signals=[]
  rejects(factory,want,missing('$.parties[1].signals',['ui'],'drop'),'signal')
})

test('a wrong string type adds both values after the scope',()=>{
  const cases = [
    [factory,x=>x.data[0].type='int','$.data[0].type',['pending'],'int','str'],
    [factory,x=>x.parties[1].signals[0].fields[0].type='bool','$.parties[1].signals[0].fields[0].type',['ui','drop','card'],'bool','str'],
    [decisionApi,x=>x.input.fields[1].type='InputEvent','$.input.fields[1].type',['phase'],'InputEvent','Phase']
  ]
  for (const [api,edit,path,names,expected,loaded] of cases) {
    const want=(api===factory?session:decision)()
    edit(want)
    rejects(api,want,mismatch(path,names,expected,loaded),path)
  }
})

test('two signals sharing a name are told apart by their party',()=>{
  const spec={...session(),input:{fields:[]},types:{variants:[]},data:[],states:[],parties:['left','right']
    .map(name=>({name,id:name,kind:'human',signals:[{name:'value',fields:[{name:'card',type:'str'}]}]}))}
  const loaded=wrapper(spec)
  const want=wrong=>({...structuredClone({...spec,parties:[]}),parties:['left','right']
    .map(name=>({name,id:name,kind:'human',signals:[{name:'value',fields:[{name:'card',type:name===wrong?'int':'str'}]}]}))})
  assert.equal(assertContract(loaded,want()),loaded)
  const type=(side,name)=>mismatch('$.parties['+side+'].signals[0].fields[0].type',[name,'value','card'],'int','str')
  rejects(loaded,want('right'),type(1,'right'),'wrong only in the second')
  rejects(loaded,want('left'),type(0,'left'),'wrong only in the first')
  for (const order of [[1,0],[0,1]]) {
    const shuffled=structuredClone(want())
    shuffled.parties=order.map(i=>shuffled.parties[i])
    for (const party of shuffled.parties) party.signals.reverse()
    assert.equal(assertContract(loaded,shuffled),loaded,'shuffled named sets stay accepted')
  }
})

test('a renamed element is reported as absent on the expected side first',()=>{
  const want=session()
  want.parties[0].name='guest'
  rejects(factory,want,exact('Alula contract at $.parties[0].name: name is absent from this scope'+scope('guest')),'party rename')
  const other=decision()
  other.types.variants[1].cases[2].name='Later'
  rejects(decisionApi,other,exact('Alula contract at $.types.variants[1].cases[2].name: name is absent from this scope'+scope('Phase','Later')),'case rename')
})

test('a duplicate in the expected set is rejected by its expected index',()=>{
  function duplicate(api,want,set,path,...names) {
    set.push({...set[0]})
    const location=path+'['+(set.length-1)+'].name'
    rejects(api,want,exact('Alula contract at '+location+': duplicate name'+scope(...names)),location)
  }
  const party=session(),field=session(),variant=decision()
  duplicate(factory,party,party.parties,'$.parties','reviewer')
  duplicate(factory,field,field.parties[1].signals[0].fields,'$.parties[1].signals[0].fields','ui','drop','card')
  duplicate(decisionApi,variant,variant.types.variants[1].cases,'$.types.variants[1].cases','Phase','Done')
})

test('only field types include values in mismatch messages',()=>{
  for (const [path,names,edit] of [
    ['$.ends.result',[],x=>x.ends.result='private result'],
    ['$.parties[1].id',['ui'],x=>x.parties[1].id='private id'],
    ['$.parties[0].kind',['reviewer'],x=>x.parties[0].kind='private kind'],
    ['$.states[0].kind',['Waiting'],x=>x.states[0].kind='private state']
  ]) {
    const want=session()
    edit(want)
    rejects(factory,want,exact('Alula contract at '+path+': value does not match the loaded machine'+
      (names.length?scope(...names):'')),path)
  }
})

test('an extra enum and a shortened enum are distinct diagnostics',()=>{
  // The machine offers one enum more than the host requires.
  const extra=decision()
  extra.types.variants.pop()
  rejects(decisionApi,extra,missing('$.types.variants',[],'InputEvent'),'extra variant')
  // The first failure wins in expected order: the extra case of an earlier
  // enum is reported before the extra enum that follows it.
  const short=structuredClone(extra)
  // Here the machine has more than expected: the first extra case is named.
  short.types.variants[1].cases=[{name:'Done'},{name:'InProgress'}]
  rejects(decisionApi,short,missing('$.types.variants[1].cases',['Phase'],'Todo'),'short enum')
})

test('diagnostics print no other loaded or expected content',()=>{
  const spec={...session(),input:{fields:[]},types:{variants:[]}}
  spec.initial='TOP-SECRET-INITIAL'
  spec.note='TOP-SECRET-NOTE'
  spec.parties[1].signals[0].note='TOP-SECRET-SIGNAL'
  spec.parties[1].signals[0].fields[0].future={expr:'TOP-SECRET-EXPR'}
  const loaded=wrapper(spec)
  const want=session()
  want.parties[1].signals[0].fields[0].type='int'
  // One exact message: nothing else may leak into it.
  rejects(loaded,want,mismatch('$.parties[1].signals[0].fields[0].type',['ui','drop','card'],'int','str'),'exact without extra content')
})

test('names are escaped with JSON.stringify and root messages carry no context',()=>{
  const odd='a"b\nc'
  const spec={...session(),input:{fields:[]},types:{variants:[]},parties:[{name:'p',id:'p',kind:'human',signals:[{name:'s',fields:[]}]}]}
  const want=structuredClone(spec)
  want.parties[0].signals[0].fields=[{name:odd,type:'str'}]
  rejects(wrapper(spec),want,exact('Alula contract at $.parties[0].signals[0].fields[0].name: name is absent from this scope'+scope('p','s',odd)),'quoted and multiline name')
  for (const invalid of [null,{},42,()=>{}]) {
    assert.throws(()=>assertContract(invalid,decision()),error=>error instanceof TypeError
      && error.message==='Alula contract at $: expected a decision or a session factory','root: '+String(invalid))
  }
  rejects(factory,{...session(),future:true},exact('Alula contract at $.future: unknown requirement'),'unknown')
  const absent=session()
  delete absent.machine
  rejects(factory,absent,exact('Alula contract at $.machine: missing requirement'),'missing')
})
