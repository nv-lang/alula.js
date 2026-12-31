export function callbackCases() {
  const cases=[]
  for(const [key,batches] of Object.entries({
    totals:[[],[0],[1,2],[2,1],[-3,0,-1],[4,4,4]],
    tokens:[[],['a'],['b'],['a','b'],['b','a'],['','🪶']],
    poll:[[],[false],[true],[false,true],[true,false],[false,false]]
  })){
    for(const a of batches) for(const b of batches){
      const items=[...a,...b]
      const match=key==='totals'?items.some(v=>v<0):key==='tokens'?items.includes(''):!items.includes(false)
      const state=!items.length?'Empty':match?'Debit':'Credit'
      let answer=[0]
      if(items.length && key==='totals') {
        let n=7
        for(const v of items) n=2*n+v
        answer=match?items.filter(v=>v<0).map(Math.abs):[n,items.filter(v=>v>0).length]
      }
      if(items.length && key==='tokens')
        answer=match?[items.filter(v=>v==='').length]:items.filter(v=>v!=='a').map(()=>1)
      if(items.length && key==='poll'){
        const yes=items.filter(Boolean).length
        answer=match?[yes]:[items.length-yes,yes]
      }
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
