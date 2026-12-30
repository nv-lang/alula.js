// Alternate between two installed consumers at every transition.
import assert from 'node:assert/strict'
import {installedVariants} from './installed-sdk.mjs'
import {timerEffects} from './variant-cases.mjs'
import {chatTrace,checkChat} from './chat-trace.mjs'

const loaders=await Promise.all(process.argv.slice(2).map(installedVariants))
assert.equal(loaders.length,2)
assert.notEqual(loaders[0].loadVariants,loaders[1].loadVariants)
let histories=0,steps=0
for(const alternate of [false,true]) {
  const suite=timerEffects(alternate)
  const factories=loaders.map(m=>m.loadVariants(suite.tree))
  const traces=await chatTrace(suite,loaders[1].loadVariants)
  for(const [i,scenario] of suite.cases.entries()) {
    checkChat(scenario,traces[i])
    for(const start of [0,1]) {
      let run=factories[start].create({startAt:scenario.start_at})
      for(const [j,{do:action,event,ms}] of scenario.steps.entries()) {
        const expected=traces[i][j][0]
        if(action!=='restart') {
          run[action](event??ms)
          assert.deepEqual(run.snapshot(),expected,scenario.name+' step '+j)
        }
        run=factories[(start+j+1)%2].restore(JSON.parse(JSON.stringify(run.checkpoint())))
        // Recovery can prune an obsolete send before the next command.
        const queue=expected.queue.filter(entry=>!entry.startsWith('send ')||expected.open.includes(entry.slice(5)))
        assert.deepEqual(run.snapshot(),{...expected,queue,journal:[]},scenario.name+' '+j)
        steps++
      }
      histories++
    }
  }
}
assert.deepEqual([histories,steps],[68,1148])
console.log(JSON.stringify({ok:true,histories,steps}))
