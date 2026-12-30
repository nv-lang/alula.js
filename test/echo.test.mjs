import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {loadEcho} from 'alula/echo'
import {chatTrace,checkChat} from '../scripts/chat-trace.mjs'
import {doubleEcho,echoCases,echoTree} from '../scripts/echo-cases.mjs'

const factory=loadEcho(echoTree)
const message={kind:'signal',name:'message',input:'first'}
const close={kind:'signal',name:'close'}

test('Echo rejects unsupported programs and validates events before mutation',()=>{
  for(const change of [t=>t.alula_version='0.39',t=>t.revision++,t=>t.states[0].rows.reverse(),
    t=>t.states[0].rows[0].actions[1].value.value=0,
    t=>t.states[0].rows[0].event.bind.content='other',t=>t.states[0].rows[1].to='@same',
    t=>t.states[0].rows[0].actions[2].target='messages',t=>t.states[0].rows[0].actions.pop(),
    t=>t.states[0].rows[0].actions[0].params[0].value.name='wrong',
    t=>t.states[0].rows[1].actions[0].do='send',t=>t.states[0].rows[0].cond=true,
    t=>t.ends.rows[0].answer.value.name='last']) {
    const tree=structuredClone(echoTree)
    change(tree)
    assert.throws(()=>loadEcho(tree),TypeError)
  }
  const run=factory.create()
  assert.throws(()=>run.feed(message),TypeError)
  run.feed({kind:'start'})
  const before=run.feed(message)
  let reads=0
  for(const bad of [{kind:'start'},{...message,input:false},{...close,input:''},
    {...message,get input(){reads++}},{...close,name:'unknown'},null]) {
    assert.throws(()=>run.feed(bad),TypeError)
    assert.deepEqual(run.snapshot(),before)
  }
  assert.equal(reads,0)
})

test('Echo checkpoint restores durable data only and rejects impossible combinations',()=>{
  const run=factory.create()
  run.feed({kind:'start'})
  run.feed(message)
  const point=run.checkpoint()
  const restored=factory.restore(point)
  point.data.last='changed'
  assert.equal(restored.snapshot().data.last,'first')
  assert.deepEqual(restored.snapshot().journal,[])
  assert.equal(restored.feed(close).outcome,'answer:1')
  assert.deepEqual(restored.feed(message).journal,[{code:'event_ignored',params:{event:'message',state:'Closed'}}])
  assert.deepEqual(factory.restore(restored.checkpoint()).snapshot().journal,[])
  for(const change of [p=>p.profile='other',p=>p.tree+=' ',p=>p.started=false,p=>p.state='Closed',
    p=>p.data.messages=-1,p=>p.data.messages=0,p=>p.data.last=null,p=>p.journal=[]]) {
    const bad=run.checkpoint()
    change(bad)
    assert.throws(()=>factory.restore(bad),TypeError)
  }
  const full=run.checkpoint()
  full.data.messages=Number.MAX_SAFE_INTEGER
  const limit=factory.restore(full)
  assert.throws(()=>limit.feed(message),TypeError)
  assert.deepEqual(limit.checkpoint(),full)
})

test('Echo official and generated histories agree across JSON restart at every boundary',async()=>{
  const cases=echoCases()
  assert.equal(cases.length,9)
  const traces=await chatTrace({tree:echoTree,cases},loadEcho)
  cases.forEach((scenario,i)=>checkChat(scenario,traces[i]))
})

test('renamed program executes supplied actions and binds checkpoints to the entire tree',async()=>{
  const variant=doubleEcho()
  const other=loadEcho(variant.tree)
  const [trace]=await chatTrace(variant,loadEcho)
  checkChat(variant.cases[0],trace)
  const run=other.create()
  run.feed({kind:'start'})
  const note={kind:'signal',name:'note',input:'first'}
  run.feed(note)
  assert.throws(()=>factory.restore(run.checkpoint()),TypeError)
  assert.throws(()=>other.restore(factory.create().checkpoint()),TypeError)
  const odd=run.checkpoint()
  odd.data.total=1
  assert.throws(()=>other.restore(odd),TypeError)
  const altered=variant.tree.states[0].rows[0].actions
  altered[1].value.value=3
  const third=loadEcho(variant.tree)
  assert.throws(()=>third.restore(run.checkpoint()),TypeError)
  assert.equal(run.feed(note).data.total,4)
  const changed=third.create()
  changed.feed({kind:'start'})
  assert.equal(changed.feed(note).data.total,3)
})

const cli=process.env.ALULA_CLI_038
test('Echo observations agree with native 0.38, including ignored messages and empty restart journals',{skip:!cli},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'echo-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'trace.alula.test.json')
  const tree=fileURLToPath(new URL('./echo/echo.alula.json',import.meta.url))
  const cases=echoCases()
  const traces=await chatTrace({tree:echoTree,cases},loadEcho)
  function compare(scenario,status,program=tree) {
    writeFileSync(path,JSON.stringify(scenario))
    const result=spawnSync(cli,['run',program,path],{encoding:'utf8',timeout:15000})
    assert.equal(result.status,status,result.stdout+result.stderr)
    if(status) assert.match(result.stdout+result.stderr,program===tree ? /journal:/ : /total/)
    else assert.equal(result.stdout.trim(),'ok')
  }
  cases.forEach((scenario,i)=>{
    scenario.steps.forEach((step,j)=>step.expect=traces[i][j][0])
    compare(scenario,0)
  })
  const variant=doubleEcho()
  const [other]=await chatTrace(variant,loadEcho)
  const program=join(dir,'double.alula.json')
  copyFileSync(new URL('./echo/journal.md',import.meta.url),join(dir,'journal.md'))
  writeFileSync(program,JSON.stringify(variant.tree))
  const [second]=variant.cases
  checkChat(second,other)
  second.steps.forEach((step,i)=>step.expect=other[i][0])
  compare(second,0,program)
  second.steps[1].expect.data.total=1
  compare(second,1,program)
  const scenario=cases.find(s=>s.steps.length===5)
  const ignored=scenario.steps[3].expect.journal
  scenario.steps[3].expect.journal=[]
  compare(scenario,1)
  scenario.steps[3].expect.journal=ignored
  scenario.steps[4].expect.journal=ignored
  compare(scenario,1)
})
