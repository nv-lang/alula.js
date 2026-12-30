import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installedVariants} from './installed-sdk.mjs'
import {timerEffects} from './variant-cases.mjs'
import {writers} from './timer-writers.mjs'

export async function reconcile(app,other=app) {
  const {loadVariants}=await installedVariants(app)
  const dir=mkdtempSync(join(tmpdir(),'reconcile-'))
  const results=[]
  try {
    for(const alternate of [false,true]) {
      const {tree,cases}=timerEffects(alternate)
      const id=tree.machine
      const trace=cases.find(s=>s.name==='reconcile cancellation')
      const factory=loadVariants(tree)
      const restore=m=>factory.restore(JSON.parse(JSON.stringify(m.checkpoint())))
      const staged=factory.create({startAt:trace.start_at})
      staged.accept(trace.steps[0].event)
      const pending=restore(staged)
      pending.advance(trace.steps[2].ms)
      const prior=pending.checkpoint()
      pending.accept(trace.steps[3].event)
      const cancelled=restore(pending).checkpoint()
      const before=join(dir,id+'.json'),proof=join(dir,id+'-cancel.json')
      writeFileSync(before,JSON.stringify({tree,owner:id,point:prior}))
      writeFileSync(proof,JSON.stringify({instance:id,point:cancelled}))
      function access(path,fn) {
        const db=new DatabaseSync(path)
        try { return fn(db) } finally { db.close() }
      }
      const base=join(dir,id+'.db')
      access(base,db=>{
        db.exec('CREATE TABLE streams(instance TEXT PRIMARY KEY,high INTEGER NOT NULL);'+
          'CREATE TABLE recent(instance TEXT,seq INTEGER,payload TEXT,answer TEXT,PRIMARY KEY(instance,seq));'+
          'CREATE TABLE effects(instance TEXT,seq INTEGER);'+
          'CREATE TABLE ledger(instance TEXT,seq INTEGER,delta INTEGER);'+
          'CREATE TRIGGER reserve AFTER INSERT ON effects BEGIN INSERT INTO ledger VALUES(new.instance,new.seq,1);END;'+
          'CREATE TABLE resolved(instance TEXT,seq INTEGER,payload TEXT,action TEXT,PRIMARY KEY(instance,seq));'+
          'CREATE TABLE sender(instance TEXT PRIMARY KEY,revision INTEGER,tree TEXT,prior TEXT,point TEXT)')
        db.prepare('INSERT INTO streams VALUES (?,0)').run(id)
        db.prepare('INSERT INTO sender VALUES (?,0,?,?,?)')
          .run(id,JSON.stringify(tree),JSON.stringify(prior),JSON.stringify(cancelled))
      })
      const read=path=>access(path,db=>({
        sender:db.prepare('SELECT * FROM sender').get(),
        receipts:db.prepare('SELECT * FROM recent').all(),
        decisions:db.prepare('SELECT * FROM resolved').all(),
        ledger:db.prepare('SELECT delta FROM ledger ORDER BY rowid').all().map(row=>row.delta)
      }))
      const clone=(path,label)=>{
        const copy=path+'.'+label
        copyFileSync(path,copy)
        return copy
      }
      const race=path=>writers(path,id,0,[[app,'normal'],[other,'normal']],async pair=>{
        assert.deepEqual((await Promise.all(pair.map(h=>h.go()))).sort(),['ack','stale'])
      },'./reconcile-worker.mjs',['cancel agent-1'])
      const original=(path,mode,skip=false)=>writers(path,id,1,[[app,mode,before,skip?proof:'']],
        ([h])=>h.go(),'./window-worker.mjs',['send agent-1'])
      const resolve=(path,mode='normal',revision=0)=>writers(path,id,revision,[[other,mode]],
        ([h])=>h.go(),'./reconcile-worker.mjs',revision?[]:['cancel agent-1'])
      async function hold(path) {
        const state=read(path)
        assert.equal(await resolve(path),'hold')
        assert.deepEqual(read(path),state)
      }
      await hold(base)
      const conflict=clone(base,'conflict')
      assert.equal((await original(conflict,'conflict')).kind,'first')
      await hold(conflict)
      const retired=clone(base,'retired')
      access(retired,db=>db.exec('UPDATE streams SET high=9'))
      assert.equal((await original(retired,'normal')).kind,'retired')
      await hold(retired)
      for(const skip of [false,true]) {
        const path=clone(base,skip?'skip':'send')
        // Simulate loss of the very first receiver response.
        assert.equal(await original(path,'receiver',skip),'receiver')
        const committed=read(path)
        assert.deepEqual(committed.ledger,skip?[]:[1])
        assert.equal(committed.receipts.length,1)
        assert.equal((await original(path,'normal',!skip)).kind,'conflict')
        const initial=clone(path,'initial-race')
        await race(initial)
        assert.equal(await resolve(path,'uncommitted'),'uncommitted')
        assert.deepEqual(read(path),committed)
        const verifyLedger=state=>assert.deepEqual(state.ledger,skip?[]:[1,-1],'reservation history')
        if(!skip) {
          const broken=clone(path,'local')
          assert.equal(await resolve(broken,'local-only'),'ack')
          assert.throws(()=>verifyLedger(read(broken)),/reservation history/)
        }
        assert.equal(await resolve(path,'receiver'),'receiver')
        const decided=read(path)
        verifyLedger(decided)
        assert.deepEqual(decided.sender,committed.sender)
        assert.deepEqual(decided.receipts,committed.receipts)
        assert.deepEqual(decided.decisions.map(r=>r.action),[skip?'skipped':'released'])
        assert.equal(await resolve(path,'receiver'),'receiver')
        assert.deepEqual(read(path),decided)
        if(!skip) {
          const broken=clone(path,'double')
          assert.equal(await resolve(broken,'double-release'),'ack')
          assert.deepEqual(read(broken).ledger,[1,-1,-1])
          assert.throws(()=>verifyLedger(read(broken)),/reservation history/)
        }
        const mismatch=clone(path,'mismatch')
        access(mismatch,db=>db.prepare('UPDATE resolved SET payload=?').run('changed'))
        await hold(mismatch)
        const pruned=clone(path,'pruned')
        access(pruned,db=>db.exec('DELETE FROM recent'))
        assert.equal(await resolve(pruned),'ack')
        verifyLedger(read(pruned))
        const lost=clone(path,'lost')
        assert.equal(await resolve(lost,'sender'),'sender')
        assert.equal(await resolve(lost,'normal',1),'finished')
        await race(path)
        const final=read(path)
        assert.deepEqual(final,read(lost))
        assert.deepEqual(final,read(initial))
        assert.deepEqual(final.sender,read(pruned).sender)
        verifyLedger(final)
        assert.equal(final.sender.revision,1)
        assert.deepEqual(final.decisions,decided.decisions)
        const back=factory.restore(JSON.parse(final.sender.point))
        back.feed(trace.steps[7].event)
        const view=restore(back).dispatch()
        for(const [key,value] of Object.entries(trace.steps.at(-1).expect)) assert.deepEqual(view[key],value)
        results.push({id,action:final.decisions[0].action,ledger:final.ledger,pruned:true,races:2,
          lostAck:true,staleRefused:true,controls:skip?[]:['local-only','double-release']})
      }
    }
    return results
  } finally { rmSync(dir,{recursive:true,force:true}) }
}
