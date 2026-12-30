import {readFileSync,readdirSync} from 'node:fs'

const root=new URL('../test/gate/',import.meta.url)
const read=file=>JSON.parse(readFileSync(new URL(file,root)))
export function gateCases(changed=false) {
  let tree=read('gate.alula.json')
  const cases=changed?[]:readdirSync(new URL('tests/',root)).sort().map(f=>read('tests/'+f))
  if(changed) {
    const names=new Map(Object.entries({Gate:'Break',Work:'Run',Pause:'Hold',Done:'Ready',Halted:'Ended',
      agent_attempt:'runner_attempt',turns:'rounds',stop:'freeze',continue:'proceed',
      work_done:'signal_denied',NoResult:'ModelRefused'}))
    tree=JSON.parse(JSON.stringify(tree),(k,v)=>names.get(v)??v)
    tree.parties[0].id=tree.parties[0].name=tree.states[0].party='runner'
    tree.states[0].rows[0].actions[1].value.right.value=2
  }
  const who=changed?'runner':'agent'
  const start={kind:'start'}
  const stop={kind:'signal',name:changed?'freeze':'stop',input:{author:'ann',source:'ui'}}
  const back={...stop,name:changed?'proceed':'continue'}
  const halt={kind:'signal',name:'halt'}
  const answer=n=>({kind:'answer',name:'answer',request:who+'-'+n})
  const lost={kind:'failure',name:'failure',code:'ConnectionLost',request:who+'-1'}
  function history(name,events,outcome) {
    const steps=events.map(event=>event?{do:'feed',event}:{do:'restart'})
    steps.at(-1).expect={outcome}
    cases.push({name,kind:'test',machine:tree.machine,start_at:1000,steps})
  }
  history('resume twice',[start,stop,null,answer(1),back,answer(1),stop,null,back,null,answer(3),stop],changed?'answer:2':'answer:1')
  history('discard',[start,halt,stop,stop,null,halt,null,stop],'refusal:StoppedByHuman')
  history('failure',[start,null,lost,null],changed?'refusal:ModelRefused':'refusal:NoResult')
  history('unknown',[start,{kind:'signal',name:'missing'},stop,back,answer(2)],changed?'answer:2':'answer:1')
  return {tree,cases,gate:true}
}
