import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {load,loadDecision} from 'alula'
import {loadSession,sessionProfile} from 'alula/session'

const read = path => JSON.parse(readFileSync(new URL('../fixtures/'+path, import.meta.url)))
const task = () => read('kanban/task.json')
const move = () => read('move/move.json')
const plain = x => JSON.parse(JSON.stringify(x))

function immutable(value) {
  if (value && typeof value === 'object') {
    assert.ok(Object.isFrozen(value))
    for (const entry of Object.values(value)) immutable(entry)
  }
}

test('a decision exposes its exact named inputs, variants and result before any call', () => {
  const source = task()
  const decide = loadDecision(source)
  const expected = {
    profile:'alula/decision/1',machine:'Task',revision:1,alula_version:'0.34',
    input:source.input,types:source.types,ends:{result:'Decision'},parties:[],
    initial:source.initial,states:source.states.map(({name,kind})=>({name,kind}))
  }
  const contract = decide.describe()
  assert.deepEqual(plain(contract), expected)
  immutable(contract)
  assert.throws(()=>contract.types.variants[0].cases.pop(),TypeError)
  assert.throws(()=>{decide.describe = () => source},TypeError)
  source.types.variants[0].cases[0].name = 'Unknown'
  source.input.fields.reverse()
  source.ends.result = 'Phase'
  assert.deepEqual(contract,plain(loadDecision(task()).describe()))
  assert.equal(decide({phase:'Todo',input_event:'Start'}).name,'InProgress')
  assert.equal(Object.hasOwn(load(task()),'describe'),false)
  assert.equal('rows' in contract.ends,false)
})

test('the same machine and revision can describe different inputs or results', () => {
  const tree = task()
  const run = loadDecision(tree)
  const input = {phase:'Todo',input_event:'Start'}
  const before = run.describe()
  const changed = task()
  changed.input.fields.push({name:'previous',type:'Phase'})
  changed.data.push({name:'previous',type:'Phase',initial:{from_input:'previous'}})
  const extra = loadDecision(changed)
  assert.notDeepEqual(extra.describe().input,before.input)
  assert.throws(()=>extra(input),TypeError)
  assert.deepEqual(extra({...input,previous:'Done'}),run(input))
  tree.types.variants.push({...structuredClone(tree.types.variants[2]),name:'Outcome'})
  const original = loadDecision(tree)
  tree.ends.result = 'Outcome'
  for (const row of tree.ends.rows) row.answer.value.type = 'Outcome'
  const next = loadDecision(tree)
  assert.equal(original.describe().machine,next.describe().machine)
  assert.equal(original.describe().revision,next.describe().revision)
  assert.deepEqual(original.describe().types,next.describe().types)
  assert.notDeepEqual(original.describe().ends,next.describe().ends)
  assert.equal(next(input).$variant,'Outcome')
  assert.equal(original(input).$variant,'Decision')
})

test('the session interface lists party and signal shapes without opening or exposing values', () => {
  const source = move()
  const factory = loadSession(source)
  const before = factory.describe()
  immutable(before)
  assert.equal(before.profile,sessionProfile)
  assert.equal(before.initial,'Ready')
  assert.deepEqual(before.input,{fields:[]})
  assert.deepEqual(before.types,{variants:[]})
  assert.deepEqual(before.ends,{result:'str'})
  assert.deepEqual(before.parties,[
    {name:'ui',kind:'free_input',id:'ui',signals:[{name:'drop',fields:[{name:'card',type:'str'}]}]},
    {name:'reviewer',kind:'human',id:'reviewer',signals:[{name:'confirm',fields:[]},{name:'cancel',fields:[]}]}
  ])
  assert.deepEqual(before.data,[{name:'pending',type:'str'}])
  assert.equal('initial' in before.data[0],false)
  assert.throws(()=>{before.data[0].name='other'},TypeError)
  assert.throws(()=>before.data.push({name:'extra',type:'str'}),TypeError)
  source.data[0].name='renamed'
  assert.equal(factory.describe().data[0].name,'pending')
  assert.equal('tree' in before,false)
  assert.throws(()=>{before.parties[0].signals[0].fields[0].name='x'},TypeError)
  source.parties[0].signals.length=0
  const run=factory.create()
  run.feed('drop','untouched')
  const checkpoint=run.checkpoint()
  assert.deepEqual(factory.describe(),plain(before))
  assert.equal(JSON.stringify(before).includes('untouched'),false)
  assert.deepEqual(Object.keys(checkpoint).sort(),['data','profile','state','tree'])
  assert.equal(factory.resume(plain(checkpoint)).feed('confirm').answer,'untouched')
  const other=move()
  other.data[0].initial.expr.value='another value'
  const changed=loadSession(other)
  assert.deepEqual(changed.describe(),before)
  assert.throws(()=>changed.resume(checkpoint),TypeError)
  assert.equal(Object.hasOwn(run,'describe'),false)
  const otherSignal=move()
  otherSignal.parties[0].signals[0].fields[0].name='otherName'
  for (const state of otherSignal.states) for (const row of state.rows ?? []) {
    if (row.event?.name === 'drop') {
      row.event.bind = {otherName:row.event.bind.card}
    }
  }
  assert.notDeepEqual(loadSession(otherSignal).describe().parties,before.parties)
})

test('missing optional version is explicit, mismatched or unsupported trees still fail on load',()=>{
  for (const [read,load] of [[move,loadSession],[task,loadDecision]]) {
    const tree=read()
    delete tree.alula_version
    assert.equal(load(tree).describe().alula_version,null)
    tree.alula_version='future'
    assert.throws(()=>load(tree),TypeError)
    tree.alula_version='0.34'
    let hits=0
    Object.defineProperty(tree,'revision',{enumerable:true,get(){hits++;return 1}})
    assert.throws(()=>load(tree),TypeError)
    assert.equal(hits,0)
  }
})
