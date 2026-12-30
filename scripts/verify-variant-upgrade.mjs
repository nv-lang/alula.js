// Two offline npm consumers: accepted untimed Variants and the clock candidate.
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
legacy.feed(again.event)
legacy.feed(again.event)
const saved = legacy.checkpoint()
assert.equal(saved.history.length,3)
const live = current.restore(JSON.parse(JSON.stringify(saved)))
assert.equal(live.checkpoint().history.length,2)
assert.deepEqual(old.restore(live.checkpoint()).snapshot(),live.snapshot())
live.advance(249)
live.pump()
assert.equal(live.pending().deadline,1250)
const timed = live.checkpoint()
assert.throws(()=>old.restore(timed),TypeError)
const due = current.restore(timed)
due.advance(1)
assert.deepEqual(due.pump().cancelled,['agent-2'])
assert.deepEqual(current.restore(due.checkpoint()).pump().journal,[])
const winning = current.restore(timed)
winning.deliver(complete.event)
winning.advance(1)
assert.equal(current.restore(winning.checkpoint()).pump().outcome,'answer:yes')
assert.equal(old.restore(saved).feed(complete.event).outcome,'answer:yes')
console.log(JSON.stringify({ok:true,legacyRestored:true,oldRefusedTimed:true,rollback:true,
  staleCompacted:true,deadline:1250,answerWon:true,timeoutOnce:true}))
