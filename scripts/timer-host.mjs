// Exercise process failure. This does not model power loss or a network.
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {timerEffects} from './variant-cases.mjs'

export function timerHost(app,loadVariants) {
  const dir=mkdtempSync(join(tmpdir(),'timer-effects-'))
  const db=new DatabaseSync(join(dir,'receiver.db'))
  const results=[]
  try {
    db.exec('CREATE TABLE effects(id TEXT, payload TEXT, reply TEXT)')
    const receipts=db.prepare('SELECT * FROM effects WHERE id=?')
    for(const alternate of [false,true]) {
      const {tree,cases}=timerEffects(alternate)
      const factory=loadVariants(tree)
      const reply=cases[0].steps.find(s=>s.do==='deliver').event
      for(const stop of ['before','transaction','receipt','dispatch','saved','broken']) {
        const instance=tree.machine+'-'+stop
        const key=JSON.stringify([instance,'send','agent-1'])
        const path=join(dir,instance+'.json')
        const staged=factory.create({startAt:1000})
        staged.accept({kind:'start'})
        const original=JSON.stringify({tree,point:staged.checkpoint()})
        writeFileSync(path,original)
        const restore=()=>factory.restore(JSON.parse(readFileSync(path)).point)
        function worker(at,code=0) {
          const result=spawnSync(process.execPath,[fileURLToPath(new URL('./timer-worker.mjs',import.meta.url)),
            app,dir,instance,at,stop],{timeout:15000,encoding:'utf8'})
          if(result.error) throw result.error
          assert.deepEqual([result.status,result.signal],at==='resume'?[code,null]:[null,'SIGKILL'],result.stderr)
        }
        worker(stop==='broken'?'receipt':stop)
        assert.equal(receipts.all(key).length,['before','transaction'].includes(stop)?0:1)
        assert.deepEqual(restore().snapshot().queue,stop==='saved'?[]:['send agent-1'])
        worker('resume')
        worker('resume')
        const recovered=restore()
        assert.deepEqual(recovered.snapshot().sent,['agent-1'])
        assert.deepEqual(recovered.snapshot().queue,[])
        const records=receipts.all(key)
        const once=()=>assert.equal(records.length,1)
        if(stop==='broken') {
          assert.equal(records.length,2)
          assert.throws(once,assert.AssertionError)
        } else once()
        assert.deepEqual(JSON.parse(records[0].payload),recovered.pending().input)
        recovered.advance(recovered.pending().deadline-1000)
        const event=structuredClone(reply)
        event.input.fields.text=records[0].reply
        recovered.deliver(event)
        recovered.deliver(event)
        const final=factory.restore(JSON.parse(JSON.stringify(recovered.checkpoint())))
        assert.equal(final.pump().outcome,'answer:first')
        assert.deepEqual(final.pump().cancelled,[])
        if(stop==='receipt') {
          // A new program reusing the same instance and request cannot
          // overwrite the original receipt with a different payload.
          const other=timerEffects(!alternate).tree
          const changed=loadVariants(other).create({startAt:1000})
          changed.accept({kind:'start'})
          const conflict=JSON.stringify({tree:other,point:changed.checkpoint()})
          writeFileSync(path,conflict)
          worker('resume',23)
          assert.equal(readFileSync(path,'utf8'),conflict)
          assert.deepEqual(receipts.all(key),records)
        }
        results.push({instance,stop,effects:records.length,conflict:stop==='receipt'})
      }
    }
    assert.equal(db.prepare('SELECT count(*) AS n FROM effects').get().n,14)
    return results
  } finally {
    db.close()
    rmSync(dir,{recursive:true,force:true})
  }
}
