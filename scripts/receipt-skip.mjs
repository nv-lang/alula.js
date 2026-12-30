// Ordered receiver exercise. The sender's archived checkpoints are test
// inputs. Replaying a transition checks consistency, not author identity.
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installedVariants} from './installed-sdk.mjs'
import {timerEffects} from './variant-cases.mjs'
import {writers} from './timer-writers.mjs'

export async function receiptSkip(app,other=app) {
  const {loadVariants}=await installedVariants(app)
  const dir=mkdtempSync(join(tmpdir(),'receipt-skip-'))
  const results=[]
  try {
    for(const alternate of [false,true]) {
      const {tree,cases}=timerEffects(alternate)
      const id=tree.machine
      const trace=cases.find(s=>s.name==='retire unsent')
      const factory=loadVariants(tree)
      let run=factory.create({startAt:1000})
      run.accept(trace.steps[0].event)
      const events=trace.steps.filter(s=>s.do==='accept')
      const archive=(name,obj)=>{
        const file=join(dir,id+name+'.json')
        writeFileSync(file,JSON.stringify(obj))
        return file
      }
      const points=[],proofs=[]
      const restart=()=>{run=factory.restore(JSON.parse(JSON.stringify(run.checkpoint())))}
      const fresh=name=>{
        const file=join(dir,id+name+'.db')
        const db=new DatabaseSync(file)
        db.exec('CREATE TABLE streams(instance TEXT PRIMARY KEY,high INTEGER NOT NULL);'+
          'CREATE TABLE recent(instance TEXT,seq INTEGER,payload TEXT,answer TEXT,PRIMARY KEY(instance,seq));'+
          'CREATE TABLE effects(instance TEXT,seq INTEGER)')
        db.prepare('INSERT INTO streams VALUES (?,0)').run(id)
        db.close()
        return file
      }
      const path=fresh('main')
      function read(file=path) {
        const db=new DatabaseSync(file,{readOnly:true})
        try {
          return {high:db.prepare('SELECT high FROM streams').get().high,
            rows:db.prepare('SELECT * FROM recent ORDER BY seq').all(),
            effects:db.prepare('SELECT seq FROM effects ORDER BY rowid').all().map(row=>row.seq)}
        } finally { db.close() }
      }
      const group=(file,n,specs,action)=>writers(file,id,n,specs,action,'./window-worker.mjs',['send agent-'+n])
      const one=(n,proof='',mode='normal',file=path)=>group(file,n,[[app,mode,points[n],proof]],([h])=>h.go())
      const skipped=[]
      for(let n=1;n<=7;n++) {
        restart()
        assert.equal(run.pending().id,'agent-'+n)
        points[n]=archive('before'+n,{owner:id,tree,point:run.checkpoint()})
        const event=events[n].event
        const skip=n<=2||n===7
        if(!skip) {
          const sent=await one(n)
          assert.equal(sent.kind,'first')
          assert.deepEqual(JSON.parse(sent.answer),event)
          run.dispatch()
        }
        run.accept(event)
        restart()
        proofs[n]=archive('after'+n,{instance:id,point:run.checkpoint()})
        if(skip) {
          const held=read()
          const foreign=archive('foreign'+n,{instance:id+'-other',point:run.checkpoint()})
          const edited=run.checkpoint()
          edited.view.queue=[]
          assert.deepEqual(await one(n,foreign),{kind:'invalid'})
          assert.deepEqual(await one(n,archive('edited'+n,{instance:id,point:edited})),{kind:'invalid'})
          assert.equal(await one(n,proofs[n],'uncommitted'),'uncommitted')
          assert.deepEqual(read(),held)
          assert.equal(await one(n,proofs[n],'receiver'),'receiver')
          const saved=read()
          assert.deepEqual(await one(n,proofs[n]),{kind:'replay',answer:null})
          assert.deepEqual(await one(n),{kind:'conflict'})
          assert.deepEqual(read(),saved)
          assert.deepEqual(saved.effects,held.effects)
          assert.equal(saved.rows.at(-1).payload,'skip')
          skipped.push(n)
        } else {
          // A transition that already dispatched cannot justify retirement.
          assert.deepEqual(await one(n,proofs[n]),{kind:'invalid'})
        }
        assert.equal(read().high,n)
      }
      run.dispatch()
      restart()
      const final=run.dispatch()
      for(const [key,value] of Object.entries(trace.steps.at(-1).expect)) assert.deepEqual(final[key],value)
      const settled=read()
      assert.deepEqual(settled.effects,[3,4,5,6])
      assert.deepEqual(settled.rows.map(r=>r.seq),[5,6,7])
      assert.deepEqual(await one(1),{kind:'retired'})
      assert.deepEqual(await one(2,proofs[2]),{kind:'retired'})
      assert.deepEqual(read(),settled)
      const winners=[]
      for(const order of ['race',0,1]) {
        const file=fresh(order)
        assert.deepEqual(await one(2,proofs[2],'normal',file),{kind:'gap'})
        assert.equal(read(file).high,0)
        const pair=[[app,'normal',points[1]],[other,'normal',points[1],proofs[1]]]
        const replies=await group(file,1,pair,async handles=>{
          if(order==='race') return Promise.all(handles.map(h=>h.go()))
          const out=[]
          for(const i of [order,1-order]) out[i]=await handles[i].go()
          return out
        })
        const winner=replies.findIndex(v=>v.kind==='first')
        assert.notEqual(winner,-1)
        if(order!=='race') assert.equal(winner,order)
        assert.deepEqual(replies[1-winner],{kind:'conflict'})
        const state=read(file)
        assert.equal(state.high,1)
        assert.deepEqual(state.effects,winner===0?[1]:[])
        assert.equal(state.rows[0].payload==='skip',winner===1)
        const replay=await one(1,winner===0?'':proofs[1],'normal',file)
        assert.deepEqual(replay,{kind:'replay',answer:replies[winner].answer})
        assert.deepEqual(read(file),state)
        winners.push(winner===0?'send':'skip')
      }
      const broken=fresh('unchecked')
      assert.deepEqual(await one(1,proofs[2],'normal',broken),{kind:'invalid'})
      assert.deepEqual(read(broken),{high:0,rows:[],effects:[]})
      assert.equal((await one(1,proofs[2],'unchecked',broken)).kind,'first')
      assert.deepEqual(await one(1,'','normal',broken),{kind:'conflict'})
      assert.deepEqual(read(broken).effects,[])
      results.push({id,skipped,effects:settled.effects,winners,retired:true,uncheckedLostSend:true})
    }
    return results
  } finally { rmSync(dir,{recursive:true,force:true}) }
}
