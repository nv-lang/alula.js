import {readFileSync,readdirSync} from 'node:fs'

const root=new URL('../test/keeper/',import.meta.url)
const read=file=>JSON.parse(readFileSync(new URL(file,root)))
export function keeperCases(changed=false) {
  let tree=read('keeper.alula.json')
  const cases=changed?[]:readdirSync(new URL('tests/',root)).sort().map(f=>read('tests/'+f))
  if(changed) {
    const names=new Map(Object.entries({Keeper:'Turnstile',Wait:'Ready',Count:'Check',Opened:'Passed',
      Denied:'Blocked',allowed:'votes',allow:'vote',deny:'block',signal_allowed:'doubled',
      count:'value',StoppedByHuman:'NoResult'}))
    tree=JSON.parse(JSON.stringify(tree),(_,v)=>names.get(v)??v)
    tree.constants[0].value.value=5
    tree.states[0].rows[0].actions[0].value.value=2
  }
  const [yes,no,foreign,wait,end,fail]=changed?
    ['vote','block','allow','Ready','Passed','Blocked']:['allow','deny','vote','Wait','Opened','Denied']
  const step=(name,expect)=>({do:'feed',event:{kind:'signal',name},expect})
  const unknown=state=>step(foreign,{state,journal:[{code:'event_unknown',params:{name:foreign}}]})
  const restart=()=>({do:'restart',expect:{journal:[]}})
  const add=(n,state=wait,outcome='none')=>step(yes,{state,outcome,journal:[changed?
    {code:'doubled',params:{value:String(n)}}:{code:'signal_allowed',params:{count:String(n)}}]})
  const history=(name,steps)=>cases.push({kind:'test',machine:tree.machine,name,start_at:1000,
    steps:structuredClone([{do:'feed',event:{kind:'start'}},...steps])})
  history('foreign and terminal',[unknown(wait),add(changed?2:1),restart(),unknown(wait),
    ...changed?[add(4),add(6,end,'answer:6')]:[add(2,end,'answer:2')],restart(),
    step(no,{state:end,journal:[{code:'event_ignored',params:{state:end,event:no}}]}),unknown(end)])
  history('partial denial',[add(changed?2:1),restart(),step(no,{state:fail,
    outcome:changed?'refusal:NoResult':'refusal:StoppedByHuman'}),restart(),unknown(fail)])
  return {tree,cases,keeper:true}
}
