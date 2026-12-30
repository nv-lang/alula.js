import {readFileSync,readdirSync} from 'node:fs'

const root=new URL('../test/verdict/',import.meta.url)
const read=file=>JSON.parse(readFileSync(new URL(file,root)))
export function verdictCases(changed=false) {
  let tree=read('verdict.alula.json')
  const cases=changed?[]:readdirSync(new URL('tests/',root)).sort().map(f=>read('tests/'+f))
  if(changed) {
    const names=new Map(Object.entries({Verdict:'Rating',Accepted:'Rated',Rejected:'Invalid',Unsure:'Skip',
      judge:'critic',judge_attempt:'critic_attempt',Judge:'Review',Passed:'Complete',total:'rank',
      points:'amount',verdict_accepted:'doubled',NoResult:'ModelRefused','accepted with ':'rating '}))
    tree=JSON.parse(JSON.stringify(tree),(_,v)=>names.get(v)??v)
    tree.types.variants[0].cases[0].fields[0].name='stars'
    tree.states[0].rows[0].event.bind={stars:'amount'}
    tree.states[0].rows[0].actions[1].params[0].name='value'
    tree.states[0].silence.value=80
  }
  const [yes,no,empty,key,request]=changed?['Rated','Invalid','Skip','stars','critic-1']:
    ['Accepted','Rejected','Unsure','score','judge-1']
  const refusal=changed?'refusal:ModelRefused':'refusal:NoResult'
  function history(name,event,expect) {
    cases.push({name,kind:'test',machine:tree.machine,start_at:1000,steps:[
      {do:'feed',event:{kind:'start'}},{do:'restart'},
      {do:'feed',event:{...event,request:'foreign'},expect:{open:[request],journal:[]}},
      {do:'feed',event:{...event,request},expect},{do:'restart',expect:{journal:[]}},
      {do:'feed',event:{...event,request},expect:{journal:[],open:[]}}]})
  }
  const answer=(variant,fields)=>({kind:'answer',name:'answer',input:{case:variant,fields}})
  for(const n of [0,37]) history('score '+n,answer(yes,{[key]:n}),
    {outcome:(changed?'answer:rating ':'answer:accepted with ')+n})
  history('empty reason',answer(no,{reason:''}),{outcome:refusal})
  history('unsure',answer(empty,{}),{outcome:refusal})
  for(const [i,fields] of [{[key]:-1},{[key]:'7'},{[key]:null},{},{[key]:7,extra:1}].entries())
    history('bad score '+i,answer(yes,fields),{outcome:'none',open:[],journal:[{code:'event_malformed',params:{name:'answer'}}]})
  history('lost',{kind:'failure',name:'failure',code:'ConnectionLost'},{outcome:refusal,data:{note:'connection_lost'}})
  history('deadline',{kind:'timeout',name:'timeout'},{outcome:refusal,cancelled:[request]})
  return {tree,cases,verdict:true}
}
