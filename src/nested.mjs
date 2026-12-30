import {canonical,dataOnlyCopy,exact,list,requireShape as check,text} from './shape.mjs'
import {FAIL_VALUES} from './chat-engine.mjs'
import {evaluate} from './pause-eval.mjs'

const profile='alula/nested/1'
const string=x=>typeof x==='string'
const natural=x=>Number.isSafeInteger(x)&&x>=0
const keys=(obj,names)=>exact(obj,names.split(' '),'nested '+names)

// Pin the unsupported surface (including library expansion and error handlers)
// to the three audited 0.38 pairs. Only these typed expression slots may vary.
// The interpreter below executes the original trees, never the projection.
async function validate(pair) {
  keys(pair,'parent child')
  const {parent,child}=JSON.parse(JSON.stringify(pair))
  function slot(node,valid) {
    keys(node,'op value')
    check(node.op==='lit'&&valid(node.value),'literal')
    node.value=null
  }
  const group=parent.machine==='fan'||parent.machine==='Batch'
  const inputs=parent.states.find(s=>s.kind==='appeal').inputs
  slot(inputs[1].value,natural)
  if(group) {
    slot(parent.parties[0].profile.left,string)
    slot(parent.params?.[0].default??parent.constants[0].value,v=>natural(v)&&v>0)
  } else slot(parent.parties[0].profile,string)
  slot(child.params[0].default,v=>natural(v)&&v>0)
  function source(obj,key,sourceName,valid) {
    const node=obj[key]
    if(node.op==='lit') slot(node,valid)
    else {
      keys(node,'op name')
      check(node.op==='name'&&node.name===sourceName,'source')
    }
    obj[key]=null
  }
  source(inputs[0],'value',group?'party':'task',string)
  source(child.ends.rows[0].answer.value.fields,'score','count',natural)
  for(const tree of [parent,child]) {
    text(tree.title,'title')
    tree.title=null
    for(const row of tree.ends.rows) if(row.answer.kind==='refusal') {
      check(FAIL_VALUES.has(row.answer.code.name),'refusal code')
      row.answer.code.name=null
    }
  }
  check(globalThis.crypto?.subtle,'Web Crypto required')
  const bytes=new TextEncoder().encode(canonical({parent,child}))
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    b=>b.toString(16).padStart(2,'0')).join('')
  const shapes=new Map([
    ['fan','f98a6534f07b2955dff0f4589a2eafeca2ad99294bc93b940446411509f37b47'],
    ['Batch','91aea7b79ca3571a2bc6fd8e53667bb82f03390e36e3ddd9fb3ad1a696bddd80'],
    ['caller','c9c9c9bc33f93d9f6fdafda6f6e3f0cd225c18eb27f58abdcc0845a265462feb']
  ])
  check(shapes.get(parent.machine)===hash,'nested shape '+hash)
}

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
function observe(m) {
  const result=m.result
  const queue=m.outgoing.map(id=>'send '+id)
  return {state:m.state,data:m.data,open:m.data.open_requests.slice(),sent:m.sent,cancelled:m.cancelled,
    journal:m.journal,queue:queue.concat(m.inbox.map(e=>'in '+e.kind)),
    outcome:!result?'none':result.kind==='failure'?'refusal:'+result.code:
      'answer:'+(string(result.input)?result.input:JSON.stringify(result.input))}
}
function record(input) {
  check(string(input),'record input')
  let value
  try { value=JSON.parse(input) } catch { check(false,'record JSON') }
  keys(value,'$record fields')
  keys(value.fields,'answer score')
  check(value.$record==='CallOutput'&&string(value.fields.answer)&&natural(value.fields.score),'record type')
  return value
}
function runtime(pair,startAt,limit,roots={parent:null}) {
  const {parent,child}=pair
  const appeal=parent.states.find(s=>s.kind==='appeal')
  const group=!!appeal.set
  const partyOf=request=>request.slice(0,request.lastIndexOf('-'))
  const silence=child.params[0].default.value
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
    if(result?.$record) {
      result.fields=Object.fromEntries(t.types.records[0].fields.map(f=>[f.name,result.fields[f.name]]))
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
      } else check(string(e.input.task),'task')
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
        m.inbox.push({kind:'answer',request:text(e.request,'request'),input:record(e.input)})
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
  try {await validate(pair)} catch(error) {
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
