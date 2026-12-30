// Exercise two installed packages. No external delivery occurs here.
import assert from 'node:assert/strict'
import {installedVariants} from './installed-sdk.mjs'
import {alternateVariants} from './variant-cases.mjs'

const [oldDir,newDir] = process.argv.slice(2)
const {tree,cases} = alternateVariants()
const old = (await installedVariants(oldDir)).loadVariants(tree)
const current = (await installedVariants(newDir)).loadVariants(tree)
const [start,again,,complete] = cases[0].steps
for (const deliveries of [0,1,2]) {
  const prior = old.create()
  prior.feed(start.event)
  for(let i=0;i<deliveries;i++) prior.deliver(again.event)
  const saved = prior.checkpoint()
  assert.equal(saved.profile,'alula/variants/'+(deliveries+1))
  const live = current.restore(JSON.parse(JSON.stringify(saved)))
  assert.deepEqual(live.checkpoint(),saved)
  assert.deepEqual(old.restore(live.checkpoint()).snapshot(),live.snapshot())
  live.accept(again.event)
  const queued = live.checkpoint()
  assert.equal(queued.profile,'alula/variants/4')
  assert.throws(()=>old.restore(queued),TypeError)
  const back = current.restore(queued)
  assert.deepEqual(back.dispatch().sent,['agent-1','agent-2'])
  const sent = back.checkpoint()
  const resumed = current.restore(sent)
  resumed.dispatch()
  assert.deepEqual(resumed.checkpoint(),sent)
  assert.equal(resumed.feed(complete.event).outcome,'answer:yes')
  const rolled = old.restore(saved)
  rolled.feed(again.event)
  assert.equal(rolled.feed(complete.event).outcome,'answer:yes')
}
console.log(JSON.stringify({ok:true,read:[1,2,3],oldRefused:4,rollback:true,repeatStable:true}))
