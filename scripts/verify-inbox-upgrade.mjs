// Previous clock SDK and new inbox SDK installed from separate tarballs.
import assert from 'node:assert/strict'
import {installedVariants} from './installed-sdk.mjs'
import {alternateVariants} from './variant-cases.mjs'

const [oldDir,newDir] = process.argv.slice(2)
const {tree,cases} = alternateVariants()
const old = (await installedVariants(oldDir)).loadVariants(tree)
const current = (await installedVariants(newDir)).loadVariants(tree)
const [start,again,,complete] = cases[0].steps
const legacy = old.create({startAt:1000})
legacy.feed(start.event)
legacy.deliver(again.event)
legacy.advance(250)
const v2 = legacy.checkpoint()
assert.equal(v2.profile,'alula/variants/2')
const live = current.restore(JSON.parse(JSON.stringify(v2)))
assert.deepEqual(live.checkpoint(),v2)
assert.deepEqual(old.restore(live.checkpoint()).pump(),legacy.pump())
for(let i=1;i<16;i++) live.deliver(again.event)
live.feed(again.event)
live.deliver(complete.event)
live.advance(250)
const v3 = live.checkpoint()
assert.equal(v3.profile,'alula/variants/3')
assert.throws(()=>old.restore(v3),TypeError)
const due = current.restore(JSON.parse(JSON.stringify(v3)))
assert.deepEqual(due.pump().cancelled,['agent-2'])
assert.deepEqual(due.snapshot().queue,['in answer'])
const restored = current.restore(due.checkpoint())
assert.deepEqual(restored.pump().journal,[])
assert.deepEqual(restored.snapshot().queue,[])
assert.throws(()=>old.restore(restored.checkpoint()),TypeError)
assert.deepEqual(old.restore(v2).pump(),legacy.snapshot())
console.log(JSON.stringify({ok:true,clockRestored:true,oldRefusedInbox:true,rollback:true,
  remainingAfterFirst:1,remainingAfterSecond:0,timeoutOnce:true}))
