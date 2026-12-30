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
