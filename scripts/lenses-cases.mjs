import {readFileSync,readdirSync} from 'node:fs'

const root=new URL('../test/lenses/',import.meta.url)
const read=file=>JSON.parse(readFileSync(new URL(file,root)))
export function lensesCases(changed=false) {
  let tree=read('lenses.alula.json')
  const cases=changed?[]:readdirSync(new URL('tests/',root)).sort().map(f=>read('tests/'+f))
  if(changed) {
    const names=new Map(Object.entries({Lenses:'Panel',order:'members',done:'received',
      lens:'panelist',lens_attempt:'panelist_attempt',Prepare:'Init',Ask:'Collect',Join:'Check',
      Finished:'Complete',text:'reply',why:'error',prompt:'question'}))
    tree=JSON.parse(JSON.stringify(tree),(k,v)=>k==='fn'?v:names.get(v)??v)
    tree.states[1].rows[0].actions[0].params[1].name='answer'
    tree.states[1].rows[1].actions[0].params[1].name='code'
  }
  const restart=()=>({do:'restart',expect:{journal:[]}})
  const answer=(request,expect)=>({do:'feed',event:{kind:'answer',name:'answer',request,input:'ok'},expect})
  const failure=request=>({do:'feed',event:{kind:'failure',name:'failure',request,code:'Timeout'}})
  function history(name,order,steps) {
    cases.push({name,kind:'test',machine:tree.machine,start_at:1000,steps:[
      {do:'feed',event:{kind:'start',input:{[changed?'members':'order']:order}}},...steps]})
  }
  history('duplicates',['z','a','z'],[restart(),answer('z-2',{open:['z-1','a-1']}),restart(),
    answer('z-2',{journal:[],open:['z-1','a-1']}),answer('other-1',{journal:[]}),failure('z-1'),restart(),
    answer('a-1',{outcome:'answer:["z","z","a"]'}),restart(),failure('a-1')])
  history('empty',[],[restart(),answer('a-1',{outcome:'none',open:[],sent:[]})])
  for(const first of ['a','b','c']) for(const second of ['a','b','c'].filter(x=>x!==first)) {
    const last=['a','b','c'].find(x=>x!==first&&x!==second)
    history(first+second+last,['a','b','c'],[answer(first+'-1'),restart(),failure(second+'-1'),
      answer(last+'-1',{outcome:'answer:'+JSON.stringify([first,second,last])}),restart()])
  }
  return {tree,cases,lenses:true}
}
