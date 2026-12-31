export function rangeCases() {
  const cases=[]
  const batches=[[],[-3],[-2],[0],[1,2],[4]]
  for(const key of ['window','fence','offsets']){
    for(const a of batches) for(const b of batches){
      const items=[...a,...b]
      const state=!items.length?'Empty':items.some(v=>v<0)?'Debit':'Credit'
      const sum=items.reduce((s,v)=>s+v,0)
      const answer=[]
      if(key==='window') for(let i=sum;i<3;i++) answer.push(i)
      if(key==='fence') for(let i=-2;i<=sum;i++) answer.push(i)
      if(key==='offsets'){
        for(let i=items.length;i>0;i--) answer.push(i*i)
        for(let i=1;i<items.length;i++) answer.push(i*i)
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
