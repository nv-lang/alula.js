import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loadSession, resume, session} from 'alula/session'

// A signal-only machine can keep its entire state in the selected appeal.
function gate() {
  const signals = ['open','accept','cancel'].map(name => ({name}))
  const row = (n, name, to) => ({n, event:{kind:'signal',name}, to})
  const wait = (name, ...rows) => ({name,kind:'appeal',reads:[],party:'host',rows})
  const ends = ['Accepted','Cancelled']
  return {
    kind:'machine', alula_version:'0.34', machine:'Gate', revision:1, title:'Gate',
    data:[], parties:[{name:'host',id:'host',kind:'free_input',signals}], initial:'Ready',
    states:[wait('Ready', row(1,'open','Waiting')),
      wait('Waiting',row(1,'accept','Accepted'),row(2,'cancel','Cancelled')),
      ...ends.map(name => ({name,kind:'end',reads:[]}))],
    ends:{result:'str',rows:ends.map(state => ({state,n:1,when:{op:'lit',value:true},
      answer:{kind:'answer',value:{op:'lit',value:state}}}))}
  }
}

test('empty data is explicit and each creation and restoration has an independent cursor', () => {
  const tree = gate()
  const compiled = loadSession(tree)
  const first = compiled.create(), second = compiled.create()
  assert.deepEqual(first.transition('open').snapshot,{state:'Waiting',data:{},answer:null})
  const saved = JSON.parse(JSON.stringify(first.checkpoint()))
  assert.deepEqual(saved.data, {})
  const restored = compiled.resume(saved)
  const again = resume(tree, saved)
  assert.equal(first.transition('cancel').snapshot.answer,'Cancelled')
  assert.equal(restored.transition('accept').snapshot.answer,'Accepted')
  assert.equal(again.snapshot().state,'Waiting')
  assert.deepEqual(second.snapshot(),session(tree).snapshot())
  assert.equal(second.snapshot().state,'Ready')
  const done = compiled.resume(restored.checkpoint())
  assert.equal(done.transition('cancel').status,'ignored')
  assert.equal(done.snapshot().answer,'Accepted')
  assert.throws(() => compiled.resume({...saved,data:{hidden:'x'}}), TypeError)
  delete saved.data
  assert.throws(() => compiled.resume(saved), TypeError)
})

test('only the data list can be empty, undeclared reads and writes remain invalid', () => {
  for (const change of [
    tree => { delete tree.data },
    tree => { tree.data = null },
    tree => { tree.data = {} },
    tree => { tree.states = [] },
    tree => { tree.parties = [] },
    tree => { tree.parties[0].signals = [] },
    tree => { tree.states[0].reads = ['absent'] },
    tree => { tree.ends.rows[0].answer.value = {op:'name', name:'absent'} },
    tree => { tree.states[0].rows[0].actions = [{do:'assign',target:'absent',value:{op:'lit',value:'x'}}] },
    tree => {
      const datum = {name:'x',type:'str',initial:{expr:{op:'lit',value:''}}}
      tree.data = [datum,structuredClone(datum)]
    }
  ]) {
    const source = gate()
    change(source)
    assert.throws(() => loadSession(source),TypeError,String(change))
  }
})
