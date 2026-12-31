export function vectorCases() {
  const cases=[]
  for(const [key,batches] of Object.entries({
    scores:[[],[0],[-1,2],[1,1,1],[9,0,-9,4],[1,2,3,4,5,6]],
    labels:[[],['a'],['b'],['a','b'],['b','a'],['','🪶']],
    switches:[[],[false],[true],[false,true],[true,false],[false,false]]
  })){
    for(const a of batches) for(const b of batches){
      const items=[...a,...b]
      const match=key==='scores'?items.length>=3:key==='labels'?
        JSON.stringify(items)==='["a","b"]':JSON.stringify(items)!=='[false,true]'
      const state=!items.length?'Empty':match?'Debit':'Credit'
      const answer=state!=='Debit'?items:key==='scores'?
        [Math.min(items.length,5),Math.max(1,items.length-2)]:key==='labels'?['match']:[true,false]
      const steps=[{do:'feed',event:{kind:'start'},expect:{state:'Draft',outcome:'none',data:{items:[]}}}]
      for(const [values,current] of [[a,a],[b,items]]){
        const expect={state:'Draft',data:{items:current},outcome:'none'}
        steps.push({do:'feed',event:{kind:'signal',name:'add',input:{values}},expect},{do:'restart',expect})
      }
      steps.push({do:'feed',event:{kind:'signal',name:'finish'},expect:{state,data:{items},outcome:'answer:'+JSON.stringify(answer)}})
      cases.push({key,steps})
    }
  }
  return cases
}

export async function replayVectors({trees,cases},loader) {
  const load=loader??(await import('alula/local')).loadLocal
  const machines=Object.fromEntries(Object.entries(trees).map(([k,t])=>[k,load(t)]))
  let restarts=0,steps=0,refused=0
  for(const {key,steps:trace} of cases) {
    const machine=machines[key]
    let run=machine.create()
    for(const step of trace) {
      if(step.do==='restart') {
        run=machine.resume(JSON.parse(JSON.stringify(run.checkpoint())))
        restarts++
      } else if(step.event.kind==='signal') {
        if(run.transition(step.event.name,step.event.input).status!=='applied') throw Error('ignored vector input')
      }
      const {state,data,answer}=run.snapshot()
      const exp=step.expect
      if(state!==exp.state || JSON.stringify(data)!==JSON.stringify(exp.data) ||
        (answer===null?'none':'answer:'+JSON.stringify(answer))!==exp.outcome) throw Error(key+' vector mismatch')
      data.items.push(null)
      if(answer!==null) answer.push(null)
      if(JSON.stringify(run.snapshot().data)!==JSON.stringify(exp.data)) throw Error('shared data')
      steps++
    }
    const restored=machine.resume(JSON.parse(JSON.stringify(run.checkpoint())))
    if(JSON.stringify(restored.snapshot())!==JSON.stringify(run.snapshot())) throw Error('terminal restart')
  }
  for(const [key,machine] of Object.entries(machines)){
    const run=machine.create()
    const saved=JSON.stringify(run.checkpoint())
    for(const values of [null,{},[[]],[null],[key==='labels'||key==='tokens'?false:'invalid']]){
      try {run.transition('add',{values})} catch(e) {if(!(e instanceof TypeError)) throw e; refused++}
      if(JSON.stringify(run.checkpoint())!==saved) throw Error('partial write')
    }
  }
  if(refused!==15) throw Error('invalid list accepted')
  return {cases:cases.length,steps,restarts,terminal:cases.length,refused}
}
