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
  return {kind:'responses',variants:true,tree,cases}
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
  return {kind:'alternate',variants:true,tree,cases:[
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
  return {kind:'deadlines',variants:true,tree,cases}
}

export function inboxCases(alternate=false) {
  const {tree}=alternate ? alternateVariants() : variantCases()
  const delay=alternate ? 250 : 5000
  const advance=()=>({do:'advance',ms:delay})
  const pump=()=>({do:'pump'})
  const done=(id=1)=>answer('agent-'+id,{case:alternate?'Complete':'Done',fields:{text:'winner'}})
  const deliver=step=>({do:'deliver',event:step.event})
  const again=()=>answer('agent-1',{case:alternate?'Again':'Retry',fields:{}})
  const cases=[]
  const add=(name,...steps)=>cases.push(scenario(tree.machine,name,...steps))
  add('old done after feed retry',deliver(done()),again(),restart(),advance(),pump(),pump())
  add('old retry after feed done',deliver(again()),done(),restart(),pump())
  for(const n of [15,16,17]) {
    const old=()=>Array.from({length:n-1},()=>deliver(done()))
    add('quantum '+n,deliver(again()),...old(),restart(),advance(),pump(),restart(),pump())
    // The final reply belongs to agent-2. At position 17 it loses to
    // silence even though the next pump sees it in the inbox.
    add('deadline at position '+n,...old(),again(),deliver(done(2)),advance(),restart(),pump(),restart(),pump())
    add('not due at position '+n,...old(),again(),deliver(done(2)),restart(),pump(),restart(),pump())
  }
  return {kind:'inbox',variants:true,tree,cases}
}

export function variantSuites() {
  return [variantCases(),alternateVariants(),deadlineCases(),deadlineCases(true),inboxCases(),inboxCases(true),dispatchCases(),dispatchCases(true),timerEffects(),timerEffects(true)]
}

export function dispatchCases(alternate=false) {
  const {tree}=alternate ? alternateVariants() : variantCases()
  const accept=({event})=>({do:'accept',event})
  const start=()=>accept(feed({kind:'start'}))
  const send=()=>({do:'dispatch'})
  const pump=()=>({do:'pump'})
  const again=()=>accept(answer('agent-1',{case:alternate?'Again':'Retry',fields:{}}))
  const done=id=>accept(answer('agent-'+id,{case:alternate?'Complete':'Done',fields:{text:'ok'}}))
  const timeout=()=>accept(feed({kind:'timeout',name:'timeout',request:'agent-1'}))
  const advance=()=>({do:'advance',ms:alternate ? 250 : 5000})
  const cases=[]
  function add(name,...steps) {
    cases.push({kind:'test',machine:tree.machine,name,start_at:1000,steps:[start(),...steps]})
  }
  add('start then dispatch',restart(),send(),restart(),send(),send())
  add('cancel sent',send(),timeout(),restart(),send(),restart(),send())
  add('cancel before send',timeout(),restart(),send(),restart(),send())
  add('retry and stale',send(),again(),again(),restart(),send(),restart(),send(),done(2),send())
  add('closed before send',done(1),restart(),send(),restart(),send())
  add('retry before send',again(),restart(),send(),restart(),send(),done(2))
  add('due before send',advance(),restart(),pump(),restart(),pump())
  add('queued reply', {do:'deliver',event:again().event},restart(),send(),restart(),pump(),send())
  add('feed flush',feed(again().event),restart(),send(),advance(),pump(),restart(),send())
  add('late feed flush',send(),again(),feed(again().event),restart(),send())
  return {kind:'dispatch',variants:true,tree,cases}
}

// Independent observations guard against a matching error in two JS runs.
export function timerEffects(alternate=false) {
  const {tree}=alternate ? alternateVariants() : variantCases()
  const delay=alternate?250:5000
  const send=()=>({do:'dispatch'})
  const pump=()=>({do:'pump'})
  const advance=ms=>({do:'advance',ms})
  const done=(n,text)=>answer('agent-'+n,{case:alternate?'Complete':'Done',fields:{text}}).event
  const again=answer('agent-1',{case:alternate?'Again':'Retry',fields:{}}).event
  const deliver=event=>({do:'deliver',event})
  const cases=[]
  for(const delta of [-1,0,1]) {
    const clock=()=>advance(delay+delta)
    function add(name,n,timeout,...steps) {
      const sent=n===1?['agent-1']:['agent-1','agent-2']
      const cancelled=timeout?['agent-'+n]:[]
      const expect={open:[],sent,cancelled,queue:[],outcome:timeout?'refusal:NoResult':'answer:first'}
      cases.push({kind:'test',machine:tree.machine,name:name+' '+delta,start_at:1000,steps:[
        {do:'accept',event:{kind:'start'},expect:{sent:[],queue:['send agent-1']}},
        restart(),{...send(),expect:{sent:['agent-1'],queue:[]}},restart(),send(),
        ...steps,restart(),send(),{...pump(),expect:{...expect,journal:[]}}
      ]})
    }
    const replies=n=>[deliver(done(n,'first')),deliver(done(n,'second')),restart(),pump()]
    add('queued wins',1,false,clock(),...replies(1),feed(done(1,'late')))
    add('pump first',1,delta>=0,clock(),pump(),restart(),feed(done(1,'first')),feed(done(1,'second')))
    // The second deadline is relative to retry time. Cross the original one.
    const retrySteps=()=>[advance(delay-1),{do:'accept',event:again},restart(),send(),restart(),
      feed(done(1,'stale')),clock()]
    add('retry queued',2,false,...retrySteps(),...replies(2))
    add('retry pump',2,delta>=0,...retrySteps(),pump(),restart(),feed(done(2,'first')),feed(done(2,'late')))
  }
  // Exact SDK sequence of the SQLite writers. Process failures before a
  // sender commit leave no additional steps in the recovered checkpoint.
  cases.push({kind:'test',machine:tree.machine,name:'writer recovery',start_at:1000,steps:[
    {do:'accept',event:{kind:'start'}},restart(),send(),{do:'accept',event:again},
    {...restart(),expect:{sent:['agent-1'],queue:['send agent-2']}},
    send(),deliver(done(2,'first')),deliver(done(2,'second')),
    {...restart(),expect:{sent:['agent-1','agent-2'],queue:['in answer','in answer']}},
    advance(delay),pump(),
    {...restart(),expect:{outcome:'answer:first',queue:[],cancelled:[],journal:[]}}
  ]})
  const task=alternate?'dispatch':'go'
  cases.push({kind:'test',machine:tree.machine,name:'receipt replay',start_at:1000,steps:[
    {do:'accept',event:{kind:'start'}},restart(),send(),restart(),
    deliver(done(1,task)),restart(),
    {...pump(),expect:{sent:['agent-1'],cancelled:[],queue:[],outcome:'answer:'+task}}
  ]})
  const chain=[{do:'accept',event:{kind:'start'}}]
  for(let n=1;n<=8;n++) {
    const event=n===8?done(n,'final'):{...again,request:'agent-'+n}
    chain.push(restart(),send(),restart(),{do:'accept',event})
  }
  chain.push({...restart(),expect:{sent:Array.from({length:8},(_,i)=>'agent-'+(i+1)),
    open:[],cancelled:[],queue:[],outcome:'answer:final'}})
  cases.push({kind:'test',machine:tree.machine,name:'receipt window',start_at:1000,steps:chain})
  const skips=[{do:'accept',event:{kind:'start'}}]
  for(let n=1;n<=7;n++) {
    skips.push(restart())
    if(n>=3 && n<=6) skips.push(send())
    const event=n===7?{kind:'timeout',name:'timeout',request:'agent-7'}:{...again,request:'agent-'+n}
    const next=n===7?'cancel agent-7':'send agent-'+(n+1)
    const queue=n<=2||n===7?['send agent-'+n,next]:[next]
    skips.push({do:'accept',event,expect:{queue}},{...restart(),expect:{queue:[next]}})
  }
  skips.push(send(),restart(),{...send(),expect:{sent:['agent-3','agent-4','agent-5','agent-6'],
    cancelled:['agent-7'],queue:[],open:[],outcome:'refusal:NoResult'}})
  cases.push({kind:'test',machine:tree.machine,name:'retire unsent',start_at:1000,steps:skips})
  cases.push({kind:'test',machine:tree.machine,name:'reconcile cancellation',start_at:1000,steps:[
    {do:'accept',event:{kind:'start'}},restart(),advance(delay),
    {do:'accept',event:{kind:'timeout',name:'timeout',request:'agent-1'},
      expect:{queue:['send agent-1','cancel agent-1']}},
    {...restart(),expect:{queue:['cancel agent-1'],sent:[]}},
    send(),restart(),feed(done(1,'late')),restart(),
    {...send(),expect:{queue:[],sent:[],cancelled:['agent-1'],outcome:'refusal:NoResult'}}
  ]})
  return {kind:'timerEffects',variants:true,tree,cases}
}
