// Independent replay oracle. The trusted manifest is held outside the failed store.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdtempSync,rmSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installedSDK} from './installed-sdk.mjs'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const encode=JSON.stringify
const hash=value=>sha(encode(value))

function scenario(writer, reader, version, machine) {
  const move=machine==='move'
  const path=version==='034' ? (move?'fixtures/move/move.json':'test/native-session/fixtures/note/note.alula.json')
    : 'test/native-session/fixtures/'+version+'/'+machine+'.json'
  const tree=JSON.parse(readFileSync(path))
  const original=writer.loadSession(tree).create()
  const opening=[move?'drop':'edit','order-123']
  const review = move ? [] : [['send']]
  const inputs=[opening,...review,['cancel'],[opening[0],'order-456'],...review,['confirm']]
  const records=inputs.map((input,i)=>{
    const step=original.transition(...input)
    assert.equal(step.status,'applied')
    const revision=i+1
    const action=step.snapshot.answer==null?null:{id:machine+'-'+revision,value:step.snapshot.answer}
    return {revision,input,action,checkpoint:original.checkpoint()}
  })
  const backup=records[0]
  const journal=records.slice(1).map(({checkpoint,...row})=>row)
  const effects=journal.flatMap(row=>row.action?[row.action]:[])
  const head=records.at(-1)
  assert.deepEqual(effects,[{id:machine+'-'+head.revision,value:'order-456'}])
  const dir=mkdtempSync(join(tmpdir(),'Alula journal '))
  const write=(name,value)=>writeFileSync(join(dir,name),encode(value))
  const read=name=>JSON.parse(readFileSync(join(dir,name)))
  const fingerprint=()=>readdirSync(dir).sort().map(f=>[f,sha(readFileSync(join(dir,f)))])
  const trust={tree:hash(tree),backup:hash(backup),journal:hash(journal),effects:hash(effects),
    last:head.revision,checkpoint:hash(head.checkpoint)}

  function restore(source=tree) {
    assert.equal(hash(source),trust.tree,'wrong tree')
    const saved=read('backup'), tail=read('journal'), ledger=read('effects')
    assert.equal(hash(saved),trust.backup,'damaged backup')
    assert.equal(hash(ledger),trust.effects,'damaged ledger')
    assert.equal(saved.revision+tail.length,trust.last,'missing tail')
    tail.forEach((row,i)=>assert.equal(row.revision,saved.revision+1+i,'revision gap'))
    assert.equal(hash(tail),trust.journal,'damaged journal')
    const session=reader.loadSession(source).resume(saved.checkpoint)
    for(const {input,action} of tail) {
      const step=session.transition(...input)
      assert.equal(step.status,'applied')
      assert.equal(step.snapshot.answer,action?.value??null)
      if(action) assert.deepEqual(ledger.filter(item=>item.id===action.id),[action])
    }
    const restored=session.checkpoint()
    assert.equal(hash(restored),trust.checkpoint,'invalid final state')
    return restored
  }
  try {
    write('backup',backup)
    write('journal',journal)
    write('effects',effects)
    const changed=structuredClone(head.checkpoint)
    changed.data[move?'pending':'note']='order-457'
    assert.deepEqual(reader.loadSession(tree).resume(changed).checkpoint(),changed)
    write('primary',changed)
    const verifyHead=checkpoint=>assert.equal(hash(checkpoint),trust.checkpoint,'invalid final state')
    // The broken reader trusts any well-typed record after a successful resume.
    const unsafe=reader.loadSession(tree).resume(read('primary')).checkpoint()
    assert.throws(()=>verifyHead(unsafe),/invalid final state/)
    const before=fingerprint()
    const result=restore()
    assert.deepEqual(result,head.checkpoint)
    assert.deepEqual(restore(),result)
    assert.deepEqual(fingerprint(),before)
    const faults=[
      ['backup',{...backup,revision:0},/damaged backup/],
      ['effects',[],/damaged ledger/],
      ['journal',journal.slice(0,-1),/missing tail/],
      ['journal',journal.toReversed(),/revision gap/],
      ['journal',journal.with(1,{...journal[1],input:[opening[0],'wrong']}),/damaged journal/]
    ]
    for(const [file,bad,reason] of faults){
      const clean=read(file)
      write(file,bad)
      const damaged=fingerprint()
      assert.throws(()=>restore(),reason)
      assert.deepEqual(fingerprint(),damaged)
      write(file,clean)
    }
    assert.throws(()=>restore({...tree,title:'foreign'}),/wrong tree/)
    assert.deepEqual(fingerprint(),before)
    write('recovered',result)
    const reopened=reader.loadSession(tree).resume(read('recovered'))
    verifyHead(reopened.checkpoint())
    assert.equal(reopened.transition('confirm').status,'ignored')
    assert.deepEqual(read('effects'),effects)
    assert.deepEqual(fingerprint().filter(([file])=>file!=='recovered'),before)
    return {version,machine,unsafeReadDetected:true,head:trust.last,refused:faults.length+1,checkpoint:trust.checkpoint}
  } finally {rmSync(dir,{recursive:true,force:true})}
}

try {
  const [a,b]=await Promise.all(process.argv.slice(2).map(installedSDK))
  const scenarios=[]
  for(const version of ['034','036','037','038']) for(const machine of ['move','note']) {
    scenarios.push({direction:'upgrade',...scenario(a,b,version,machine)})
    scenarios.push({direction:'rollback',...scenario(b,a,version,machine)})
  }
  console.log(encode({ok:true,scenarios}))
} catch(error) {
  console.log(encode({ok:false,error:error.stack}))
  process.exitCode=1
}
