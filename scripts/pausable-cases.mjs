import {readFileSync,readdirSync} from 'node:fs'

const root=new URL('../test/pausable/',import.meta.url)
const read=file=>JSON.parse(readFileSync(new URL(file,root)))
export function pausableCases(changed=false) {
  let tree=read('pausable.alula.json')
  const cases=changed?[]:readdirSync(new URL('tests/',root)).sort().map(f=>read('tests/'+f))
  if(changed) {
    const names=new Map(Object.entries({Pausable:'Intermission',Work:'Run',Done:'Ready',
      worker:'runner',worker_attempt:'runner_attempt',reply:'result_text',worked:'echoed'}))
    tree=JSON.parse(JSON.stringify(tree),(_,v)=>names.get(v)??v)
    tree.states[0].silence.value=80
    tree.states[0].inputs[0].value.value='second job'
    tree.ends.rows[2].answer.code.name='ModelRefused'
  }
  const who=changed?'runner':'worker'
  const start={kind:'start'}
  const stop={kind:'signal',name:'human_stop',input:{human_word:'stop',author:'ann',source:'ui'}}
  const back={...stop,name:'continue'}
  const signal=(name,input='')=>({kind:'signal',name,input})
  const cancel=signal('cancel_request')
  const parent=signal('parent_stop')
  const answer=n=>({kind:'answer',name:'answer',request:who+'-'+n,input:'ok'})
  const lost={kind:'failure',name:'failure',code:'ConnectionLost',request:who+'-1'}
  function history(name,events,outcome) {
    const steps=events.map(event=>event?{do:'feed',event}:{do:'restart'})
    steps.at(-1).expect={outcome}
    cases.push({name,kind:'test',machine:tree.machine,start_at:1000,steps})
  }
  history('resume twice',[start,stop,null,answer(1),back,answer(1),stop,null,back,null,answer(3),stop],'answer:ok')
  history('discard',[start,stop,stop,null,{kind:'signal',name:'halt'},null,cancel],'refusal:StoppedByHuman')
  history('failure',[start,null,lost,null],changed?'refusal:ModelRefused':'refusal:NoResult')
  history('parent',[start,signal('parent_stop','other'),parent,null,signal('parent_continue'),cancel,null],'refusal:Cancelled')
  history('parent halt',[start,parent,signal('parent_halt'),null],'refusal:StoppedByHuman')
  history('foreign',[start,signal('cancel_request','other'),null,{...answer(1),input:''},cancel],'answer:')
  history('paused cancel',[start,stop,cancel,null],'refusal:Cancelled')
  return {tree,cases,pausable:true}
}
