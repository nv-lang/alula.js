import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {copyFileSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {installedVariants} from './installed-sdk.mjs'
import {timerEffects} from './variant-cases.mjs'
import {writers} from './timer-writers.mjs'

export async function timerReceipts(app,other=app) {
  const {loadVariants}=await installedVariants(app)
  const dir=mkdtempSync(join(tmpdir(),'timer-receipts-'))
  const programs=['Variants','Dispatch']
  const payloads=[{task:'go',tries:0},{task:'dispatch',attempts:0}]
  const results=[]
  try {
    for(const order of ['race',0,1]) {
      const file=join(dir,order+'.db')
      function access(fn,path=file) {
        const db=new DatabaseSync(path)
        try { return fn(db) } finally { db.close() }
      }
      access(db=>{
        db.exec('CREATE TABLE staged(program TEXT PRIMARY KEY,tree TEXT,point TEXT);'+
          'CREATE TABLE receipts(id TEXT PRIMARY KEY,payload TEXT,answer TEXT,expires INTEGER);'+
          'CREATE TABLE effects(id TEXT,payload TEXT);CREATE TABLE clock(now INTEGER);INSERT INTO clock VALUES(1000)')
        for(const alternate of [false,true]) {
          const {tree}=timerEffects(alternate)
          const run=loadVariants(tree).create({startAt:1000})
          run.accept({kind:'start'})
          db.prepare('INSERT INTO staged VALUES (?,?,?)').run(tree.machine,JSON.stringify(tree),JSON.stringify(run.checkpoint()))
        }
      })
      const key=JSON.stringify(['shared','send','agent-1'])
      const read=(path=file)=>access(db=>({
        receipt:db.prepare('SELECT * FROM receipts WHERE id=?').get(key),
        effects:db.prepare('SELECT * FROM effects WHERE id=?').all(key)
      }),path)
      const clock=now=>access(db=>db.prepare('UPDATE clock SET now=?').run(now))
      const spec=(i,mode='normal')=>[i?other:app,mode,programs[i]]
      const group=(specs,action,path=file,id='shared')=>writers(path,id,0,specs,action,'./receipt-worker.mjs')
      const attempt=(i,path,id)=>group([spec(i)],([h])=>h.go(),path,id)
      const validate=(result,i,kind)=>{
        assert.equal(result.kind,kind)
        assert.equal(result.view.outcome,'answer:'+payloads[i].task)
        assert.deepEqual(result.view.sent,['agent-1'])
        assert.deepEqual(result.view.queue,[])
        assert.deepEqual(result.view.cancelled,[])
      }
      let winner=order
      if(order==='race') {
        const responses=await group([spec(0),spec(1)],pair=>Promise.all(pair.map(h=>h.go())))
        winner=responses.findIndex(r=>r.kind==='first')
        assert.notEqual(winner,-1)
        validate(responses[winner],winner,'first')
        assert.deepEqual(responses[1-winner],{kind:'conflict'})
      } else {
        // Both workers have restored their points before the first commit.
        await group([spec(order,'receiver'),spec(1-order)],async ([first,second])=>{
          assert.equal(await first.go(),'receiver')
          assert.deepEqual(await second.go(),{kind:'conflict'})
        })
      }
      const saved=read()
      const once=path=>assert.equal(read(path).effects.length,1,'duplicate after expiry')
      once(file)
      assert.equal(saved.receipt.expires,1100)
      assert.deepEqual(JSON.parse(saved.receipt.payload),payloads[winner])
      assert.equal(saved.effects[0].payload,saved.receipt.payload)
      clock(1099)
      const replay=await attempt(winner)
      validate(replay,winner,'replay')
      assert.equal(replay.answer,saved.receipt.answer)
      assert.deepEqual(await attempt(1-winner),{kind:'conflict'})
      assert.deepEqual(read(),saved)
      // Both workers start before expiry and submit at the exact boundary.
      await group([spec(0),spec(1)],async pair=>{
        clock(1100)
        assert.deepEqual(await Promise.all(pair.map(h=>h.go())),[{kind:'expired'},{kind:'expired'}])
      })
      const retired=read()
      assert.deepEqual(retired.effects,saved.effects)
      assert.equal(retired.receipt.answer,null)
      assert.equal(retired.receipt.payload,null)
      clock(1101)
      for(const i of [winner,1-winner]) assert.deepEqual(await attempt(i),{kind:'expired'})
      assert.deepEqual(read(),retired)
      validate(await attempt(1-winner,file,'other'),1-winner,'first')
      const otherKey=JSON.stringify(['other','send','agent-1'])
      access(db=>{
        const effects=db.prepare('SELECT payload FROM effects WHERE id=?').all(otherKey)
        assert.equal(effects.length,1)
        assert.deepEqual(JSON.parse(effects[0].payload),payloads[1-winner])
      })
      assert.deepEqual(read(),retired)
      // Deleting even the retired key allows an old checkpoint to fire again.
      const broken=file+'.broken'
      copyFileSync(file,broken)
      access(db=>db.prepare('DELETE FROM receipts WHERE id=?').run(key),broken)
      validate(await attempt(winner,broken),winner,'first')
      assert.equal(read(broken).effects.length,2)
      assert.throws(()=>once(broken),/duplicate after expiry/)
      once(file)
      results.push({order,winner:programs[winner],effects:1,replayed:true,expired:4,isolated:true,duplicateDetected:true})
    }
    return results
  } finally { rmSync(dir,{recursive:true,force:true}) }
}
