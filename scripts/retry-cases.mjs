import {readFileSync,readdirSync} from 'node:fs'

const root=new URL('../test/retry/',import.meta.url)
const read=file=>JSON.parse(readFileSync(new URL(file,root)))
const feed=event=>({do:'feed',event})
const answer=(n,input)=>feed({kind:'answer',name:'answer',request:'agent-'+n,input})
const failure=(n,code='Timeout')=>feed({kind:'failure',name:'failure',request:'agent-'+n,code})
const signal=(name,input)=>feed({kind:'signal',name,...(input===undefined?{}:{input})})
const restart=()=>({do:'restart'})
const advance=ms=>({do:'advance',ms})
const pump=()=>({do:'pump'})
function scenario(machine,name,...steps) {
  return {kind:'test',machine,name,start_at:1000,steps:[feed({kind:'start'}),...steps]}
}

export function retryCases() {
  const tree=read('retry.alula.json')
  const cases=readdirSync(new URL('tests/',root)).sort().map(f=>read('tests/'+f))
  const add=(name,...steps)=>cases.push(scenario(tree.machine,name,...steps))
  add('review refusal',answer(1,'draft'),restart(),signal('reject'),restart())
  add('empty reply',answer(1,''),signal('again'),restart(),signal('accept'),restart())
  add('ignored and late',signal('note','early'),failure(1),answer(1,'late'),answer(2,'new'),
    signal('accept'),restart(),signal('accept'))
  add('silence boundary',advance(4999),pump(),restart(),advance(1),pump(),restart(),
    pump(),advance(5001),pump(),answer(3,'ready'),signal('accept'))
  add('explicit timeout',feed({kind:'timeout',name:'timeout',request:'agent-1'}),restart(),failure(2,'ModelRefused'))
  add('no language retry cap',...Array.from({length:8},(_,i)=>failure(i+1)),answer(9,'ok'),signal('accept'))
  return {retry:true,tree,cases}
}

export function boundedRetry(limit=3) {
  const names=new Map(Object.entries({Retry:'Limited',Ask:'Submit',Review:'Inspect',
    Accepted:'Approved',Stopped:'Denied',reply:'draft',got_reply:'echoed',notes:'comments',
    note:'comment',again:'revisit',agent_attempt:'attempts'}))
  const tree=JSON.parse(JSON.stringify(read('retry.alula.json')),(_,v)=>names.get(v)??v)
  const [ask,review]=tree.states
  ask.silence.value=250
  ask.inputs[0].value.value='changed'
  review.rows[0].actions[0].value.value=2
  const retry=ask.rows[1]
  delete retry.restart
  retry.to='Budget'
  retry.event.reasons.push('ConnectionLost')
  tree.states.push({name:'Budget',kind:'fork',reads:['attempts'],rows:[
    {n:1,event:{kind:'now'},cond:{op:'<',left:{op:'name',name:'attempts'},right:{op:'lit',value:limit}},to:'Submit'},
    {n:2,event:{kind:'now'},else:true,actions:[structuredClone(ask.rows[2].actions[0])],to:'Denied'}
  ]})
  const cases=[]
  const add=(name,...steps)=>cases.push(scenario(tree.machine,name,...steps))
  const exhausted={state:'Denied',outcome:'refusal:NoResult',open:[],data:{attempts:limit,stop_reason:'failed'}}
  const failures=Array.from({length:limit},(_,i)=>failure(i+1))
  failures.at(-1).expect=exhausted
  add('exhaustion',...failures,restart(),answer(limit,'late'))
  add('silence exhaustion',...Array.from({length:limit},()=>[advance(250),restart(),pump()]).flat(),
    {do:'restart',expect:exhausted},pump())
  add('last attempt',...failures.slice(0,-1),answer(limit,'last'),signal('comment','review'),
    signal('revisit'),restart(),{...signal('accept'),expect:{outcome:'answer:last',data:{comments:2,rounds:1}}})
  add('terminal failure',failure(1,'ConnectionLost'),restart(),failure(2,'Cancelled'))
  return {retry:true,tree,cases}
}
