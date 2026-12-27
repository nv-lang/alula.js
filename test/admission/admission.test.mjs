import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {load,loadDecision} from 'alula'
import {assertContract} from 'alula/contract'
import {admissionInterface} from '../../scripts/admission-interface.mjs'
import {loadSession,sessionProfile} from 'alula/session'

const dir = fileURLToPath(new URL('./fixtures/',import.meta.url))
const read = name => JSON.parse(readFileSync(join(dir,name+'.json')))
const scenario = name => read(name+'.alula.test')
const hashes = {
  choose:'c63cbe3996ea34850f626715f541daf7c84649f1ea2524fd344b99c766f0984d',
  flags:'5af37b666ac5a8fc3ea875374bd4385768ab331f5bee798c973c27f7a588d142'
}
const cases = [
  ['empty-available','Empty','Available',1,'NoWork','Idle'],
  ['empty-full','Empty','Full',1,'NoWork','Idle'],
  ['waiting-full','Waiting','Full',2,'NoSlot','Defer'],
  ['waiting-available','Waiting','Available',3,'TryReserve','Reserve']
]

test('the 0.35 compiler artifacts and six original Admission scenarios are pinned',()=>{
  for (const [file,hash] of Object.entries(hashes)) {
    const bytes = readFileSync(join(dir,file+'.json'))
    assert.equal(createHash('sha256').update(bytes).digest('hex'),hash)
    assert.equal(JSON.parse(bytes).alula_version,'0.35')
  }
  assert.deepEqual(readdirSync(dir).filter(n=>n.endsWith('.alula.test.json')).sort(),
    [...cases.map(([name])=>name),'missing-capacity','mixed-observations'].map(n=>n+'.alula.test.json').sort())
})

test('four complete observations agree on the typed result and final state',()=>{
  const decide = assertContract(loadDecision(read('choose')),admissionInterface())
  const spec = decide.describe()
  assert.equal(spec.machine,'Admission')
  assert.equal(spec.profile,'alula/decision/1')
  assert.equal(spec.revision,1)
  assert.equal(spec.alula_version,'0.35')
  assert.equal(spec.ends.result,'Plan')
  assert.deepEqual(spec.input.fields,[{name:'backlog',type:'Backlog'},{name:'capacity',type:'Capacity'}])
  for (const [name,backlog,capacity,row,end,plan] of cases) {
    const {steps,machine} = scenario(name)
    assert.equal(machine,spec.machine)
    assert.equal(steps.length,1)
    const [{event,expect}] = steps
    assert.deepEqual(event,{kind:'start',input:{
      backlog:{$variant:'Backlog',name:backlog,fields:{}},
      capacity:{$variant:'Capacity',name:capacity,fields:{}}
    }})
    const result={$variant:'Plan',name:plan}
    assert.deepEqual(expect,{state:end,outcome:'answer:'+JSON.stringify(result),open:[],sent:[]})
    const input = Object.freeze({backlog,capacity})
    assert.deepEqual(decide(input),result)
    assert.deepEqual(decide.explain(input),{fork:'Choose',row,end,result})
  }
})

test('incomplete or foreign facts never allow a reservation',()=>{
  const decide = loadDecision(read('choose'))
  const [{event,expect}] = scenario('missing-capacity').steps
  assert.equal(expect.outcome,'refusal:NoResult')
  assert.deepEqual(expect.journal,[{code:'input_rejected',params:{reason:'missing',field:'capacity'}}])
  const missing = Object.fromEntries(Object.entries(event.input).map(([k,v])=>[k,v.name]))
  assert.deepEqual(missing,{backlog:'Waiting'})
  const full = {backlog:'Waiting',capacity:'Available'}
  const bad = [missing,{capacity:'Available'},null,[],{...full,extra:true},scenario('waiting-available').steps[0].event.input]
  for (const key of Object.keys(full)) {
    for (const value of [undefined,null,false,0,'','Missing']) bad.push({...full,[key]:value})
  }
  for (const run of [decide,decide.explain]) for (const input of bad)
    assert.throws(()=>run(input),TypeError)
  assert.equal(decide({backlog:'Waiting',capacity:'Full'}).name,'Defer')
})

test('an appeal accumulating two flags across restart is outside both JS profiles',()=>{
  const {steps,machine}=scenario('mixed-observations')
  const tree=read('flags')
  assert.equal(machine,tree.machine)
  assert.ok(steps.some(step=>step.do==='restart'))
  assert.equal(steps.at(-1).expect.state,'TryReserve')
  for (const fn of [loadDecision,loadSession]) assert.throws(()=>fn(tree),TypeError)
})

test('0.35 requires the complete named profile and keeps earlier readers separate',()=>{
  const task=JSON.parse(readFileSync(new URL('../../fixtures/kanban/task.json',import.meta.url)))
  const move=JSON.parse(readFileSync(new URL('../../fixtures/move/move.json',import.meta.url)))
  assert.equal(loadDecision(task).describe().alula_version,'0.34')
  assert.equal(loadDecision(task)({phase:'Todo',input_event:'Start'}).name,'InProgress')
  assert.equal(loadSession(move).describe().profile,sessionProfile)
  assert.equal(sessionProfile,'alula/session/1')
  assert.throws(()=>load(read('choose')),TypeError)
  assert.throws(()=>loadSession({...move,alula_version:'0.35'}),TypeError)
  for (const version of ['0.33','0.35.0','0.36','1','',0.35,null,false,undefined])
    assert.throws(()=>loadDecision({...read('choose'),alula_version:version}),TypeError)
  for (const mutate of [
    x=>x.types.variants[0].values=[['Empty','empty']],
    x=>x.states[0].rows[0].cond.right.name='Missing',
    x=>x.states[0].rows[0].cond.op='in',
    x=>x.states[0].rows[1].event.kind='signal',
    x=>x.states[0].rows[1].actions=[{do:'send'}],
    x=>x.input.fields[0].optional=true,
    x=>x.parties.push({name:'effect',kind:'service'}),
    x=>x.ends.rows[0].answer.value.name='Other'
  ]) {
    const changed=read('choose')
    mutate(changed)
    assert.throws(()=>loadDecision(changed),TypeError)
  }
})

const cli = process.env.ALULA_CLI_035
test('compile both sources byte for byte and run the native rejection and counterexample',
    {skip:!cli && 'Set ALULA_CLI_035 to the native 0.35.0 compiler'}, t=>{
  const tmp=mkdtempSync(join(tmpdir(),'admission native '))
  t.after(()=>rmSync(tmp,{recursive:true,force:true}))
  function call(args,code=0) {
    const r=spawnSync(cli,args,{encoding:'utf8',timeout:30000})
    assert.equal(r.status,code,r.error?.message ?? (r.stdout+r.stderr).slice(-1400))
    return r.stdout+r.stderr
  }
  assert.match(call(['--version']),/\balula 0\.35\.0\b/)
  for (const item of Object.keys(hashes)) {
    const out=join(tmp,item+'.json')
    call(['compile',join(dir,item+'.alula.md'),'-o',out])
    assert.deepEqual(readFileSync(out),readFileSync(join(dir,item+'.json')))
  }
  const output=call(['test',dir,'-v']).replaceAll('\r','')
  assert.equal(output.trimEnd().split('\n').at(-1),'6 of 6 tests passed')
  const ok=output.split('\n').filter(s=>s.startsWith('ok ')).map(s=>s.split(/[\\/]/).at(-1))
  assert.deepEqual(ok.sort(),readdirSync(dir).filter(f=>f.endsWith('.alula.test.json')).sort())
  // The native reader of a start event ignores surplus top-level fields.
  // The closed named JS profile rejects them, even on an otherwise valid input.
  const extra=scenario('waiting-full')
  extra.steps[0].event.input.allowed=true
  const extraPath=join(tmp,'extra.alula.test.json')
  writeFileSync(extraPath,JSON.stringify(extra))
  assert.match(call(['run',join(tmp,'choose.json'),extraPath]),/\bok\b/)
  assert.throws(()=>loadDecision(read('choose'))({backlog:'Waiting',capacity:'Full',allowed:true}),TypeError)
  const wrong=scenario('waiting-full')
  wrong.steps[0].expect.state='TryReserve'
  wrong.steps[0].expect.outcome='answer:{"$variant":"Plan","name":"Reserve"}'
  const test=join(tmp,'negative.alula.test.json')
  writeFileSync(test,JSON.stringify(wrong))
  const report=call(['run',join(tmp,'choose.json'),test],1)
  assert.match(report,/expected TryReserve, got NoSlot/)
  assert.match(report,/Defer/)
})
