// SQLite receiver fixture for the ordered agent-N stream. The archive of
// test checkpoints is sender input, never a receiver deduplication index.
import {isDeepStrictEqual} from 'node:util'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {installedVariants} from './installed-sdk.mjs'

const [app,path,instance,mode,file,proof]=process.argv.slice(2)
const {loadVariants}=await installedVariants(app)
const {tree,point,owner}=JSON.parse(readFileSync(file))
const factory=loadVariants(tree)
const run=factory.restore(point)
const {id,input}=run.pending()
const seq=Number(/^agent-([1-9][0-9]*)$/.exec(id)?.[1])
assert.ok(Number.isSafeInteger(seq))
// The host supplies trusted checkpoints from the same instance. Require
// exactly one accepted transition followed by canonical restart pruning.
function provesSkip() {
  const after=JSON.parse(readFileSync(proof))
  if(owner!==instance || after.instance!==instance) return false
  const event=after.point?.history?.at?.(-1)
  if(event?.kind!=='accept'||event.event?.request!==id) return false
  const previous=factory.restore(point)
  if(!previous.snapshot().queue.includes('send '+id)) return false
  try { previous.accept(event.event) } catch(error) {
    if(error instanceof TypeError) return false
    throw error
  }
  const recovered=factory.restore(previous.checkpoint())
  const reason=event.event.kind==='timeout'?
    recovered.snapshot().queue.includes('cancel '+id):
    recovered.pending()?.id==='agent-'+(seq+1)
  return reason && !recovered.snapshot().queue.includes('send '+id) &&
    isDeepStrictEqual(recovered.checkpoint(),after.point)
}
const payload=proof?'skip':JSON.stringify(mode==='conflict'?{...input,task:'changed'}:input)
const ready=once(process,'message')
process.send({revision:seq,queue:run.snapshot().queue})
assert.equal((await ready)[0],'go')
const db=new DatabaseSync(path)
db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE')
function receive() {
  if(proof && mode!=='unchecked' && !provesSkip()) return {kind:'invalid'}
  const stream=db.prepare('SELECT high FROM streams WHERE instance=?').get(instance)
  if(!stream) return {kind:'unknown'}
  const row=db.prepare('SELECT * FROM recent WHERE instance=? AND seq=?').get(instance,seq)
  if(row) return row.payload===payload?{kind:'replay',answer:row.answer}:{kind:'conflict'}
  if(seq<=stream.high && mode!=='no-fence') return {kind:'retired'}
  if(seq>stream.high+1 && mode!=='no-gap') return {kind:'gap'}
  const alt=tree.machine==='Dispatch'
  const value=seq===8?{case:alt?'Complete':'Done',fields:{text:'final'}}:
    {case:alt?'Again':'Retry',fields:{}}
  const answer=proof?null:JSON.stringify({kind:'answer',name:'answer',request:id,input:value})
  // Effects is a write-only test oracle. Only streams and recent are read.
  if(!proof) db.prepare('INSERT INTO effects VALUES (?,?)').run(instance,seq)
  db.prepare('INSERT INTO recent VALUES (?,?,?,?)').run(instance,seq,payload,answer)
  db.prepare('UPDATE streams SET high=? WHERE instance=?').run(seq,instance)
  db.prepare('DELETE FROM recent WHERE instance=? AND seq<=?').run(instance,seq-3)
  if(mode==='uncommitted') process.kill(process.pid,'SIGKILL')
  return {kind:'first',answer}
}
const status=receive()
db.exec('COMMIT')
if(mode==='receiver') process.kill(process.pid,'SIGKILL')
db.close()
process.send({status})
process.disconnect()
