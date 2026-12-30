// Test host only. The receiver can release a reservation. Sender progress
// is a separate commit and must never precede a durable receiver decision.
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {installedVariants} from './installed-sdk.mjs'

const [app,path,instance,mode]=process.argv.slice(2)
const {loadVariants}=await installedVariants(app)
const db=new DatabaseSync(path)
db.exec('PRAGMA busy_timeout=5000')
const sender=db.prepare('SELECT * FROM sender WHERE instance=?').get(instance)
const factory=loadVariants(JSON.parse(sender.tree))
const run=factory.restore(JSON.parse(sender.point))
const prior=factory.restore(JSON.parse(sender.prior))
const {id,input}=prior.pending()
assert.equal(id,'agent-1')
const payload=JSON.stringify(input)
const ready=once(process,'message')
process.send({revision:sender.revision,queue:run.snapshot().queue})
assert.equal((await ready)[0],'go')

function resolve() {
  if(sender.revision===1) return 'finished'
  assert.deepEqual(run.snapshot().queue,['cancel '+id])
  prior.accept({kind:'timeout',name:'timeout',request:id})
  const expected=factory.restore(prior.checkpoint())
  assert.deepEqual(expected.checkpoint(),run.checkpoint())
  db.exec('BEGIN IMMEDIATE')
  const receipt=db.prepare('SELECT * FROM recent WHERE instance=? AND seq=1').get(instance)
  const decision=db.prepare('SELECT * FROM resolved WHERE instance=? AND seq=1').get(instance)
  if(decision) {
    if(decision.payload!==payload) return hold()
    if(mode==='double-release') release()
  } else {
    if(!receipt || (receipt.payload!==payload && receipt.payload!=='skip')) return hold()
    const sent=receipt.payload===payload
    if(sent && mode!=='local-only') release()
    db.prepare('INSERT INTO resolved VALUES (?,1,?,?)').run(instance,payload,sent?'released':'skipped')
  }
  if(mode==='uncommitted') process.kill(process.pid,'SIGKILL')
  db.exec('COMMIT')
  if(mode==='receiver') process.kill(process.pid,'SIGKILL')
  run.dispatch()
  const changed=db.prepare('UPDATE sender SET point=?,revision=1 WHERE instance=? AND revision=0')
    .run(JSON.stringify(run.checkpoint()),instance)
  if(mode==='sender') process.kill(process.pid,'SIGKILL')
  return changed.changes?'ack':'stale'
}
function release() {
  db.prepare('INSERT INTO ledger VALUES (?,1,-1)').run(instance)
}
function hold() {
  db.exec('ROLLBACK')
  return 'hold'
}
const status=resolve()
db.close()
process.send({status})
process.disconnect()
