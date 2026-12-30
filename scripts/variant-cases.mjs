import {readFileSync,readdirSync} from 'node:fs'

const root=new URL('../test/variants/',import.meta.url)
const read=file=>JSON.parse(readFileSync(new URL(file,root)))
const feed=event=>({do:'feed',event})
const answer=(request,input)=>feed({kind:'answer',name:'answer',request,input})
const retry=()=>answer('agent-1',{case:'Retry',fields:{}})
const restart=()=>({do:'restart'})
function scenario(machine,name,...steps) {
  return {kind:'test',machine,name,start_at:1000,steps:[feed({kind:'start'}),...steps]}
}

export function variantCases() {
  const tree=read('variants.alula.json')
  const cases=readdirSync(new URL('tests/',root)).sort().map(f=>read('tests/'+f))
  cases.push(scenario(tree.machine,'stale after retry',retry(),restart(),retry(),
    answer('agent-2',{case:'Done',fields:{text:'ready'}}),restart()))
  for(const [i,input] of [{case:'Other',fields:{}},{case:'Done',fields:{text:'ok',extra:true}},
    {case:'Retry'},{case:'Fail',fields:{why:false}}].entries())
    cases.push(scenario(tree.machine,'malformed '+i,answer('agent-1',input),restart()))
  cases.push(scenario(tree.machine,'failure code Timeout',
    feed({kind:'failure',name:'failure',request:'agent-1',code:'Timeout'}),restart(),
    feed({kind:'timeout',name:'timeout',request:'agent-2'}),restart()))
  return {variants:true,tree,cases}
}

export function alternateVariants() {
  const rename=new Map(Object.entries({
    Variants:'Dispatch',Outcome:'Reply',Done:'Complete',Retry:'Again',Fail:'Declined',
    tries:'attempts',result:'output',Ask:'Submit',Fin:'Success',Bad:'Decline',
    t:'note',got:'echoed',retrying:'asked_again_silent'
  }))
  const tree=JSON.parse(JSON.stringify(read('variants.alula.json')),(_,v)=>rename.get(v)??v)
  const ask=tree.states[0]
  ask.accept[0].actions[0].value.right.value=2
  ask.accept[1].actions[0].value.right.value=3
  ask.silence.value=250
  ask.inputs[0].value.value='dispatch'
  ask.rows[3].event.reasons=['ConnectionLost']
  const again=answer('agent-1',{case:'Again',fields:{}})
  again.expect={state:'Submit',data:{attempts:2},journal:[{code:'asked_again_silent',params:{}}]}
  const complete=answer('agent-2',{case:'Complete',fields:{text:'yes'}})
  complete.expect={state:'Success',outcome:'answer:yes',data:{attempts:4,output:'yes'},
    journal:[{code:'echoed',params:{text:'yes'}}]}
  const failure=feed({kind:'failure',name:'failure',code:'Timeout',request:'agent-1'})
  failure.expect={state:'Decline',outcome:'refusal:NoResult',data:{attempts:3,output:'timeout'}}
  return {variants:true,tree,cases:[
    scenario(tree.machine,'renamed retry',again,restart(),complete,restart()),
    scenario(tree.machine,'changed failure filter',failure,restart())
  ]}
}

// Both programs use their own declared deadline. An explicit pump is
// the scheduling boundary, including after a checkpoint round trip.
export function deadlineCases(alternate=false) {
  const {tree}=alternate ? alternateVariants() : variantCases()
  const delay=alternate ? 250 : 5000
  const advance=ms=>({do:'advance',ms})
  const pump=()=>({do:'pump'})
  const done=()=>answer('agent-1',{case:alternate?'Complete':'Done',fields:{text:'winner'}})
  const deliver=event=>({do:'deliver',event:event.event})
  const retry=()=>answer('agent-1',{case:alternate?'Again':'Retry',fields:{}})
  const cases=[]
  const add=(name,...steps)=>cases.push(scenario(tree.machine,name,...steps))
  for(const delta of [-1,0,1]) {
    const ms=delay+delta
    add('deadline '+delta,advance(ms),restart(),pump(),restart(),pump())
    add('answer first '+delta,advance(ms),done(),pump(),restart())
    add('pump first '+delta,advance(ms),pump(),done(),restart(),pump())
    add('delivered '+delta,deliver(done()),advance(ms),restart(),pump(),restart(),pump())
  }
  add('fresh retry deadline',advance(delay),deliver(retry()),restart(),pump(),
    advance(delay-1),restart(),pump(),advance(1),restart(),pump(),restart(),pump())
  add('old response after retry',advance(delay-1),retry(),advance(1),done(),pump(),
    advance(delay-1),restart(),pump(),restart())
  return {variants:true,tree,cases}
}
