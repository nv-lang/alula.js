import {canonical,dataOnlyCopy,exact,list,requireShape as check,text} from './shape.mjs'
import {FAIL_VALUES} from './chat-engine.mjs'

const profile='alula/lenses/1'
const keys=(obj,names)=>exact(obj,names.split(' '),'Lenses '+names)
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
function call(x,fn,name) {
  keys(x,'op fn args')
  check(x.op==='call'&&x.fn===fn,'call')
  ref(tuple(x.args,1)[0],name)
}
function now(row,n) {
  keys(row.event,'kind')
  check(row.n===n&&row.event.kind==='now','now row')
}
function compile(t) {
  keys(t,'kind alula_version machine revision title input data parties initial states ends')
  check(t.kind==='machine'&&t.alula_version==='0.38'&&t.revision===1,'Lenses version')
  id(t.machine)
  text(t.title,'title')
  keys(t.input,'fields')
  const [field]=tuple(t.input.fields,1)
  keys(field,'name type')
  check(field.type==='[]str','input type')
  const [agent]=tuple(t.parties,1)
  keys(agent,'name id kind result counter')
  check(agent.id===''&&agent.kind==='agent'&&agent.result==='str','set agent')
  const [order,queue,done]=tuple(t.data,3).map((d,i)=>{
    keys(d,'name type initial')
    check(d.type===field.type,'data type')
    if(i===0) {
      keys(d.initial,'from_input')
      check(d.initial.from_input===id(field.name),'input reference')
    } else {
      keys(d.initial,'expr')
      keys(d.initial.expr,'op items')
      check(d.initial.expr.op==='list','list initializer')
      tuple(d.initial.expr.items,0)
    }
    return d.name
  })
  // Native 0.38 drains this exact datum on entering a set appeal (chain.nv).
  check(queue==='to_send','set queue')
  distinct([order,queue,done,agent.counter,'party'])
  const [prepare,ask,join,end]=tuple(t.states,4)
  distinct(t.states.map(s=>s.name))
  for(const [i,s] of t.states.entries()) {
    const reads=[[order],[queue,done],[order,done],[done]][i]
    check(s.kind===['operation','appeal','fork','end'][i]&&canonical(s.reads)===canonical(reads),'state reads')
  }
  keys(prepare,'name kind reads rows')
  check(t.initial===prepare.name,'initial')
  const [start]=tuple(prepare.rows,1)
  keys(start,'n event actions to')
  now(start,1)
  const [copy]=tuple(start.actions,1)
  keys(copy,'do target value')
  check(copy.do==='assign'&&copy.target===queue&&start.to===ask.name,'assign')
  ref(copy.value,order)
  keys(ask,'name kind reads party set inputs rows')
  check(ask.party===id(agent.name),'party')
  ref(ask.set,queue)
  const inputs=tuple(ask.inputs,2).map((input,i)=>{
    keys(input,'field value reads')
    check(input.reads==='party','party input')
    ref(input.value,i?done:'party')
    return input.field
  })
  distinct(inputs)
  const routes=new Map()
  for(const [i,row] of tuple(ask.rows,2).entries()) {
    keys(row,'n event actions to')
    keys(row.event,'kind bind')
    const {kind,bind}=row.event
    check(row.n===i+1&&row.to===join.name&&kind===(i?'failure':'answer'),'set row')
    distinct([bind,'party',order,queue,done,agent.counter])
    const [log,push]=tuple(row.actions,2)
    keys(log,'do code params')
    keys(push,'do target value')
    check(log.do==='journal'&&push.do==='push'&&push.target===done,'set actions')
    ref(push.value,'party')
    const [who,what]=tuple(log.params,2)
    for(const p of log.params) keys(p,'name value')
    distinct([who.name,what.name])
    ref(who.value,'party')
    if(i) call(what.value,'text',bind)
    else ref(what.value,bind)
    routes.set(kind,{code:id(log.code),who:who.name,what:what.name,target:push.target})
  }
  keys(join,'name kind reads rows')
  const [yes,no]=tuple(join.rows,2)
  keys(yes,'n event cond to')
  keys(no,'n event else to')
  now(yes,1)
  now(no,2)
  keys(yes.cond,'op left right')
  check(yes.cond.op==='>='&&no.else===true&&yes.to===end.name&&no.to===ask.name,'join')
  call(yes.cond.left,'length',done)
  call(yes.cond.right,'length',order)
  keys(end,'name kind reads')
  keys(t.ends,'result rows')
  const [out]=tuple(t.ends.rows,1)
  keys(out,'state n when answer')
  keys(out.when,'op value')
  keys(out.answer,'kind value')
  check(t.ends.result===field.type&&out.n===1&&out.state===end.name&&out.when.op==='lit'&&
    out.when.value===true&&out.answer.kind==='answer','list answer')
  ref(out.answer.value,done)
  return {order,queue,done,field:field.name,counter:agent.counter,inputs,routes,start:start.to,yes,no,out}
}

export function loadLenses(tree) {
  const t=dataOnlyCopy(tree)
  const {order,queue,done,field,counter,inputs,routes,start,yes,no,out}=compile(t)
  const identity=canonical(t)
  function instance(options={},point) {
    const opts=dataOnlyCopy(options)
    exact(opts,Object.hasOwn(opts??{},'startAt')?['startAt']:[],'options')
    const {startAt=0}=opts
    check(Number.isSafeInteger(startAt)&&startAt>=0,'start time')
    const data={[order]:[],[queue]:[],[done]:[],[counter]:0}
    const requests=new Map(),history=[],sent=[]
    let state=t.initial,journal=[]
    function snapshot() {
      const outcome=state===out.state?'answer:'+JSON.stringify(data[out.answer.value.name]):'none'
      return dataOnlyCopy({state,data,journal,outcome,open:[...requests.keys()],sent,cancelled:[],queue:[]})
    }
    function apply(e) {
      if(!history.length) {
        keys(e,'kind input')
        check(e.kind==='start','start')
        exact(e.input,[field],'start input')
        const parties=list(e.input[field],'parties')
        for(const party of parties) text(party,'party')
        data[order]=parties
        data[queue]=parties.slice()
        const counts=new Map()
        for(const party of data[queue]) {
          const n=(counts.get(party)??0)+1
          counts.set(party,n)
          const request=party+'-'+n
          sent.push(request)
          requests.set(request,party)
        }
        data[queue]=[]
        state=start
      } else {
        const route=routes.get(e?.kind)
        check(route&&e.name===e.kind,'response')
        const answer=e.kind==='answer'
        keys(e,answer?'kind name request input':'kind name request code')
        check(answer?typeof e.input==='string':FAIL_VALUES.has(e.code),'response value')
        const party=requests.get(text(e.request,'request'))
        journal=[]
        if(party===undefined) return
        requests.delete(e.request)
        journal.push({code:route.code,params:{[route.who]:party,[route.what]:answer?e.input:FAIL_VALUES.get(e.code)}})
        data[route.target].push(party)
        state=data[done].length>=data[order].length?yes.to:no.to
      }
      history.push(e)
    }
    function checkpoint() {
      return {profile,tree:identity,startAt,history:dataOnlyCopy(history),state,open:[...requests.keys()],done:data[done].slice()}
    }
    if(point) {
      for(const event of list(point.history,'history')) {
        const size=history.length
        apply(event)
        check(history.length===size+1,'stale checkpoint event')
      }
      check(canonical(checkpoint())===canonical(point),'checkpoint mismatch')
      journal=[]
    }
    return Object.freeze({snapshot,checkpoint,
      pending:()=>Array.from(requests,([id,party])=>({id,input:{[inputs[0]]:party,[inputs[1]]:[]}})),
      feed:value=>{apply(dataOnlyCopy(value));return snapshot()}})
  }
  function restore(value) {
    const point=dataOnlyCopy(value)
    keys(point,'profile tree startAt history state open done')
    check(point.profile===profile&&point.tree===identity,'checkpoint identity')
    return instance({startAt:point.startAt},point)
  }
  return Object.freeze({profile,create:options=>instance(options),restore})
}
