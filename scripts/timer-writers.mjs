import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {copyFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installedVariants} from './installed-sdk.mjs'
import {timerEffects} from './variant-cases.mjs'

const queues=[['send agent-1'],['send agent-2'],['in answer','in answer'],[]]

// Release only after each process has independently loaded the saved point.
export async function writers(path,instance,revision,specs,action,worker='./timer-writer.mjs',queue=queues[revision]) {
  const handles=[]
  try {
    for(const [app,mode,...args] of specs) {
      const child=fork(new URL(worker,import.meta.url),[app,path,instance,mode,...args],
        {execArgv:[],stdio:['ignore','ignore','pipe','ipc']})
      let error='',status,expired=false,notify
      const ready=new Promise(resolve=>{notify=resolve})
      const done=new Promise(resolve=>{
        const timer=setTimeout(()=>{expired=true;child.kill('SIGKILL')},30000)
        child.stderr.on('data',data=>{error+=data})
        child.on('error',e=>{error+=e.message;notify(null)})
        child.on('message',m=>{if(m.status) status=m.status;else notify(m)})
        child.on('close',(code,signal)=>{
          clearTimeout(timer)
          notify(null)
          resolve({code,signal})
        })
      })
      handles.push({child,ready,done,async go(){
        child.send('go')
        const exit=await done
        assert.equal(expired,false,'writer watchdog')
        const kill=['receiver','sender','uncommitted'].includes(mode)
        assert.deepEqual(exit,kill?{code:null,signal:'SIGKILL'}:{code:0,signal:null},error)
        return kill?mode:status
      }})
    }
    for(const h of handles) assert.deepEqual(await h.ready,{revision,queue})
    return await action(handles)
  } finally {
    for(const {child} of handles) if(child.connected) child.kill('SIGKILL')
    await Promise.all(handles.map(h=>h.done))
  }
}

export async function timerWriters(app,other=app) {
  const dir=mkdtempSync(join(tmpdir(),'timer-writers-'))
  const host=join(dir,'host.db')
  const {loadVariants}=await installedVariants(app)
  const results=[]
  try {
    const db=new DatabaseSync(host)
    db.exec('CREATE TABLE sender(instance TEXT PRIMARY KEY,revision INTEGER,tree TEXT,point TEXT);'+
      'CREATE TABLE receipt(id TEXT PRIMARY KEY,payload TEXT,answer TEXT);CREATE TABLE effects(id TEXT,payload TEXT)')
    db.close()
    for(const alternate of [false,true]) {
      let path=host
      const {tree,cases}=timerEffects(alternate)
      const reference=cases.find(s=>s.name==='writer recovery')
      const factory=loadVariants(tree)
      const instance=tree.machine
      const staged=factory.create({startAt:1000})
      staged.accept({kind:'start'})
      const seed=new DatabaseSync(path)
      seed.prepare('INSERT INTO sender VALUES (?,0,?,?)').run(instance,JSON.stringify(tree),JSON.stringify(staged.checkpoint()))
      seed.close()
      function read() {
        const d=new DatabaseSync(path,{readOnly:true})
        try {
          const row=d.prepare('SELECT * FROM sender WHERE instance=?').get(instance)
          const records=table=>d.prepare('SELECT * FROM '+table+' ORDER BY id').all()
            .filter(r=>JSON.parse(r.id)[0]===instance)
          return {row,effects:records('effects'),receipts:records('receipt')}
        } finally { d.close() }
      }
      function verify(revision,count) {
        const {row,receipts,effects}=read()
        assert.equal(row.revision,revision,'stale checkpoint')
        const restored=factory.restore(JSON.parse(row.point))
        const view=restored.snapshot()
        assert.deepEqual(view.queue,queues[revision])
        if(revision>0) {
          const expected=reference.steps[[0,4,8,11][revision]].expect
          for(const [key,value] of Object.entries(expected)) assert.deepEqual(view[key],value)
        }
        if(revision<3) assert.equal(restored.pending().deadline,alternate?1250:6000)
        assert.deepEqual(view.sent,['agent-1','agent-2'].slice(0,revision))
        assert.deepEqual(view.cancelled,[])
        assert.equal(view.outcome,revision===3?'answer:first':'none')
        assert.equal(receipts.length,count)
        assert.equal(effects.length,count,'duplicate effect')
        for(const [i,r] of receipts.entries()) {
          assert.deepEqual(JSON.parse(r.id),[instance,'send','agent-'+(i+1)])
          assert.deepEqual(JSON.parse(r.payload),alternate?{task:'dispatch',attempts:2*i}:{task:'go',tries:i})
          assert.equal(JSON.parse(r.answer).request,'agent-'+(i+1))
          assert.equal(effects[i].id,r.id)
          assert.equal(effects[i].payload,r.payload)
        }
      }
      const one=(revision,mode,consumer=app)=>writers(path,instance,revision,[[consumer,mode]],([h])=>h.go())
      async function race(revision) {
        await writers(path,instance,revision,[[app,'normal'],[other,'normal']],async pair=>{
          assert.deepEqual((await Promise.all(pair.map(h=>h.go()))).sort(),['applied','stale'])
        })
      }
      verify(0,0)
      await writers(path,instance,0,[[other,'normal']],async ([lagging])=>{
        for(const revision of [0,1]) {
          const before=read().row
          await writers(path,instance,revision,[[app,'receiver'],[other,'receiver']],async pair=>{
            assert.deepEqual(await Promise.all(pair.map(h=>h.go())),['receiver','receiver'])
          })
          verify(revision,revision+1)
          assert.deepEqual(read().row,before)
          for(const [mode,consumer] of [['receiver',other],['uncommitted',app]]) {
            assert.equal(await one(revision,mode,consumer),mode)
            verify(revision,revision+1)
            assert.deepEqual(read().row,before)
          }
          const held=read()
          assert.equal(await one(revision,'conflict',other),'conflict')
          assert.deepEqual(read(),held)
          if(revision===0) await race(0)
          else assert.equal(await one(1,'sender',other),'sender')
          verify(revision+1,revision+1)
        }
        await race(2)
        verify(3,2)
        const committed=read()
        assert.equal(await lagging.go(),'stale')
        assert.deepEqual(read(),committed)
      })
      const final=read()
      // All connections are closed. Each fault gets its own database copy.
      for(const mode of ['no-dedup','no-cas']) {
        path=join(dir,instance+'-'+mode+'.db')
        copyFileSync(host,path)
        const reset=new DatabaseSync(path)
        reset.prepare('UPDATE sender SET revision=0,point=? WHERE instance=?')
          .run(JSON.stringify(staged.checkpoint()),instance)
        reset.close()
        await writers(path,instance,0,[[other,mode]],async ([lagging])=>{
          for(const revision of [0,1,2]) assert.equal(await one(revision,'normal'),'applied')
          assert.deepEqual(read(),final)
          if(mode==='no-dedup') {
            assert.equal(await lagging.go(),'stale')
            assert.equal(read().effects.length,3)
            assert.throws(()=>verify(3,2),/duplicate effect/)
          } else {
            assert.equal(await lagging.go(),'applied')
            assert.equal(read().row.revision,1)
            assert.throws(()=>verify(3,2),/stale checkpoint/)
          }
        })
      }
      results.push({instance,receiptRaces:2,senderRaces:2,receiverKills:6,transactionKills:2,senderKills:1,
        conflicts:2,laggingRefused:true,recovered:3,effects:final.effects.length,duplicateDetected:true,staleDetected:true})
    }
    return results
  } finally { rmSync(dir,{recursive:true,force:true}) }
}
