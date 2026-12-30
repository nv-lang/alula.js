import {canonical,dataOnlyCopy,exact,list,requireShape as check,text} from './shape.mjs'
import {FAIL_VALUES} from './chat-engine.mjs'

const profile='alula/gate/1'
const keys=(obj,names)=>exact(obj,names.split(' '),'Gate '+names)
function id(s) {
  check(/^[A-Za-z][A-Za-z0-9_]*$/.test(text(s,'identifier')),'identifier')
  return s
}
function distinct(names) {
  check(new Set(names.map(id)).size===names.length,'duplicate identifier')
}
function tuple(xs,n) {
  check(list(xs,'tuple').length===n,'arity')
  return xs
}
function ref(x,name) {
  keys(x,'op name')
  check(x.op==='name'&&x.name===name,'reference')
}
function lit(x) {
  keys(x,'op value')
  check(x.op==='lit','literal')
  return x.value
}
function call(x,fn) {
  keys(x,'op fn args')
  check(x.op==='call'&&x.fn===fn,'call')
  return tuple(x.args,1)[0]
}
function binary(x,op) {
  keys(x,'op left right')
  check(x.op===op,'operator')
}
function compile(t) {
  keys(t,'kind alula_version machine revision title data parties signals initial common_events states ends')
  check(t.kind==='machine'&&t.alula_version==='0.38'&&t.revision===1,'Gate version')
  id(t.machine)
  text(t.title,'title')
  const [count,reason,prior]=tuple(t.data,3)
  check(prior.name==='previous','@previous datum')
  for(const [i,d] of t.data.entries()) {
    keys(d,i?'name type initial':'name type initial monotonic')
    keys(d.initial,'expr')
    check(lit(d.initial.expr)===[0,'',null][i],'initial data')
  }
  check(count.type==='int>=0'&&count.monotonic===true&&prior.type==='?str','data type')
  const [agent,human]=tuple(t.parties,2)
  keys(agent,'name id kind result counter')
  keys(human,'name id kind counter signals')
  distinct([agent.name,human.name])
  distinct([count.name,reason.name,prior.name,agent.counter,human.counter,'state','event'])
  check(agent.name===agent.id&&human.name===human.id&&agent.kind==='agent'&&agent.result==='str'&&human.kind==='enhanced','party')
  const [stop]=tuple(t.signals,1),[resume,halt]=tuple(human.signals,2)
  distinct([stop.name,resume.name,halt.name])
  keys(halt,'name')
  for(const sig of [stop,resume]) {
    keys(sig,'name fields')
    for(const f of tuple(sig.fields,2)) {
      keys(f,'name type')
      check(f.type==='str','signal field')
    }
    distinct(sig.fields.map(f=>f.name))
  }
  const [work,pause,done,failed]=tuple(t.states,4)
  distinct(t.states.map(s=>s.name))
  for(const [i,s] of [work,pause].entries()) {
    keys(s,'name kind party inputs rows')
    check(s.kind==='appeal'&&s.party===t.parties[i].name,'appeal')
    tuple(s.rows,2)
    for(const x of tuple(s.inputs,2-i)) keys(x,'field value reads')
    distinct(s.inputs.map(x=>x.field))
  }
  const [task,turns]=work.inputs,[prev]=pause.inputs
  const prompt=lit(task.value)
  check(t.initial===work.name&&typeof prompt==='string'&&task.reads==='party'&&turns.reads==='executor'&&prev.reads==='executor','inputs')
  ref(turns.value,count.name)
  ref(call(prev.value,'require'),prior.name)
  keys(done,'name kind reads')
  keys(failed,'name kind reads except')
  keys(failed.except,'field values')
  check(done.kind==='end'&&failed.kind==='end'&&tuple(done.reads,1)[0]===count.name&&
    tuple(failed.reads,1)[0]===reason.name&&failed.except.field===reason.name&&tuple(failed.except.values,1)[0]==='','ends')

  const [interrupt,discard]=tuple(t.common_events,2)
  const [answer,loss]=work.rows,[back,quit]=pause.rows
  const rows=[interrupt,discard,answer,loss,back,quit]
  const destinations=[pause.name,'@same',done.name,failed.name,'@previous',failed.name]
  for(const [i,r] of rows.entries()) {
    keys(r,'n event actions to'+(i===0?' cond':i===1?' else':''))
    check(r.n===i%2+1&&r.to===destinations[i],'row')
  }
  const guard=interrupt.cond
  binary(guard,'and')
  keys(guard.left,'op operand')
  check(guard.left.op==='not'&&discard.else===true,'stop condition')
  ref(call(guard.left.operand,'end'),'state')
  binary(guard.right,'!=')
  ref(guard.right.left,'state')
  const excluded=lit(guard.right.right)
  check(excluded===pause.name,'pause guard')
  keys(answer.event,'kind')
  keys(loss.event,'kind bind')
  check(answer.event.kind==='answer'&&loss.event.kind==='failure','agent rows')
  id(loss.event.bind)
  const sources=new Map()
  for(const [r,s] of [[interrupt,stop],[discard,stop],[back,resume],[quit,halt]]) {
    keys(r.event,s===halt?'kind name':'kind name bind')
    check(r.event.kind==='signal'&&r.event.name===s.name,'signal')
    if(s===halt) continue
    const fields=s.fields.slice(0,r===discard?1:2).map(f=>f.name)
    exact(r.event.bind,fields,'signal binding')
    distinct([...Object.values(r.event.bind),'event','state',prior.name])
    sources.set(r,new Map(fields.map(f=>[r.event.bind[f],f])))
  }
  const logs=new Map()
  for(const [i,r] of rows.entries()) {
    const [log]=tuple(r.actions,[3,1,2,2,1,1][i])
    if(r===quit) continue
    keys(log,r===answer?'do code':'do code params')
    check(log.do==='journal','journal')
    const params=tuple(log.params??[],[3,1,0,1,4][i])
    distinct(params.map(p=>p.name))
    const getters=params.map(p=>{
      keys(p,'name value')
      const v=p.value
      if(r===loss) {
        ref(call(v,'text'),loss.event.bind)
        return e=>FAIL_VALUES.get(e.code)
      }
      if(v.op==='field') {
        keys(v,'op of name')
        ref(v.of,'event')
        check(v.name==='id','event id')
        return (_,seq)=>'input-'+seq
      }
      if(r===back&&v.op==='call') {
        ref(call(call(v,'text'),'require'),prior.name)
        return (_,seq,data)=>data[prior.name].$some
      }
      ref(v,v.name)
      const field=sources.get(r).get(v.name)
      check(field,'journal binding')
      return e=>e.input[field]
    })
    logs.set(r,(e,seq,data)=>({code:log.code,params:Object.fromEntries(params.map((p,j)=>[p.name,getters[j](e,seq,data)]))}))
    id(log.code)
  }
  function assignment(r,target) {
    const a=r.actions.at(r===interrupt?1:-1)
    keys(a,'do target value')
    check(a.do==='assign'&&a.target===target,'assign')
    return a.value
  }
  ref(assignment(interrupt,prior.name),'state')
  keys(interrupt.actions[2],'do')
  check(interrupt.actions[2].do==='cancel_open','cancel')
  const add=assignment(answer,count.name)
  binary(add,'+')
  ref(add.left,count.name)
  const delta=lit(add.right)
  check(Number.isSafeInteger(delta)&&delta>0,'increment')
  const reasons=[quit,loss].map(r=>id(lit(assignment(r,reason.name))))
  distinct(reasons)
  check(reason.type===['',...reasons].map(x=>JSON.stringify(x)).join(' | '),'reason type')
  keys(t.ends,'result rows')
  check(t.ends.result==='str','result')
  const refusals=new Map()
  for(const [i,r] of tuple(t.ends.rows,3).entries()) {
    keys(r,'state n when answer')
    const a=r.answer
    if(!i) {
      keys(a,'kind value')
      check(r.n===1&&r.state===done.name&&lit(r.when)===true&&a.kind==='answer','answer')
      ref(call(a.value,'text'),count.name)
    } else {
      keys(a,'kind code text')
      keys(a.code,'op type name')
      binary(r.when,'==')
      ref(r.when.left,reason.name)
      check(r.state===failed.name&&r.n===i&&lit(r.when.right)===reasons[i-1]&&a.kind==='refusal'&&
        a.code.op==='variant'&&a.code.type==='FailCode'&&FAIL_VALUES.has(a.code.name)&&typeof lit(a.text)==='string','refusal')
      refusals.set(reasons[i-1],a.code.name)
    }
  }
  return {agent,human,count:count.name,reason:reason.name,prior:prior.name,work,pause,done,failed,
    stop,resume,halt,interrupt,discard,answer,loss,back,quit,excluded,logs,reasons,refusals,delta,task,prompt,turns}
}

export function loadGate(tree) {
  const t=dataOnlyCopy(tree)
  const {agent,human,count,reason,prior,work,pause,done,failed,stop,resume,halt,interrupt,discard,
    answer,loss,back,quit,excluded,logs,reasons,refusals,delta,task,prompt,turns}=compile(t)
  const identity=canonical(t)
  function instance(options={},point) {
    const opts=dataOnlyCopy(options)
    exact(opts,Object.hasOwn(opts??{},'startAt')?['startAt']:[],'options')
    const {startAt=0}=opts
    check(Number.isSafeInteger(startAt)&&startAt>=0,'start time')
    const sent=[],cancelled=[]
    let state=t.initial,journal=[],request=null,seq=1
    const data={[count]:0,[reason]:'',[prior]:null,[agent.counter]:0,[human.counter]:0}
    function send() {
      request=agent.id+'-'+(++data[agent.counter])
      sent.push(request)
    }
    function snapshot() {
      const outcome=state===done.name?'answer:'+data[count]:
        state===failed.name?'refusal:'+refusals.get(data[reason]):'none'
      return dataOnlyCopy({state,data,journal,outcome,open:request?[request]:[],sent,cancelled,queue:[]})
    }
    function apply(e) {
      check(seq<Number.MAX_SAFE_INTEGER,'event sequence')
      if(!sent.length) {
        keys(e,'kind')
        check(e.kind==='start','start')
        seq++
        send()
        return
      }
      let row,ignored=[]
      if(e?.kind==='signal') {
        const sig=[stop,resume,halt].find(s=>s.name===e.name)
        keys(e,sig?.fields?'kind name input':'kind name')
        text(e.name,'signal')
        if(sig?.fields) {
          exact(e.input,sig.fields.map(f=>f.name),'signal fields')
          check(Object.values(e.input).every(v=>typeof v==='string'),'field value')
        }
        if(!sig) ignored=[{code:'event_unknown',params:{name:e.name}}]
        else if(sig===stop) row=state!==done.name&&state!==failed.name&&state!==excluded?interrupt:discard
        else if(state===pause.name) row=sig===resume?back:quit
        else ignored=[{code:'event_ignored',params:{event:e.name,state}}]
      } else {
        check(['answer','failure'].includes(e?.kind)&&e.name===e.kind,'response')
        const ok=e.kind==='answer'
        keys(e,ok?(Object.hasOwn(e,'input')?'kind name request input':'kind name request'):'kind name request code')
        check(ok?(!Object.hasOwn(e,'input')||typeof e.input==='string'):FAIL_VALUES.has(e.code),'response value')
        if(text(e.request,'request')===request) row=ok?answer:loss
      }
      seq++
      journal=ignored
      if(!row) return
      if(logs.has(row)) journal=[logs.get(row)(e,seq,data)]
      if(row===interrupt) {
        data[prior]={$some:state}
        cancelled.push(request)
        request=null
      } else if(row===answer||row===loss) {
        request=null
        if(row===answer) data[count]+=delta
        else data[reason]=reasons[1]
      } else if(row===quit) data[reason]=reasons[0]
      if(row.to==='@previous') {
        state=data[prior].$some
        send()
      } else if(row.to!=='@same') state=row.to
    }
    function checkpoint() {
      return {profile,tree:identity,startAt,state,seq,data:dataOnlyCopy(data),sent:sent.slice(),cancelled:cancelled.slice()}
    }
    if(point) {
      const n=list(point.sent,'sent').length
      const paused=point.state===pause.name||point.state===failed.name&&point.data?.[reason]===reasons[0]
      const terminal=point.state===done.name||point.state===failed.name
      check(Number.isSafeInteger(point.seq)&&(n?point.seq>=2*n+Number(paused)+Number(terminal):point.seq===1),'sequence')
      seq=point.seq
      // Only a stop followed by continue can issue another request.
      for(let i=0;i<n;i++) {
        send()
        if(i+1<n||paused) {
          cancelled.push(request)
          request=null
          data[prior]={$some:work.name}
        }
      }
      if(n) {
        if(terminal) {
          request=null
          state=point.state
          if(state===done.name) data[count]=delta
          else data[reason]=reasons[paused?0:1]
        } else if(paused) state=pause.name
      }
      check(canonical(checkpoint())===canonical(point),'unreachable checkpoint')
    }
    return Object.freeze({snapshot,checkpoint,
      pending:()=>request?{id:request,input:{[task.field]:prompt,[turns.field]:data[count]}}:null,
      feed:value=>{apply(dataOnlyCopy(value));return snapshot()},
      // A native scenario restart consumes a numbered step. Plain restore does not.
      restart:()=>{check(sent.length&&seq<Number.MAX_SAFE_INTEGER,'restart');seq++;journal=[];return snapshot()}})
  }
  function restore(value) {
    const point=dataOnlyCopy(value)
    keys(point,'profile tree startAt state seq data sent cancelled')
    check(point.profile===profile&&point.tree===identity,'checkpoint identity')
    return instance({startAt:point.startAt},point)
  }
  return Object.freeze({profile,create:options=>instance(options),restore})
}
