import assert from 'node:assert/strict'

// Also serialized by Playwright. Keep the runner independent of Node helpers.
export async function chatTrace({tree,cases,variants=false,retry=false,keeper=false,verdict=false,lenses=false,gate=false,pausable=false},loader) {
  const load=loader ?? (pausable ? (await import('alula/pausable')).loadPausable : gate ? (await import('alula/gate')).loadGate : lenses ? (await import('alula/lenses')).loadLenses : verdict ? (await import('alula/verdict')).loadVerdict : keeper ? (await import('alula/keeper')).loadKeeper : retry ? (await import('alula/retry')).loadRetry :
    variants ? (await import('alula/variants')).loadVariants : tree.machine!=='ChatSession' ? (await import('alula/echo')).loadEcho : (await import('alula/chat')).loadChat)
  const factory=load(tree)
  const restore=m=>factory.restore(JSON.parse(JSON.stringify(m.checkpoint())))
  return cases.map(({start_at,steps})=>{
    let live=['alula/echo/1','alula/keeper/1'].includes(factory.profile) ? factory.create() : factory.create({startAt:start_at})
    let resumed=restore(live)
    return steps.map(({do:action,event,ms})=>{
      function run(m) {
        switch(action) {
          case 'restart':if(['alula/gate/1','alula/pausable/1'].includes(factory.profile)) m.restart();return restore(m)
          case 'advance':m.advance(ms);break
          case 'pump':case 'dispatch':m[action]();break
          case 'feed':case 'accept':case 'deliver':m[action](structuredClone(event));break
          default:throw Error('Unknown chat step '+action)
        }
        return m
      }
      live=run(live)
      resumed=run(resumed)
      const observed=structuredClone([live.snapshot(),resumed.snapshot()])
      resumed=restore(resumed)
      return observed
    })
  })
}

export function checkChat({steps,name},trace) {
  assert.equal(trace.length,steps.length,name)
  steps.forEach(({expect},i)=>{
    const [actual,restarted]=trace[i]
    const where=name+' step '+(i+1)
    assert.deepEqual(restarted,actual,where+' after JSON restart')
    for(const [field,value] of Object.entries(expect??{})) {
      if(field==='data') {
        for(const [k,v] of Object.entries(value))
          assert.deepEqual(actual.data[k],v,where+' data.'+k)
      } else assert.deepEqual(actual[field],value,where+' '+field)
    }
  })
}
