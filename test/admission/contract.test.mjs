import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {loadDecision} from 'alula'
import {loadSession,sessionProfile} from 'alula/session'
import {assertContract} from 'alula/contract'
import {admissionInterface} from '../../scripts/admission-interface.mjs'

const file=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)))
const tree=()=>file('./fixtures-036/choose.json')
const facts=Object.freeze({backlog:'Empty',capacity:'Full'})

test('the 0.36 host contract is exact before any attempt to reserve',()=>{
  const decide=loadDecision(tree())
  assert.equal(assertContract(decide,admissionInterface()),decide)
  let dispatches=0
  const run=expected=>{
    const handler=assertContract(decide,expected)
    dispatches++
    return handler(facts)
  }
  for (const change of [
    m=>m.alula_version='0.35',m=>m.alula_version=null,m=>delete m.alula_version,
    m=>m.profile=sessionProfile,m=>m.machine='SplitAdmission',m=>m.revision++,
    m=>m.input.fields[0].type='Backlog',m=>m.input.fields[0].optional=true,
    m=>m.input.fields.pop(),m=>m.types.variants[0].cases.push({name:'Later'}),
    m=>m.ends.result='Capacity',m=>m.states[1].name='Grant',m=>m.initial='TryReserve'
  ]) {
    const expected=admissionInterface()
    change(expected)
    assert.throws(()=>run(expected),TypeError)
  }
  assert.equal(dispatches,0)
  assert.equal(run(admissionInterface()).name,'Idle')
  assert.equal(dispatches,1)
})

test('the optional state contract is necessary for a host using explain().end',()=>{
  const renamed=tree()
  renamed.states[0].rows[0].to='EndIdle'
  renamed.states.find(s=>s.name==='NoWork').name='EndIdle'
  renamed.ends.rows.find(row=>row.state==='NoWork').state='EndIdle'
  const candidate=loadDecision(renamed)
  assert.throws(()=>assertContract(candidate,admissionInterface()),TypeError)
  const {states,initial,...minimal}=admissionInterface()
  assert.equal(assertContract(candidate,minimal)(facts).name,'Idle')
  assert.equal(candidate.explain(facts).end,'EndIdle')
  assert.equal(loadDecision(tree()).explain(facts).end,'NoWork')
})

test('identical descriptions can make different choices on the same complete facts',()=>{
  const modified=tree()
  const rows=modified.states[0].rows
  ;[rows[0],rows[1]]=[rows[1],rows[0]]
  rows.forEach((row,i)=>{row.n=i+1})
  const original=assertContract(loadDecision(tree()),admissionInterface())
  const other=assertContract(loadDecision(modified),admissionInterface())
  assert.deepEqual(other.describe(),original.describe())
  assert.equal(original(facts).name,'Idle')
  assert.equal(other(facts).name,'Defer')
})

test('accepting a 0.36 decision cannot change the tree attached to a 0.34 checkpoint',()=>{
  const move=file('../../fixtures/move/move.json')
  const factory=loadSession(move)
  const a=factory.create()
  a.feed('drop','first')
  const point=JSON.parse(JSON.stringify(a.checkpoint()))
  const decide=assertContract(loadDecision(tree()),admissionInterface())
  assert.equal(decide(facts).name,'Idle')
  const damaged={...point,tree:JSON.stringify(tree())}
  assert.throws(()=>factory.resume(damaged),TypeError)
  assert.throws(()=>factory.resume({...point,profile:decide.describe().profile}),TypeError)
  assert.equal(factory.resume(point).feed('confirm').answer,'first')
  assert.deepEqual(a.checkpoint(),point)
})

test('the 0.37 host contract is exact and names 0.37 only',()=>{
  const decide=loadDecision(file('./fixtures-037/choose.json'))
  assert.equal(decide.describe().alula_version,'0.37')
  assert.equal(assertContract(decide,admissionInterface('0.37')),decide)
  for (const other of ['0.34','0.35','0.36','0.38',null])
    assert.throws(()=>assertContract(decide,admissionInterface(other ?? '0.36')),TypeError)
  const older=loadDecision(tree())
  assert.throws(()=>assertContract(older,admissionInterface('0.37')),TypeError)
  assert.deepEqual(assertContract(decide,admissionInterface('0.37'))(facts),
    assertContract(older,admissionInterface('0.36'))(facts))
  const move=file('../native-session/fixtures/037/move.json')
  const factory=loadSession(move)
  const run=factory.create()
  run.feed('drop','first')
  const point=JSON.parse(JSON.stringify(run.checkpoint()))
  for (const other of ['036','']) {
    const otherTree=file(other?'../native-session/fixtures/'+other+'/move.json':'../../fixtures/move/move.json')
    assert.throws(()=>loadSession(otherTree).resume(point),TypeError,'0.37 checkpoint on '+otherTree)
    const foreign=loadSession(otherTree).create()
    foreign.feed('drop','first')
    assert.throws(()=>factory.resume(foreign.checkpoint()),TypeError,'checkpoint of '+otherTree+' on 0.37')
  }
  assert.equal(factory.resume(point).feed('confirm').answer,'first')
  const damaged={...point,tree:JSON.stringify(file('./fixtures-037/choose.json'))}
  assert.throws(()=>factory.resume(damaged),TypeError)
})
