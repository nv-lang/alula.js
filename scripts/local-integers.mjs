// The same independent expectations run against native trees and installed SDKs.
export function integerCases() {
  const cases=[]
  for(const key of ['ledger','balance']) for(let n=-8;n<=8;n++) for(const scale of [-3,-2,0,2,3]){
    const steps=[{do:'feed',event:{kind:'start'},expect:{state:'Draft',outcome:'none'}}]
    let total=0
    for(const amount of [1,n-1]){
      total+=key==='ledger'?amount:-2*amount
      const expect={state:'Draft',data:{total,divisor:scale},outcome:'none'}
      steps.push({do:'feed',event:{kind:'signal',name:'add',input:{amount,scale}},expect},{do:'restart',expect})
    }
    const [state,answer]=key==='ledger'?
      scale===0?['Empty',0]:total<0?['Debit',total%scale]:['Credit',Math.trunc(total/scale)]:
      scale!==0&&Math.trunc(total/scale)>=2?['Empty',total-scale]:total<=0?['Debit',-total]:['Credit',total+1]
    steps.push({do:'feed',event:{kind:'signal',name:'finish'},expect:{state,data:{total,divisor:scale},outcome:'answer:'+answer}})
    cases.push({key,steps})
  }
  return cases
}

export async function replayIntegers({trees,cases},loader) {
  const load=loader??(await import('alula/local')).loadLocal
  const machines=Object.fromEntries(Object.entries(trees).map(([k,t])=>[k,load(t)]))
  let restarts=0,steps=0
  for(const {key,steps:trace} of cases) {
    const machine=machines[key]
    let run=machine.create()
    for(const step of trace) {
      if(step.do==='restart') {
        run=machine.resume(JSON.parse(JSON.stringify(run.checkpoint())))
        restarts++
      } else if(step.event.kind==='signal') {
        if(run.transition(step.event.name,step.event.input).status!=='applied') throw Error('ignored integer input')
      }
      const {state,data,answer}=run.snapshot()
      const exp=step.expect
      if(state!==exp.state || (exp.data && (data.total!==exp.data.total || data.divisor!==exp.data.divisor)) ||
        (answer===null?'none':'answer:'+answer)!==exp.outcome) throw Error(key+' integer trace mismatch')
      steps++
    }
    const restored=machine.resume(JSON.parse(JSON.stringify(run.checkpoint())))
    if(JSON.stringify(restored.snapshot())!==JSON.stringify(run.snapshot())) throw Error('terminal restart')
  }
  const run=machines.ledger.create()
  const saved=JSON.stringify(run.checkpoint())
  let refused=0
  for(const amount of [1.5,2**53,'1',true,null]) {
    try {run.transition('add',{amount,scale:1})} catch(e) {if(!(e instanceof TypeError)) throw e; refused++}
    if(JSON.stringify(run.checkpoint())!==saved) throw Error('partial write')
  }
  if(refused!==5) throw Error('invalid integer accepted')
  return {cases:cases.length,steps,restarts,terminal:cases.length,refused}
}
