import {canonical,dataOnlyCopy,exact,list,requireShape as check,text} from './shape.mjs'
import {FAIL_VALUES} from './chat-engine.mjs'
import {evaluate} from './pause-eval.mjs'
import {validate} from './nested-contract.mjs'

const profile='alula/nested/1'
const string=x=>typeof x==='string'
const natural=x=>Number.isSafeInteger(x)&&x>=0
const keys=(obj,names)=>exact(obj,names.split(' '),'nested '+names)

function machine(tree,request,input) {
  const data={}
  for(const d of tree.data) {
    const init=d.initial
    data[d.name]=init.from_input?input[init.from_input]:init.expr.op==='list'?[]:evaluate(init.expr,{input})
  }
  for(const p of tree.parties) if(p.id) data[p.counter]=0
  data.call_request_id=request
  return {state:tree.initial,data,seq:1,journal:[],sent:[],cancelled:[],inbox:[],result:null,
    outgoing:[],deadline:null}
}
// Complete missing tags at typed positions while preserving a present none.
function present(value,type) {
  if(value===null||!type.startsWith('?')) return value
  const inner=Object.hasOwn(value,'$some')?value.$some:value
  return {$some:present(inner,type.slice(1))}
}
function observe(m) {
  const result=m.result
  const queue=m.outgoing.map(id=>'send '+id)
  return {state:m.state,data:m.data,open:m.data.open_requests.slice(),sent:m.sent,cancelled:m.cancelled,
    journal:m.journal,queue:queue.concat(m.inbox.map(e=>'in '+e.kind)),
    outcome:!result?'none':result.kind==='failure'?'refusal:'+result.code:
      'answer:'+(string(result.input)?result.input:canonical(result.input))}
}
// JSON.parse alone loses duplicate names and rounds fractional tokens.
// Scan the two object levels of a flat record before converting numbers.
// JSON.parse below still checks the complete JSON grammar.
function checkRecordTokens(input) {
  const scopes=[]
  const quoted=/"(?:[^"\\]|\\.)*"/y
  const number=/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y
  for(let i=0;i<input.length;) {
    const c=input[i]
    if(c==='"') {
      quoted.lastIndex=i
      const token=quoted.exec(input)
      check(token,'record string')
      i=quoted.lastIndex
      while(i<input.length&&/\s/.test(input[i])) i++
      if(input[i]===':') {
        const scope=scopes.at(-1)
        const key=JSON.parse(token[0])
        check(scope&&!scope.has(key),'duplicate record key')
        scope.add(key)
      }
    } else if(c==='-'||(c>='0'&&c<='9')) {
      number.lastIndex=i
      const token=number.exec(input)
      check(token&&/^-?\d+$/.test(token[0]),'record integer')
      i=number.lastIndex
    } else {
      if(c==='{') {
        check(scopes.length<2,'record depth')
        scopes.push(new Set())
      } else if(c==='}') scopes.pop()
      else check(c!=='[','record array')
      i++
    }
  }
}

function delivered(input,child) {
  check(string(input),'result input')
  const type=child.ends.result
  if(type==='str') return input
  let value
  try {
    if(child.types.records) checkRecordTokens(input)
    value=JSON.parse(input)
  } catch { check(false,'result JSON') }
  if(type==='int'||type==='bool') {
    check(type==='int'?Number.isSafeInteger(value)&&String(value)===input:typeof value==='boolean','scalar type')
    return value
  }
  const fields=child.types.records[0].fields
  keys(value,'$record fields')
  check(value.$record===type,'record name')
  exact(value.fields,fields.map(f=>f.name),'record fields')
  for(const f of fields) {
    const v=value.fields[f.name]
    check(f.type==='str'?string(v):f.type==='bool'?typeof v==='boolean':natural(v),'field type')
  }
  return value
}
function runtime(pair,startAt,limit,roots={parent:null}) {
  const {parent,child}=pair
  const appeal=parent.states.find(s=>s.kind==='appeal')
  const group=!!appeal.set
  const partyOf=request=>request.slice(0,request.lastIndexOf('-'))
  const silence=child.params?.[0].default.value??child.states[0].silence.value
  let now=startAt
  function enter(m,t) {
    const p=t.parties[0]
    if(t===parent&&group) {
      const dict=m.data[p.counter.split('[')[0]]
      while(m.data.to_send.length&&m.data.open_requests.length<limit) {
        const name=m.data.to_send.shift()
        const id=name+'-'+(++dict[name].fields.attempt)
        m.data.open_requests.push(id)
        m.outgoing.push(id)
      }
      return
    }
    if(m.data.open_requests.length) return
    const id=p.id+'-'+(++m.data[p.counter])
    m.data.open_requests=[id]
    if(t===parent) m.outgoing.push(id)
    else {
      m.deadline=now+silence
      check(natural(m.deadline),'deadline')
      m.sent.push(id)
    }
  }
  function dispatch() {
    const p=roots.parent
    for(const address of p.outgoing.splice(0)) {
      p.sent.push(address)
      if(roots[address]) {
        p.journal.push({code:'request_repeated',params:{attempt:'1'}})
        if(roots[address].result) p.inbox.push(roots[address].result)
        continue
      }
      const ctx={...p.data,party:partyOf(address)}
      const input=Object.fromEntries(appeal.inputs.map(i=>[i.field,evaluate(i.value,ctx)]))
      input.profile=evaluate(parent.parties[0].profile,ctx)
      const m=roots[address]=machine(child,address,input)
      m.seq++
      enter(m,child)
    }
  }
  function cancel(m) {
    if(group&&m===roots.parent) m.data.to_send.unshift(...m.data.open_requests.map(partyOf))
    m.cancelled.push(...m.data.open_requests)
    m.data.open_requests=[]
    m.deadline=null
    m.outgoing=[]
  }
  function pass(m,signal) {
    dispatch()
    const targets=m.data.open_requests.map(request=>({signal,request}))
    for(const params of targets) m.journal.push({code:'signal_ordered',params})
    for(const params of targets) {
      const kid=roots[params.request]
      kid.journal=[]
      if(!kid.result) route(kid,child,{kind:'signal',name:signal==='cancel'?'cancel_request':'parent_'+signal,input:params.request})
      m.journal.push({code:'signal_passed',params:{...params}})
    }
  }
  function settle(m,t) {
    let state=t.states.find(s=>s.name===m.state)
    while(state.kind==='operation'||state.kind==='fork') {
      const row=state.rows.find(r=>!r.cond||evaluate(r.cond,m.data))
      for(const a of row.actions??[]) m.data[a.target]=evaluate(a.value,m.data).slice()
      m.state=row.to
      state=t.states.find(s=>s.name===m.state)
    }
    if(state.kind==='appeal') {
      if(state.party===t.parties[0].name) enter(m,t)
      return
    }
    cancel(m)
    const end=t.ends.rows.find(r=>r.state===m.state&&evaluate(r.when,m.data))
    check(end,'end condition')
    const a=end.answer
    const result=a.kind==='answer'?evaluate(a.value,m.data):null
    if(t===parent&&a.kind==='answer'&&a.value.op==='record') {
      const schema=t.types.records.find(r=>r.name===a.value.type)
      for(const field of schema.fields) {
        const value=result.fields[field.name]
        if(field.type.startsWith('?')) result.fields[field.name]=present(value,field.type)
        if(field.type.startsWith('[]?')) result.fields[field.name]=value.map(item=>present(item,field.type.slice(2)))
      }
    }
    m.result=a.kind==='answer'?{kind:'answer',input:result,request:m.data.call_request_id}:
      {kind:'failure',code:a.code.name,request:m.data.call_request_id}
    if(t===child) roots.parent.inbox.push(m.result)
  }
  function route(m,t,e) {
    const state=t.states.find(s=>s.name===m.state)
    const ends=new Set(t.states.filter(s=>s.kind==='end').map(s=>s.name))
    const ctx={...m.data,state:m.state,ends,event:{id:'input-'+(++m.seq)}}
    let row
    if(e.kind==='signal') {
      if(string(e.input)) ctx.id=e.input
      else Object.assign(ctx,e.input)
      row=[...t.common_events,...(state.rows??[])].find(r=>r.event.kind==='signal'&&
        r.event.name===e.name&&(!r.cond||evaluate(r.cond,ctx)))
      if(!row) {
        m.journal.push({code:'event_ignored',params:{event:e.name,state:m.state}})
        return
      }
    } else {
      const index=m.data.open_requests.indexOf(e.request)
      if(index<0) return
      ctx.party=partyOf(e.request)
      row=state.rows?.find(r=>r.event.kind===e.kind&&(!r.event.reasons||r.event.reasons.includes(e.code)))
      check(row,'response state')
      if(e.timeout) m.cancelled.push(e.request)
      m.data.open_requests.splice(index,1)
      m.deadline=null
      ctx[row.event.bind]=e.kind==='answer'?e.input:{$variant:'FailCode',name:e.code}
    }
    for(const a of row.actions) {
      switch(a.do) {
        case 'journal':
          m.journal.push({code:a.code,params:Object.fromEntries(a.params.map(p=>[p.name,evaluate(p.value,ctx)]))})
          break
        case 'assign': {
          const value=evaluate(a.value,ctx)
          const optional=t.data.find(d=>d.name===a.target).type.startsWith('?')
          m.data[a.target]=optional?{$some:value}:value
          break
        }
        case 'push':m.data[a.target].push(evaluate(a.value,ctx));break
        case 'pass':pass(m,a.signal);break
        case 'cancel_open':if(!a.except) cancel(m);break
        default:check(false,'unsupported action')
      }
    }
    if(row.to==='@same') return
    m.state=row.to==='@previous'?m.data.previous.$some:row.to
    settle(m,t)
  }
  function step(command) {
    const {do:op,on='parent',event:e,ms}=command
    const hasEvent=['accept','feed','deliver'].includes(op)
    exact(command,['do',...(Object.hasOwn(command,'on')?['on']:[]),...(hasEvent?['event']:op==='advance'?['ms']:[])],'command')
    const root=on==='parent'
    check(string(on)&&Object.hasOwn(roots,on),'instance')
    if(!roots.parent) {
      check(root&&(op==='accept'||op==='feed')&&e?.kind==='start','start')
      keys(e,'kind request input')
      const field=parent.input.fields[0].name
      exact(e.input,[field],'start input')
      if(group) {
        const names=list(e.input[field],'members')
        check(new Set(names).size===names.length&&names.every(s=>string(s)&&/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(s)),'unique members')
      } else check(string(e.input[field]),'input')
      const p=roots.parent=machine(parent,text(e.request,'request'),e.input)
      p.seq++
      settle(p,parent)
      if(op==='feed') dispatch()
      return
    }
    const m=roots[on],t=root?parent:child
    check(m,'not dispatched')
    for(const instance of Object.values(roots)) instance.journal=[]
    switch(op) {
      case 'restart':
        if(root) m.outgoing=m.data.open_requests.slice()
        break
      case 'dispatch':check(root,'parent dispatch');dispatch();break
      case 'deliver':
        check(root&&e?.kind==='answer','deliver answer')
        keys(e,'kind request input')
        check(m.inbox.length<16,'inbox full')
        m.inbox.push({kind:'answer',request:text(e.request,'request'),input:delivered(e.input,child)})
        break
      case 'advance':
        check(!root&&natural(ms)&&natural(now+ms),'clock')
        now+=ms
        break
      case 'pump':
        if(root) {
          const batch=m.inbox.splice(0,16)
          dispatch()
          for(const event of batch) route(m,t,event)
          dispatch()
        } else if(m.deadline!==null&&now>=m.deadline)
          route(m,t,{kind:'failure',request:m.data.open_requests[0],code:'Timeout',timeout:true})
        break
      case 'feed':
        if(root) {
          check(e?.kind==='signal','signal')
          const sig=[...t.signals,...t.parties[1].signals].find(s=>s.name===e.name)
          check(sig,'signal name')
          keys(e,sig.fields?'kind name input':'kind name')
          if(sig.fields?.length===1) check(string(e.input),'signal id')
          else if(sig.fields) {
            exact(e.input,sig.fields.map(f=>f.name),'signal fields')
            check(Object.values(e.input).every(string),'signal text')
          }
        } else {
          check(['answer','failure'].includes(e?.kind),'agent event')
          const ok=e.kind==='answer'
          keys(e,ok?'kind request input':'kind request code')
          check(ok?string(e.input):FAIL_VALUES.has(e.code),'agent response')
          text(e.request,'request')
        }
        route(m,t,e)
        if(root) dispatch()
        break
      default:check(false,'nested operation')
    }
  }
  return {step,roots,clock:()=>now}
}

export async function loadNested(source) {
  const pair=dataOnlyCopy(source)
  try {validate(pair)} catch(error) {
    if(error instanceof TypeError) check(false,'unsupported nested pair')
    throw error
  }
  const identity=canonical(pair)
  function instance(options={},point) {
    const opts=dataOnlyCopy(options)
    const param=pair.parent.params?.[0]
    const supplied=!!param&&Object.hasOwn(opts??{},'params')
    exact(opts,[...(Object.hasOwn(opts??{},'startAt')?['startAt']:[]),...(supplied?['params']:[])],'options')
    const key='проект.'+param?.project_key
    if(supplied) exact(opts.params,[key],'project limit')
    const limit=supplied?opts.params[key]:param?.default.value??pair.parent.constants?.[0].value.value??1
    check(natural(limit)&&limit>0,'limit')
    const {startAt=0}=opts
    check(natural(startAt),'start time')
    let run=runtime(pair,startAt,limit)
    const history=[]
    function snapshot() {
      return dataOnlyCopy(Object.fromEntries(Object.entries(run.roots).filter(([,m])=>m)
        .map(([name,m])=>[name,observe(m)])))
    }
    function checkpoint() {
      return {profile,tree:identity,startAt,...(supplied?{params:{...opts.params}}:{}),history:dataOnlyCopy(history),clock:run.clock(),view:snapshot()}
    }
    if(point) {
      check(list(point.history,'history').length<=4096,'history limit')
      for(const command of point.history) {
        run.step(command)
        history.push(command)
      }
      check(canonical(checkpoint())===canonical(point),'nested checkpoint mismatch')
    }
    function step(value) {
      check(history.length<4096,'history limit')
      const command=dataOnlyCopy(value)
      const next=runtime(pair,run.clock(),limit,dataOnlyCopy(run.roots))
      next.step(command)
      run=next
      history.push(command)
      return snapshot()
    }
    return Object.freeze({step,snapshot,checkpoint})
  }
  function restore(value) {
    const p=dataOnlyCopy(value)
    const params=Object.hasOwn(p??{},'params')
    keys(p,'profile tree startAt history clock view'+(params?' params':''))
    check(p.profile===profile&&p.tree===identity,'checkpoint identity')
    return instance({startAt:p.startAt,...(params?{params:p.params}:{})},p)
  }
  return Object.freeze({profile,create:opts=>instance(opts),restore})
}
