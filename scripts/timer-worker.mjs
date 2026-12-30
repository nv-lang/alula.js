// Test host only. Sender and receiver commits are deliberately independent.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {installedVariants} from './installed-sdk.mjs'

const [app,dir,instance,stop,mode]=process.argv.slice(2)
const {loadVariants}=await installedVariants(app)
const path=join(dir,instance+'.json')
const {tree,point}=JSON.parse(readFileSync(path))
const run=loadVariants(tree).restore(point)
const request=run.pending()
if(run.snapshot().queue.includes('send '+request.id)) {
  const die=where=>{if(stop===where) process.kill(process.pid,'SIGKILL')}
  die('before')
  const db=new DatabaseSync(join(dir,'receiver.db'))
  const key=JSON.stringify([instance,'send',request.id])
  const payload=JSON.stringify(request.input)
  db.exec('BEGIN IMMEDIATE')
  const receipt=db.prepare('SELECT * FROM effects WHERE id=?').get(key)
  if(receipt && receipt.payload!==payload) {
    db.exec('ROLLBACK')
    db.close()
    process.exit(23)
  }
  if(!receipt || mode==='broken')
    db.prepare('INSERT INTO effects VALUES (?,?,?)').run(key,payload,'first')
  die('transaction')
  db.exec('COMMIT')
  db.close()
  die('receipt')
  run.dispatch()
  die('dispatch')
  writeFileSync(path+'.tmp',JSON.stringify({tree,point:run.checkpoint()}))
  renameSync(path+'.tmp',path)
  die('saved')
}
