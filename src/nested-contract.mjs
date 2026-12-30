import {canonical,exact,list,requireShape as check,text} from './shape.mjs'
import {checkPause} from './pause-contract.mjs'
import {FAIL_VALUES} from './chat-engine.mjs'

const keys=(obj,names)=>exact(obj,names.split(' '),'nested '+names)
const same=(actual,expected,what)=>check(canonical(actual)===canonical(expected),what)
const ref=name=>({op:'name',name})
const lit=value=>({op:'lit',value})
const call=(fn,...args)=>({op:'call',fn,args})
const binary=(op,left,right)=>({op,left,right})
const field=(of,name)=>({op:'field',of,name})
const required=name=>call('require',ref(name))
const length=name=>call('length',ref(name))
const empty={op:'list',items:[]}
const init=(name,type,expr)=>({name,type,initial:{expr}})
const from=({name,type})=>({name,type,initial:{from_input:name}})
const arg=(field,value)=>({field,value,reads:'party'})
const output={name:'CallOutput',fields:[{name:'answer',type:'str'},{name:'score',type:'int>=0'}]}
const inputs=[{name:'label',type:'str'},{name:'count',type:'int>=0'},{name:'profile',type:'str'}]
const natural=x=>Number.isSafeInteger(x)&&x>=0
const positive=x=>natural(x)&&x>0
const string=x=>typeof x==='string'
function id(x) {
  check(x!=='__proto__'&&/^[\p{L}_][\p{L}\p{N}_]*$/u.test(text(x,'identifier')),'identifier')
  return x
}
function unique(names) {
  check(new Set(names.map(id)).size===names.length,'duplicate name')
}
function tuple(xs,n) {
  check(list(xs,'list').length===n,'arity')
  return xs
}
function literal(x,valid) {
  keys(x,'op value')
  check(x.op==='lit'&&valid(x.value),'literal type')
  return x.value
}
function source(x,name) {
  if(x.op==='lit') literal(x,string)
  else same(x,ref(name),'input binding')
}

// The evaluator only sees trees whose complete paths have been checked.
// A slot is optional only where the corresponding runtime can omit it.
function common(t,role,callee) {
  const group=role==='group',kid=role==='child'
  const extra=group&&t.constants?' constants':(group||kid&&t.params)?' params':''
  keys(t,'kind alula_version machine revision title types input data parties request_limit signals includes initial error_end common_events states ends'+extra)
  check(t.kind==='machine'&&t.alula_version==='0.38'&&t.revision===1,'nested version')
  id(t.machine)
  text(t.title,'title')
  keys(t.types,'records variants')
  keys(t.input,'fields')
  keys(t.ends,'result rows')
  const [party,enhanced]=tuple(t.parties,2)
  unique([party.name,enhanced.name])
  const data=list(t.data,'data')
  const states=list(t.states,'states')
  unique(states.map(s=>s.name))
  unique([...data.map(d=>d.name),...(group?[]:[party.counter]),enhanced.counter,
    ...(t.params??t.constants??[]).map(p=>p.name),'event','state','ends','party','input','id','author','source','human_word'])
  const [halt,error,pause]=states.slice(-3)
  check(t.initial===states[0].name&&t.error_end===error.name&&pause.name==='Pause'&&halt.name==='Halted'&&error.name==='Errored','control states')
  same(error,{name:error.name,kind:'end',reads_all:true,entry:[
    {do:'journal_value',value:ref('transition_note')},{do:'journal_all'}]},'error handler')
  checkPause(t,pause,halt,{nested:true,callee,group})
  if(!group) same(t.request_limit,lit(1),'single request')
  if(kid) {
    keys(party,'name id kind result counter')
    check(party.kind==='agent'&&party.result==='str','agent')
  } else {
    keys(party,'name id kind nested input callee_types result profile counter')
    check(party.kind==='machine'&&party.nested===callee&&party.result===output.name,'child contract')
    same(party.input,inputs,'child input')
    same(party.callee_types,[output.name],'child output')
    if(group) {
      const prefix=party.profile.left
      literal(prefix,string)
      same(party.profile,binary('+',prefix,ref('party')),'member profile')
    } else literal(party.profile,string)
  }
  if(group) check(party.id==='','set party')
  else unique([party.id,enhanced.id])
  if(!kid) same(halt,{name:halt.name,kind:'end',reads:['reason']},'halt end')
  return {party,halt,error}
}

function refuses(row,state,n,when,reason) {
  const a=row.answer
  check(FAIL_VALUES.has(a.code.name),'refusal code')
  if(!reason) literal(a.text,string)
  same(row,{state,n,when,answer:{kind:'refusal',code:{op:'variant',type:'FailCode',name:a.code.name},
    text:reason?ref(reason):a.text}},'guarded refusal')
}
function ends(t,done,type,value,extra) {
  check(t.ends.result===type,'result type')
  const rows=tuple(t.ends.rows,extra.length+3)
  same(rows[0],{state:done.name,n:1,when:lit(true),answer:{kind:'answer',value}},'answer expression')
  extra.forEach((args,i)=>refuses(rows[i+1],...args))
  const offset=extra.filter(([state])=>state==='Halted').length
  for(const [i,name] of ['Halted','Cancelled'].entries()) {
    const guard=binary('and',call('has',ref('reason')),binary('==',required('reason'),{op:'variant',type:'PauseReason',name}))
    refuses(rows[1+extra.length+i],'Halted',offset+i+1,guard)
  }
}

// Bindings are local to a row. Check the write and the journal in either
// order only when the log reads the binding or immutable input.
function response(row,n,to,kind,write,logs,timeout=false) {
  keys(row,'n event actions to')
  check(row.n===n&&row.to===to,'row destination')
  const bind=id(row.event.bind)
  check(!['party','event','state','ends','label','count'].includes(bind),'shadowed binding')
  same(row.event,{kind,bind,...timeout?{reasons:['Timeout']}:{}},'event')
  const x=ref(bind)
  const actions=tuple(row.actions,2)
  const log=actions.find(a=>a.do==='journal')
  same(actions.find(a=>a.do!=='journal'),write(x),'write target or type')
  keys(log,'do code params')
  const params=logs(x)[log.code]
  check(Array.isArray(params),'journal code')
  same(log.params,params.map(([name,value])=>({name,value})),'journal arguments')
}
const assign=(target,value)=>({do:'assign',target,value})
const lost=x=>({work_lost:[['reason',call('text',x)]]})
const worked=x=>({worked:[['text',x]]})

function childContract(t) {
  const {party,halt,error}=common(t,'child')
  same(t.types.records,[output],'record declaration')
  same(t.input.fields,inputs,'callee input')
  const [work,done]=tuple(t.states,5)
  const [caption,issue]=tuple(t.data.slice(7),2).map(d=>d.name)
  const [ok,timeout,failed]=tuple(work.rows,3)
  const reasons=[timeout,failed].map(row=>id(row.actions.find(a=>a.do==='assign').value.value))
  unique(reasons)
  same(t.data.slice(4),[...inputs.map(from),init(caption,'?str',lit(null)),
    init(issue,['',...reasons].map(x=>JSON.stringify(x)).join(' | '),lit(''))],'child initial values')
  keys(work,'name kind reads party silence inputs rows')
  check(work.kind==='appeal'&&work.party===party.name,'child appeal')
  same(work.reads,['label'],'worker reads')
  same(work.inputs,[arg('prompt',ref('label'))],'worker input')
  if(t.params) {
    const [param]=tuple(t.params,1)
    keys(param,'name type default project_key')
    check(param.type==='int>=0','deadline type')
    id(param.project_key)
    literal(param.default,positive)
    same(work.silence,ref(id(param.name)),'silence parameter')
  } else literal(work.silence,positive)
  response(ok,1,done.name,'answer',x=>assign(caption,x),x=>({...worked(x),callee_answered:[['label',ref('label')]]}))
  for(const [i,row] of [timeout,failed].entries())
    response(row,i+2,halt.name,'failure',()=>assign(issue,lit(reasons[i])),
      x=>({...lost(x),...i?{callee_failed:[['reason',call('text',x)]]}:{callee_silent:[['label',ref('label')]]}}),!i)
  same(done,{name:done.name,kind:'end',reads:['count',caption]},'child answer reads')
  same(halt,{name:halt.name,kind:'end',reads:['reason',issue],except:{field:issue,values:['']}},'child halt')
  const score=t.ends.rows[0].answer.value.fields.score
  let increment=0
  if(score.op==='lit') literal(score,natural)
  else if(score.op==='+') {
    increment=literal(score.right,natural)
    same(score,binary('+',ref('count'),lit(increment)),'score addition')
  } else same(score,ref('count'),'score')
  ends(t,done,output.name,{op:'record',type:output.name,fields:{answer:required(caption),score}},
    [[error.name,1,lit(true)],...reasons.map((r,i)=>[halt.name,i+1,binary('==',ref(issue),lit(r)),issue])])
  return increment
}

function request(appeal,party,name,group,increment) {
  check(appeal.kind==='appeal'&&appeal.party===party.name,'nested appeal')
  same(appeal.reads,[name],'request reads')
  const [label,count]=tuple(appeal.inputs,2)
  source(label.value,group?'party':name)
  check(natural(literal(count.value,natural)+increment),'score overflow')
  same(appeal.inputs,[arg('label',label.value),arg('count',count.value)],'request fields')
}
function single(t,child,increment) {
  const {party,error}=common(t,'single',child.machine)
  const [appeal,done,failed]=tuple(t.states,6)
  const [input]=tuple(t.input.fields,1)
  same(input,{name:id(input.name),type:'str'},'parent input')
  same(t.types.records,[output],'parent record')
  const [,proof,fault]=tuple(t.data.slice(4),3).map(d=>d.name)
  same(t.data.slice(4),[from(input),init(proof,'?CallOutput',lit(null)),init(fault,'str',lit(''))],'parent data')
  keys(appeal,'name kind reads party inputs rows')
  request(appeal,party,input.name,false,increment)
  const [ok,loss]=tuple(appeal.rows,2)
  response(ok,1,done.name,'answer',x=>assign(proof,x),x=>({
    ...worked(field(x,'answer')),child_answered:[['answer',field(x,'answer')],['score',call('text',field(x,'score'))]]}))
  response(loss,2,failed.name,'failure',x=>assign(fault,call('text',x)),
    x=>({...lost(x),child_failed:[['code',call('text',x)]]}))
  same(done,{name:done.name,kind:'end',reads:[proof]},'parent answer reads')
  same(failed,{name:failed.name,kind:'end',reads:[fault]},'failure reads')
  const answer=field(required(proof),'answer')
  const score=field(required(proof),'score')
  const expr=t.ends.rows[0].answer.value
  const result=t.ends.result
  let value
  switch(result) {
    case 'str':
      value=expr.op==='call'?call('concat',answer,call('text',score)):answer
      break
    case 'int':
      value=score
      break
    case 'bool':
      value=binary('==',answer,lit(literal(expr.right,string)))
      break
    default: check(false,'parent result type')
  }
  ends(t,done,result,value,[[failed.name,1,lit(true),fault],[error.name,1,lit(true)]])
}

function group(t,child,increment) {
  const {party,error}=common(t,'group',child.machine)
  const [input]=tuple(t.input.fields,1)
  const name=id(input.name)
  same(input,{name,type:'[]str'},'group input')
  const record=id(t.types.records[0].name)
  check(!['CallOutput','PauseReason','FailCode'].includes(record),'group record')
  same(t.types.records,[{name:record,fields:[{name:'name',type:'str'},{name:'attempt',type:'int>=0'}]},output],'member schema')
  const [,,map,answered,lost]=tuple(t.data.slice(4),5)
  const [,key,value]=tuple(map.initial.expr.args,3)
  const lambda=(expr,body)=>{
    const x=id(expr.params[0])
    return {op:'lambda',params:[x],body:body(ref(x))}
  }
  const dict=call('dict',field(ref('input'),name),lambda(key,x=>x),
    lambda(value,x=>({op:'record',type:record,fields:{name:x,attempt:lit(0)}})))
  const yes=answered.name,no=lost.name
  same(t.data.slice(4),[from(input),init('to_send','[]str',empty),init(map.name,'{str: '+record+'}',dict),
    init(yes,'[]str',empty),init(no,'[]str',empty)],'group data')
  check(party.counter===map.name+'[*].attempt','attempt field')
  const [limit]=tuple(t.params??t.constants,1)
  keys(limit,t.params?'name type default project_key':'name type value')
  if(t.params) id(limit.project_key)
  literal(t.params?limit.default:limit.value,positive)
  check(limit.type==='int>=1','limit type')
  same(t.request_limit,ref(id(limit.name)),'limit binding')
  const split=t.states.length===8
  const [prepare]=tuple(t.states,split?8:7)
  const [appeal,join,done]=t.states.slice(-6)
  const event={kind:'now'}
  same(prepare,{name:prepare.name,kind:'operation',reads:[name],rows:[
    {n:1,event,actions:[assign('to_send',ref(name))],to:t.states[1].name}]},'prepare queue')
  function fork(state,reads,cond) {
    same(state,{name:state.name,kind:'fork',reads,rows:[
      {n:1,event,cond,to:done.name},{n:2,event,else:true,to:appeal.name}]},'fork')
  }
  if(split) fork(t.states[1],[name],binary('==',length(name),lit(0)))
  keys(appeal,'name kind reads party set inputs rows')
  same(appeal.set,ref(name),'group set')
  request(appeal,party,name,true,increment)
  const [ok,loss]=tuple(appeal.rows,2)
  const push=target=>()=>({do:'push',target,value:ref('party')})
  const logs=(suffix,key,value)=>{
    const params=[['party',ref('party')],[key,value]]
    return {['job_'+suffix]:params,['lens_'+suffix]:params}
  }
  response(ok,1,join.name,'answer',push(yes),x=>logs('answered','answer',field(x,'answer')))
  response(loss,2,join.name,'failure',push(no),x=>logs('lost','code',call('text',x)))
  fork(join,[name,yes,no],binary('>=',binary('+',length(yes),length(no)),length(name)))
  same(done,{name:done.name,kind:'end',reads:[yes]},'group answer reads')
  const count=t.ends.result==='int'
  ends(t,done,count?'int':'[]str',count?length(yes):ref(yes),[[error.name,1,lit(true)]])
}

export function validate(pair) {
  keys(pair,'parent child')
  const {parent,child}=pair
  unique([parent.machine,child.machine])
  const increment=childContract(child)
  if(parent.parties[0].id==='') group(parent,child,increment)
  else single(parent,child,increment)
}
