import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadKeeper} from 'alula/keeper'
import {keeperCases} from '../scripts/keeper-cases.mjs'
import {chatTrace,checkChat} from '../scripts/chat-trace.mjs'

const suites=()=>[keeperCases(),keeperCases(true)]
test('Keeper compares original and modified histories with JSON restore at every step',async()=>{
  for(const suite of suites()) {
    const traces=await chatTrace(suite,loadKeeper)
    suite.cases.forEach((s,i)=>checkChat(s,traces[i]))
  }
})

const cli=process.env.ALULA_CLI_038
test('Keeper native full observations and wrong keeper controls',{skip:!cli},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'keeper-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  copyFileSync(new URL('./keeper/journal.md',import.meta.url),join(dir,'journal.md'))
  const tree=join(dir,'keeper.alula.json'),file=join(dir,'trace.alula.test.json')
  function compare(scenario,wrong) {
    writeFileSync(file,JSON.stringify(scenario))
    const result=spawnSync(cli,['run',tree,file],{encoding:'utf8',timeout:15000})
    assert.equal(result.status,wrong?1:0,result.stdout+result.stderr)
    if(wrong) assert.match(result.stdout+result.stderr,wrong)
    else assert.equal(result.stdout.trim(),'ok')
  }
  for(const suite of suites()) {
    writeFileSync(tree,JSON.stringify(suite.tree))
    const traces=await chatTrace(suite,loadKeeper)
    suite.cases.forEach((scenario,i)=>{
      checkChat(scenario,traces[i])
      scenario.steps.forEach((step,j)=>step.expect=traces[i][j][0])
      compare(scenario)
    })
    const wrong=suite.cases.at(-1)
    wrong.steps[3].expect.outcome='none'
    compare(wrong,/outcome:/)
    const foreign=suite.cases.at(-2)
    foreign.steps[4].expect.journal=[]
    compare(foreign,/journal:/)
  }
})

test('Keeper rejects foreign and unreachable checkpoints and invalid programs',()=>{
  const {tree}=keeperCases()
  for(const change of [t=>t.alula_version='0.39',t=>t.states[0].rows[1].event.name='allow',
    t=>t.states[0].rows[0].actions[0].value.value=0,t=>t.states[1].rows[0].cond.op='>',
    t=>t.states[1].rows[1].to='Denied',t=>t.ends.rows[1].answer.code.name='Missing',
    t=>t.parties[0].counter='allowed',t=>t.ends.rows[0].answer.value.name='absent']) {
    const bad=structuredClone(tree)
    change(bad)
    assert.throws(()=>loadKeeper(bad),TypeError)
  }
  const f=loadKeeper(tree),point=f.create().checkpoint()
  const other=loadKeeper(keeperCases(true).tree)
  assert.throws(()=>other.restore(point),TypeError)
  for(const n of [-1,2,3]) assert.throws(()=>f.restore({...point,data:{...point.data,allowed:n}}),TypeError)
  point.state='Opened'
  assert.throws(()=>f.restore(point),TypeError)
})

test('Keeper refuses invalid events and overflow atomically',()=>{
  const {tree}=keeperCases()
  tree.constants[0].value.value=Number.MAX_SAFE_INTEGER
  tree.states[0].rows[0].actions[0].value.value=2**52
  const m=loadKeeper(tree).create(),event={kind:'signal',name:'allow'}
  m.feed(event)
  const before=m.snapshot()
  for(const bad of [event,{...event,party:'other'},{...event,input:1},{get kind(){assert.fail()}}]) {
    assert.throws(()=>m.feed(bad),TypeError)
    assert.deepEqual(m.snapshot(),before)
  }
})
