import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {copyFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {installedVariants} from './installed-sdk.mjs'
import {timerEffects} from './variant-cases.mjs'
import {writers} from './timer-writers.mjs'

export async function receiptWindow(app,other=app) {
  const dir=mkdtempSync(join(tmpdir(),'receipt-window-'))
  const {loadVariants}=await installedVariants(app)
  const path=join(dir,'receiver.db')
  const results=[]
  try {
    const db=new DatabaseSync(path)
    db.exec('CREATE TABLE streams(instance TEXT PRIMARY KEY,high INTEGER NOT NULL);'+
      'CREATE TABLE recent(instance TEXT,seq INTEGER,payload TEXT,answer TEXT,PRIMARY KEY(instance,seq));'+
      'CREATE TABLE effects(instance TEXT,seq INTEGER)')
    for(const id of ['Variants','Dispatch','empty'])
      db.prepare('INSERT INTO streams VALUES (?,0)').run(id)
    db.close()
    for(const alternate of [false,true]) {
      const {tree,cases}=timerEffects(alternate)
      const instance=tree.machine
      const trace=cases.find(s=>s.name==='receipt window')
      const factory=loadVariants(tree)
      let run=factory.create({startAt:trace.start_at})
      run.accept({kind:'start'})
      const restore=m=>factory.restore(JSON.parse(JSON.stringify(m.checkpoint())))
      const file=n=>join(dir,instance+'-'+n+'.json')
      const submit=(n,modes,action,source=path,id=instance)=>writers(source,id,n,
        modes.map((mode,i)=>[i?other:app,mode,file(n)]),action,'./window-worker.mjs',['send agent-'+n])
      const one=(n,mode='normal',source,id)=>submit(n,[mode],([h])=>h.go(),source,id)
      function read(source=path,id=instance) {
        const d=new DatabaseSync(source,{readOnly:true})
        try {
          return {
            high:d.prepare('SELECT high FROM streams WHERE instance=?').get(id)?.high,
            rows:d.prepare('SELECT * FROM recent WHERE instance=? ORDER BY seq').all(id),
            effects:d.prepare('SELECT seq FROM effects WHERE instance=? ORDER BY rowid').all(id).map(r=>r.seq)
          }
        } finally { d.close() }
      }
      function verify(n,source=path,id=instance) {
        const state=read(source,id)
        const expected=Array.from({length:n},(_,i)=>i+1)
        assert.deepEqual(state.effects,expected,'non-contiguous effects')
        assert.equal(state.high,n)
        assert.deepEqual(state.rows.map(r=>r.seq),expected.slice(-3))
        return state
      }
      async function send(n) {
        const request=run.pending()
        assert.equal(request.id,'agent-'+n)
        writeFileSync(file(n),JSON.stringify({tree,point:run.checkpoint()}))
        const before=verify(n-1)
        if(n===4 || n===8) {
          assert.equal(await one(n,'uncommitted'),'uncommitted')
          assert.deepEqual(read(),before)
          assert.equal(await one(n,'receiver'),'receiver')
          verify(n)
        }
        const responses=await submit(n,['normal','normal'],pair=>Promise.all(pair.map(h=>h.go())))
        assert.deepEqual(responses.map(r=>r.kind).sort(),
          n===4||n===8?['replay','replay']:['first','replay'])
        const saved=verify(n)
        assert.equal(saved.rows.at(-1).payload,JSON.stringify(request.input))
        for(const response of responses) {
          assert.equal(response.answer,saved.rows.at(-1).answer)
          assert.deepEqual(JSON.parse(response.answer),trace.steps[4*n].event)
        }
        run=restore(run)
        run.dispatch()
        run=restore(run)
        run.accept(JSON.parse(responses[0].answer))
      }
      for(const n of [1,2,3]) await send(n)
      await submit(1,['normal'],async ([held])=>{
        for(let n=4;n<=8;n++) await send(n)
        const finished=verify(8)
        assert.deepEqual(await held.go(),{kind:'retired'})
        assert.deepEqual(read(),finished)
      })
      const view=restore(run).snapshot()
      for(const [key,value] of Object.entries(trace.steps.at(-1).expect)) assert.deepEqual(view[key],value)
      const saved=verify(8)
      assert.deepEqual(await one(5),{kind:'retired'})
      assert.deepEqual(await one(6),{kind:'replay',answer:saved.rows[0].answer})
      assert.deepEqual(await one(6,'conflict'),{kind:'conflict'})
      assert.deepEqual(await one(8),{kind:'replay',answer:saved.rows[2].answer})
      assert.deepEqual(read(),saved)
      assert.deepEqual(await one(2,'normal',path,'empty'),{kind:'gap'})
      verify(0,path,'empty')
      assert.deepEqual(await one(1,'normal',path,'missing'),{kind:'unknown'})
      assert.deepEqual(read(path,'missing'),{high:undefined,rows:[],effects:[]})
      for(const [mode,id,n,count] of [['no-fence',instance,1,8],['no-gap','empty',2,0]]) {
        const broken=join(dir,instance+mode)
        copyFileSync(path,broken)
        assert.equal((await one(n,mode,broken,id)).kind,'first')
        assert.deepEqual(read(broken,id).effects,[...read(path,id).effects,n])
        assert.throws(()=>verify(count,broken,id),/non-contiguous effects/)
      }
      results.push({instance,high:saved.high,retained:saved.rows.map(r=>r.seq),effects:saved.effects.length,
        races:8,preCommitKills:2,postCommitKills:2,laggingRefused:true,gapDetected:true,duplicateDetected:true})
    }
    return results
  } finally { rmSync(dir,{recursive:true,force:true}) }
}
