import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadVerdict} from 'alula/verdict'
import {verdictCases} from '../scripts/verdict-cases.mjs'
import {chatTrace,checkChat} from '../scripts/chat-trace.mjs'

const suites=()=>[verdictCases(),verdictCases(true)]
test('Verdict compares original and modified histories with JSON restore at every step',async()=>{
  for(const suite of suites()) {
    const traces=await chatTrace(suite,loadVerdict)
    suite.cases.forEach((s,i)=>checkChat(s,traces[i]))
  }
})

const cli=process.env.ALULA_CLI_038
test('Verdict native full observations and wrong verdict controls',{skip:!cli},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'verdict-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  copyFileSync(new URL('./verdict/journal.md',import.meta.url),join(dir,'journal.md'))
  const tree=join(dir,'verdict.alula.json'),file=join(dir,'trace.alula.test.json')
  function compare(scenario,wrong) {
    writeFileSync(file,JSON.stringify(scenario))
    const result=spawnSync(cli,['run',tree,file],{encoding:'utf8',timeout:15000})
    assert.equal(result.status,wrong?1:0,result.stdout+result.stderr)
    if(wrong) assert.match(result.stdout+result.stderr,wrong)
    else assert.equal(result.stdout.trim(),'ok')
  }
  for(const suite of suites()) {
    writeFileSync(tree,JSON.stringify(suite.tree))
    const traces=await chatTrace(suite,loadVerdict)
    suite.cases.forEach((scenario,i)=>{
      checkChat(scenario,traces[i])
      scenario.steps.forEach((step,j)=>step.expect=traces[i][j][0])
      compare(scenario)
    })
    const wrong=suite.cases.find(s=>s.name==='score 0')
    wrong.steps[3].expect.outcome='none'
    compare(wrong,/outcome:/)
    const malformed=suite.cases.find(s=>s.name==='bad score 1')
    malformed.steps[3].expect.journal=[]
    compare(malformed,/journal:/)
  }
})

test('Verdict checks types, bindings, ends and identity',()=>{
  const {tree}=verdictCases()
  for(const change of [t=>t.alula_version='0.39',t=>t.states[0].rows[0].event.bind.score='unknown',
    t=>t.types.variants[0].cases[0].fields[0].type='str',t=>t.states[0].rows[1].to='Passed',
    t=>t.ends.rows[0].answer.value.fn='text',t=>t.ends.rows[1].answer.code.name='Missing',
    t=>t.parties[0].counter='total',t=>t.states[0].rows[0].actions[1].params[0].value.args[0].name='other']) {
    const bad=structuredClone(tree)
    change(bad)
    assert.throws(()=>loadVerdict(bad),TypeError)
  }
  const f=loadVerdict(tree),m=f.create({startAt:10})
  m.feed({kind:'start'})
  const saved=m.checkpoint()
  assert.deepEqual(f.restore(saved).pending(),{id:'judge-1',deadline:5010,input:{prompt:'the work'}})
  assert.throws(()=>loadVerdict(verdictCases(true).tree).restore(saved),TypeError)
  saved.data.total=1
  assert.throws(()=>f.restore(saved),TypeError)
})

test('Verdict refuses invalid input atomically and ignores duplicates',()=>{
  const f=loadVerdict(verdictCases(true).tree),m=f.create()
  m.feed({kind:'start'})
  assert.equal(m.pending().deadline,80)
  const before=m.checkpoint()
  for(const bad of [{kind:'start'},{get kind(){assert.fail()}},{kind:'failure',name:'failure',code:'Bad',request:'critic-1'}]) {
    assert.throws(()=>m.feed(bad),TypeError)
    assert.deepEqual(m.checkpoint(),before)
  }
  const answer={kind:'answer',name:'answer',request:'critic-1',input:{case:'Rated',fields:{stars:5}}}
  m.feed(answer)
  const done=f.restore(m.checkpoint())
  answer.input.fields.stars=10
  assert.deepEqual(done.feed(answer),done.snapshot())
  assert.equal(done.snapshot().outcome,'answer:rating 5')
  assert.deepEqual(done.snapshot().journal,[])
})
