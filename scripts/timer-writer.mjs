// Test host. No atomic transaction spans sender and receiver.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {installedVariants} from './installed-sdk.mjs'

const [app,path,instance,mode]=process.argv.slice(2)
const {loadVariants}=await installedVariants(app)
const db=new DatabaseSync(path)
db.exec('PRAGMA busy_timeout=5000')
const {revision,tree,point}=db.prepare('SELECT * FROM sender WHERE instance=?').get(instance)
const run=loadVariants(JSON.parse(tree)).restore(JSON.parse(point))
const request=run.pending()
const ready=once(process,'message')
process.send({revision,queue:run.snapshot().queue})
const [command]=await ready
assert.equal(command,'go')

function apply() {
  const die=at=>{if(mode===at) process.kill(process.pid,'SIGKILL')}
  if(revision===2) {
    // At the deadline the first matching queued reply wins.
    run.advance(request.deadline-1000)
    run.pump()
  } else {
    assert.deepEqual(run.snapshot().queue,['send '+request.id])
    const key=JSON.stringify([instance,'send',request.id])
    const payload=JSON.stringify({...request.input,...(mode==='conflict'?{task:'changed'}:{})})
    db.exec('BEGIN IMMEDIATE')
    let receipt=db.prepare('SELECT * FROM receipt WHERE id=?').get(key)
    if(receipt && receipt.payload!==payload) {
      db.exec('ROLLBACK')
      return 'conflict'
    }
    if(!receipt || mode==='no-dedup') {
      const alternate=JSON.parse(tree).machine==='Dispatch'
      const input=revision===0?{case:alternate?'Again':'Retry',fields:{}}:
        {case:alternate?'Complete':'Done',fields:{text:'first'}}
      const answer=JSON.stringify({kind:'answer',name:'answer',request:request.id,input})
      db.prepare('INSERT INTO effects VALUES (?,?)').run(key,payload)
      if(!receipt) {
        db.prepare('INSERT INTO receipt VALUES (?,?,?)').run(key,payload,answer)
        receipt={answer}
      }
    }
    db.exec('COMMIT')
    die('receiver')
    run.dispatch()
    const event=JSON.parse(receipt.answer)
    if(revision===0) run.accept(event)
    else {
      run.deliver(event)
      run.deliver({...event,input:{...event.input,fields:{text:'second'}}})
    }
  }
  db.exec('BEGIN IMMEDIATE')
  const expected=mode==='no-cas'?'':' AND revision=?'
  const args=[revision+1,JSON.stringify(run.checkpoint()),instance]
  if(expected) args.push(revision)
  const result=db.prepare('UPDATE sender SET revision=?,point=? WHERE instance=?'+expected).run(...args)
  die('uncommitted')
  db.exec('COMMIT')
  die('sender')
  return result.changes===1?'applied':'stale'
}
const status=apply()
db.close()
process.send({status})
process.disconnect()
