import {callbackCases} from './local-callbacks.mjs'
import {rangeCases} from './local-ranges.mjs'
import {vectorCases,replayVectors} from './local-vectors.mjs'
// Three independent checks: source compilation, native scenario runner and
// the installed JS package, each compared with explicit expected results.
import {integerCases,replayIntegers} from './local-integers.mjs'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {installedLocal} from './installed-sdk.mjs'

const [app,cli]=process.argv.slice(2)
const dir=mkdtempSync(join(tmpdir(),'Alula local '))
const report={ok:false,scenarios:0,restarts:0,answers:{}}
function native(args,status=0) {
  const result=spawnSync(cli,args,{encoding:'utf8',timeout:30000})
  if(result.error) throw result.error
  assert.equal(result.status,status,result.stderr+result.stdout)
  return result.stdout.trim()
}
try {
  const {loadLocal}=await installedLocal(app)
  const factories={}
  for(const [name,path] of [['flags','test/admission/fixtures-038/flags'],['access','test/local/access']]) {
    const file=join(dir,name+'.alula.json')
    native(['compile',resolve(path+'.alula.md'),'-o',file,'--force'])
    const bytes=readFileSync(file)
    assert.deepEqual(bytes,readFileSync(path+(name==='flags'?'.json':'.alula.json')))
    factories[name]=loadLocal(JSON.parse(bytes))
  }
  const names=[]
  const hash=createHash('sha256')
  function scenario(key,events,expectedState,expectedAnswer) {
    const factory=factories[key]
    let run=factory.create()
    const steps=[]
    const feed=(event,expect)=>{
      steps.push({do:'feed',event,expect:{...expect,open:[],sent:[]}})
    }
    feed({kind:'start'},{state:key==='flags'?'Collect':'Draft',outcome:'none'})
    const seen=new Set()
    for(const [name,fields] of events) {
      seen.add(name)
      const snapshot=run.transition(name,fields).snapshot
      const data=key==='flags'?{saw_work:seen.has('work_waiting'),saw_slot:seen.has('slot_available')}
        : {verified:fields.valid,role:fields.mode,reason:fields.note}
      const state=key==='flags'?'Collect':'Draft'
      assert.deepEqual(snapshot,{state,data,answer:null})
      const expect={state,outcome:'none',data}
      feed({kind:'signal',name,...(fields?{input:fields}:{})},expect)
      run=factory.resume(JSON.parse(JSON.stringify(run.checkpoint())))
      assert.deepEqual(run.snapshot(),snapshot)
      steps.push({do:'restart',expect:{...expect,open:[],sent:[]}})
      report.restarts++
    }
    const name=key==='flags'?'decide':'submit'
    const result=run.transition(name)
    assert.equal(result.status,'applied')
    assert.equal(result.snapshot.state,expectedState)
    assert.deepEqual(result.snapshot.answer,expectedAnswer)
    feed({kind:'signal',name},{state:expectedState,outcome:'answer:'+JSON.stringify(expectedAnswer)})
    report.answers[expectedState]=(report.answers[expectedState]??0)+1
    const file=join(dir,key+'-'+report.scenarios+'.alula.test.json')
    const bytes=JSON.stringify({kind:'test',machine:factory.describe().machine,name:'local '+report.scenarios,start_at:1000,steps})
    writeFileSync(file,bytes)
    hash.update(bytes)
    names.push('ok '+file)
    report.scenarios++
  }
  for(let length=0;length<=5;length++) for(let mask=0;mask<2**length;mask++) {
    const events=Array.from({length},(_,i)=>[mask&(1<<i)?'work_waiting':'slot_available'])
    const [state,name]=mask===0?['NoWork','Idle']:mask===2**length-1?['NoSlot','Defer']:['TryReserve','Reserve']
    scenario('flags',events,state,{$variant:'Plan',name})
  }
  for(const valid of [false,true]) for(const role of ['Guest','Member']) for(const note of ['','🪶']) {
    const fields={valid,mode:{$variant:'Role',name:role},note}
    const [state,name]=valid && role==='Member'?['Accepted','Approve']:note?['Pending','Review']:['Refused','Deny']
    scenario('access',[['set',fields]],state,{$variant:'Result',name})
  }
  const lines=native(['test',dir,'-v']).split(/\r?\n/)
  assert.equal(lines.pop(),'71 of 71 tests passed')
  assert.deepEqual(lines.sort(),names.sort())
  const file=join(dir,'flags-0.alula.test.json')
  const broken=JSON.parse(readFileSync(file))
  broken.steps.at(-1).expect.state='TryReserve'
  writeFileSync(file,JSON.stringify(broken))
  native(['run',join(dir,'flags.alula.json'),file],1)
  report.wrongStateRefused=true
  report.digest=hash.digest('hex')
  const trees={},cases=integerCases(),expected=[]
  for(const key of ['ledger','balance']){
    const file=join(dir,key+'.alula.json')
    native(['compile',resolve('test/local/'+key+'.alula.md'),'-o',file,'--force'])
    assert.deepEqual(readFileSync(file),readFileSync('test/local/'+key+'.alula.json'))
    trees[key]=JSON.parse(readFileSync(file))
  }
  report.integers=await replayIntegers({trees,cases},loadLocal)
  for(const name of names) rmSync(name.slice(3))
  for(const [i,{key,steps}] of cases.entries()){
    const name=join(dir,'integer-'+i+'.alula.test.json')
    writeFileSync(name,JSON.stringify({kind:'test',machine:trees[key].machine,name:'integer '+i,start_at:1000,steps}))
    expected.push('ok '+name)
  }
  const all=native(['test',dir,'-v']).split(/\r?\n/)
  assert.equal(all.pop(),'170 of 170 tests passed')
  assert.deepEqual(all.sort(),expected.sort())
  const bad=join(dir,'integer-0.alula.test.json')
  const fault=JSON.parse(readFileSync(bad))
  fault.steps.at(-1).expect.outcome='answer:999'
  writeFileSync(bad,JSON.stringify(fault))
  native(['run',join(dir,'ledger.alula.json'),bad],1)
  report.wrongIntegerRefused=true
  function checkLists(keys,cases,previous) {
    const trees={},expected=[]
    for(const key of keys){
      const file=join(dir,key+'.alula.json')
      native(['compile',resolve('test/local/'+key+'.alula.md'),'-o',file,'--force'])
      assert.deepEqual(readFileSync(file),readFileSync('test/local/'+key+'.alula.json'))
      trees[key]=JSON.parse(readFileSync(file))
    }
    for(const name of previous) rmSync(name.slice(3))
    for(const [i,{key,steps}] of cases.entries()){
      // The native runner takes the sole field directly. loadLocal uses named fields.
      for(const {event} of steps) if(event?.input) event.input=event.input.values
      const name=join(dir,'vector-'+i+'.alula.test.json')
      writeFileSync(name,JSON.stringify({kind:'test',machine:trees[key].machine,name:'vector '+i,start_at:1000,steps}))
      expected.push('ok '+name)
    }
    const all=native(['test',dir,'-v']).split(/\r?\n/)
    assert.equal(all.pop(),'108 of 108 tests passed')
    assert.deepEqual(all.sort(),expected.sort())
    const bad=join(dir,'vector-0.alula.test.json')
    const fault=JSON.parse(readFileSync(bad))
    fault.steps.at(-1).expect.outcome='answer:[999]'
    writeFileSync(bad,JSON.stringify(fault))
    native(['run',join(dir,keys[0]+'.alula.json'),bad],1)
    return {trees,expected}
  }
  const vectors=checkLists(['scores','labels','switches'],vectorCases(),expected)
  report.vectors=await replayVectors({trees:vectors.trees,cases:vectorCases()},loadLocal)
  report.wrongVectorRefused=true
  const callbacks=checkLists(['totals','tokens','poll'],callbackCases(),vectors.expected)
  const ranges=checkLists(['window','fence','offsets'],rangeCases(),callbacks.expected)
  report.callbacks=await replayVectors({trees:callbacks.trees,cases:callbackCases()},loadLocal)
  report.ranges=await replayVectors({trees:ranges.trees,cases:rangeCases()},loadLocal)
  report.wrongCallbackRefused=true
  report.wrongRangeRefused=true
  report.ok=true
} catch(error) {report.error=error.stack;process.exitCode=1}
finally {rmSync(dir,{recursive:true,force:true})}
console.log(JSON.stringify(report))
