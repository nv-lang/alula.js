import {readFileSync,readdirSync} from 'node:fs'

const root=new URL('../test/echo/',import.meta.url)
const read=file=>JSON.parse(readFileSync(new URL(file,root)))
export const echoTree=read('echo.alula.json')

export function echoCases() {
  const cases=readdirSync(new URL('tests/',root)).sort().map(f=>read('tests/'+f))
  const feed=event=>({do:'feed',event})
  const close=()=>feed({kind:'signal',name:'close'})
  const restart=()=>({do:'restart'})
  const message=input=>feed({kind:'signal',name:'message',input})
  for(const size of [0,1,2,8,32]) {
    const steps=[feed({kind:'start'}),restart()]
    for(let i=0;i<size;i++) {
      steps.push(message(['','один','a\nb','😀'][i%4]),restart())
    }
    steps.push(close(),restart(),close(),message('late'),restart(),restart())
    cases.push({kind:'test',machine:'Echo',name:'Echo restart '+size,start_at:1000,steps})
  }
  return cases
}

// A second native program changes names throughout, not only the increment.
export function doubleEcho() {
  const names=new Map(Object.entries({
    Echo:'DoubleEcho',Idle:'Waiting',Closed:'Done',messages:'total',last:'latest',
    word:'payload',message:'note',close:'finish',echoed:'doubled',text:'value'
  }))
  const tree=JSON.parse(JSON.stringify(echoTree),(_,v)=>names.get(v)??v)
  tree.states[0].rows[0].actions[1].value.value=2
  const steps=[
    {do:'feed',event:{kind:'start'}},
    {do:'feed',event:{kind:'signal',name:'note',input:'first'},
      expect:{state:'Waiting',journal:[{code:'doubled',params:{value:'first'}}],data:{total:2,latest:'first'}}},
    {do:'restart',expect:{journal:[],data:{total:2}}},
    {do:'feed',event:{kind:'signal',name:'note',input:'second'}},
    {do:'feed',event:{kind:'signal',name:'finish'},expect:{state:'Done',outcome:'answer:4'}},
    {do:'restart',expect:{state:'Done',outcome:'answer:4',journal:[]}}
  ]
  return {tree,cases:[{kind:'test',machine:tree.machine,name:'Double echo',start_at:1000,steps}]}
}
