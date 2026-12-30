import {canonical,dataOnlyCopy,exact,list,requireShape as check,text} from './shape.mjs'
import {FAIL_VALUES} from './chat-engine.mjs'

const profile='alula/verdict/1'
const keys=(obj,names)=>exact(obj,names.split(' '),'Verdict '+names)
function id(s) {
  check(/^[A-Za-z][A-Za-z0-9_]*$/.test(text(s,'identifier')),'identifier')
  return s
}
function tuple(xs,n) {
  check(list(xs,'tuple').length===n,'arity')
  return xs
}
function lit(x) {
  keys(x,'op value')
  check(x.op==='lit','literal')
  return x.value
}
function ref(x,name) {
  keys(x,'op name')
  check(x.op==='name'&&x.name===name,'reference')
}
function call(x,fn,n) {
  keys(x,'op fn args')
  check(x.op==='call'&&x.fn===fn,'call')
  return tuple(x.args,n)
}

function compile(t) {
  keys(t,'kind alula_version machine revision title types data parties initial states ends')
  check(t.kind==='machine'&&t.alula_version==='0.38'&&t.revision===1,'Verdict version')
  id(t.machine)
  text(t.title,'title')
  keys(t.types,'variants')
  const [type]=tuple(t.types.variants,1)
  keys(type,'name cases')
  const [agent]=tuple(t.parties,1)
  keys(agent,'name id kind result counter')
  check(agent.kind==='agent'&&agent.result===id(type.name)&&agent.id===id(agent.name),'agent')
  const [score,note]=tuple(t.data,2)
  check(new Set([score.name,note.name,agent.counter].map(id)).size===3,'data names')
  for(const field of t.data) {
    keys(field,'name type initial')
    keys(field.initial,'expr')
    check(field.type===(field===score?'int>=0':'str')&&lit(field.initial.expr)===(field===score?0:''),'initial')
  }
  const [ask,...ends]=tuple(t.states,4)
  check(new Set(t.states.map(s=>id(s.name))).size===4,'state names')
  keys(ask,'name kind reads party silence inputs rows')
  check(ask.kind==='appeal'&&ask.party===agent.name&&t.initial===ask.name,'appeal')
  tuple(ask.reads,0)
  const silence=lit(ask.silence)
  check(Number.isSafeInteger(silence)&&silence>0,'silence')
  const [input]=tuple(ask.inputs,1)
  keys(input,'field value reads')
  const prompt=lit(input.value)
  check(input.reads==='party'&&typeof prompt==='string','input')
  id(input.field)
  const answers=new Map()
  tuple(type.cases,3)
  let failure
  for(const [i,row] of tuple(ask.rows,4).entries()) {
    keys(row,'n event actions to')
    const e=row.event,variant=type.cases[i]
    const target=[score,note,null,note][i]
    check(row.n===i+1&&row.to===ends[i===3?1:i].name,'row destination')
    let field,binding
    if(variant) {
      keys(variant,target?'name fields':'name')
      keys(e,target?'kind variant bind':'kind variant')
      check(e.kind==='answer_variant'&&e.variant===id(variant.name)&&!answers.has(e.variant),'case')
      if(target) {
        const [f]=tuple(variant.fields,1)
        keys(f,'name type')
        check(f.type===target.type,'field type')
        field=id(f.name)
        exact(e.bind,[field],'bind')
        binding=id(e.bind[field])
      }
    } else {
      keys(e,'kind bind')
      check(e.kind==='failure','failure')
      binding=id(e.bind)
    }
    const actions=tuple(row.actions,target?2:1)
    if(target) {
      const assign=actions[0]
      keys(assign,'do target value')
      check(assign.do==='assign'&&assign.target===target.name,'assign')
      ref(variant?assign.value:call(assign.value,'text',1)[0],binding)
    }
    const log=actions.at(-1)
    keys(log,target?'do code params':'do code')
    check(log.do==='journal','journal')
    id(log.code)
    let param
    if(target) {
      const [p]=tuple(log.params,1)
      keys(p,'name value')
      param=id(p.name)
      ref(i===1?p.value:call(p.value,'text',1)[0],binding)
    }
    const plan={to:row.to,field,target,code:log.code,param}
    if(variant) answers.set(e.variant,plan)
    else failure=plan
  }
  keys(t.ends,'result rows')
  check(t.ends.result==='str','result')
  const outcomes=new Map()
  for(const [i,row] of tuple(t.ends.rows,3).entries()) {
    const end=ends[i],a=row.answer
    keys(end,'name kind reads')
    keys(row,'state n when answer')
    check(end.kind==='end'&&row.state===end.name&&row.n===1&&lit(row.when)===true,'end')
    if(i<2) check(tuple(end.reads,1)[0]===t.data[i].name,'reads')
    else tuple(end.reads,0)
    if(i===0) {
      keys(a,'kind value')
      const [prefix,num]=call(a.value,'concat',2)
      const label=lit(prefix)
      check(a.kind==='answer'&&typeof label==='string','answer')
      ref(call(num,'text',1)[0],score.name)
      outcomes.set(row.state,data=>'answer:'+label+data[score.name])
    } else {
      keys(a,'kind code text')
      keys(a.code,'op type name')
      check(a.kind==='refusal'&&a.code.op==='variant'&&a.code.type==='FailCode'&&FAIL_VALUES.has(a.code.name),'refusal')
      if(i===1) ref(a.text,note.name)
      else check(typeof lit(a.text)==='string','reason')
      outcomes.set(row.state,()=>'refusal:'+a.code.name)
    }
  }
  return {agent,score,note,silence,inputs:{[input.field]:prompt},answers,failure,outcomes}
}

function matches(obj,names) {
  return obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===names.length&&
    names.every(k=>Object.hasOwn(obj,k))
}

export function loadVerdict(tree) {
  const t=dataOnlyCopy(tree)
  const {agent,score,note,silence,inputs,answers,failure,outcomes}=compile(t)
  const identity=canonical(t),request=agent.id+'-1'
  function instance(options={},point) {
    const opts=dataOnlyCopy(options)
    exact(opts,Object.hasOwn(opts??{},'startAt')?['startAt']:[],'options')
    const {startAt=0}=opts
    check(Number.isSafeInteger(startAt)&&startAt>=0&&Number.isSafeInteger(startAt+silence),'start time')
    const data={[score.name]:0,[note.name]:'',[agent.counter]:0}
    let state=t.initial,journal=[],started=false,response=null
    const open=()=>started&&!response
    const pending=()=>open()?{id:request,input:{...inputs},deadline:startAt+silence}:null
    function snapshot() {
      return {state,data:{...data},journal:dataOnlyCopy(journal),outcome:outcomes.get(state)?.(data)??'none',
        open:open()?[request]:[],sent:started?[request]:[],cancelled:response?.kind==='timeout'?[request]:[],queue:[]}
    }
    function feed(value) {
      const e=dataOnlyCopy(value)
      dataOnlyCopy({response:e})
      if(!started) {
        keys(e,'kind')
        check(e.kind==='start','start')
        started=true
        data[agent.counter]=1
        return snapshot()
      }
      check(['answer','failure','timeout'].includes(e?.kind)&&e.name===e.kind,'event')
      keys(e,'kind name request'+(e.kind==='answer'?' input':e.kind==='failure'?' code':''))
      text(e.request,'request')
      if(e.kind==='failure') check(FAIL_VALUES.has(e.code),'failure code')
      journal=[]
      if(!open()||e.request!==request) return snapshot()
      response=e
      let plan=failure,binding=FAIL_VALUES.get(e.code??'Timeout')
      if(e.kind==='answer') {
        const v=e.input
        plan=matches(v,['case','fields'])?answers.get(v.case):undefined
        if(plan&&!matches(v.fields,plan.field?[plan.field]:[])) plan=undefined
        if(plan?.field) {
          binding=v.fields[plan.field]
          if(plan.target===score?!(Number.isSafeInteger(binding)&&binding>=0):typeof binding!=='string') plan=undefined
        }
      }
      if(plan) {
        if(plan.target) data[plan.target.name]=binding
        journal=[{code:plan.code,params:plan.param?{[plan.param]:String(binding)}:{}}]
        state=plan.to
      } else journal=[{code:'event_malformed',params:{name:e.name}}]
      return snapshot()
    }
    function checkpoint() {
      return {profile,tree:identity,startAt,started,response:dataOnlyCopy(response),state,data:{...data}}
    }
    if(point) {
      if(point.started) feed({kind:'start'})
      if(point.response!==null) feed(point.response)
      check(canonical(point)===canonical(checkpoint()),'checkpoint mismatch')
      journal=[]
    }
    return Object.freeze({feed,pending,snapshot,checkpoint})
  }
  function restore(value) {
    const p=dataOnlyCopy(value)
    keys(p,'profile tree startAt started response state data')
    check(p.profile===profile&&p.tree===identity,'checkpoint identity')
    return instance({startAt:p.startAt},p)
  }
  return Object.freeze({profile,create:options=>instance(options),restore})
}
