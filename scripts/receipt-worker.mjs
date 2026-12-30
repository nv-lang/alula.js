// One delivery attempt from a persisted, pre-dispatch checkpoint.
// The receiver's retention clock is independent of the SDK deadline.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {installedVariants} from './installed-sdk.mjs'

const [app,path,instance,mode,program]=process.argv.slice(2)
const {loadVariants}=await installedVariants(app)
const db=new DatabaseSync(path)
db.exec('PRAGMA busy_timeout=5000')
const {tree,point}=db.prepare('SELECT * FROM staged WHERE program=?').get(program)
const factory=loadVariants(JSON.parse(tree))
const run=factory.restore(JSON.parse(point))
const {id,input}=run.pending()
const key=JSON.stringify([instance,'send',id])
const payload=JSON.stringify(input)
const ready=once(process,'message')
process.send({revision:0,queue:run.snapshot().queue})
const [command]=await ready
assert.equal(command,'go')

function receive() {
  db.exec('BEGIN IMMEDIATE')
  const {now}=db.prepare('SELECT now FROM clock').get()
  const prior=db.prepare('SELECT * FROM receipts WHERE id=?').get(key)
  if(prior) {
    if(prior.answer===null || now>=prior.expires) {
      // Keep the key even when the response is no longer available.
      db.prepare('UPDATE receipts SET payload=NULL,answer=NULL WHERE id=?').run(key)
      db.exec('COMMIT')
      return {kind:'expired'}
    }
    db.exec('COMMIT')
    if(prior.payload!==payload) return {kind:'conflict'}
    return {kind:'replay',answer:prior.answer}
  }
  const answer=JSON.stringify({kind:'answer',name:'answer',request:id,input:{
    case:program==='Variants'?'Done':'Complete',fields:{text:input.task}
  }})
  db.prepare('INSERT INTO effects VALUES (?,?)').run(key,payload)
  db.prepare('INSERT INTO receipts VALUES (?,?,?,?)').run(key,payload,answer,now+100)
  db.exec('COMMIT')
  if(mode==='receiver') process.kill(process.pid,'SIGKILL')
  return {kind:'first',answer}
}
const status=receive()
db.close()
if(status.answer) {
  run.dispatch()
  const resumed=factory.restore(JSON.parse(JSON.stringify(run.checkpoint())))
  resumed.deliver(JSON.parse(status.answer))
  const back=factory.restore(JSON.parse(JSON.stringify(resumed.checkpoint())))
  status.view=back.pump()
} else {
  assert.deepEqual(run.checkpoint(),JSON.parse(point))
}
process.send({status})
process.disconnect()
