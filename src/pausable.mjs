import {canonical,dataOnlyCopy,exact,list,requireShape as check,text} from './shape.mjs'
import {FAIL_VALUES} from './chat-engine.mjs'

const profile='alula/pausable/1'
const keys=(obj,names)=>exact(obj,names.split(' '),'Pausable '+names)
const same=(a,b)=>check(canonical(a)===canonical(b),'Pause shape')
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
const ref=name=>({op:'name',name})
const literal=value=>({op:'lit',value})
const call=(fn,x)=>({op:'call',fn,args:[x]})
const pair=(op,left,right)=>({op,left,right})
const not=operand=>({op:'not',operand})
const variant=name=>({op:'variant',type:'PauseReason',name})
const eventId={op:'field',of:ref('event'),name:'id'}
const required=name=>call('require',ref(name))
const empty={op:'list',items:[]}

// Only the already expanded English Pause library with no nested calls.
// Validate its metadata as well as its executable rows.
function library(t) {
  same(t.includes,[{name:'pause',hash:'4aff70efe097',file:'libs/pause.en.alula.md',heading:'Pause',
    args:[['halt_signal',literal('halt')],['nested',empty],['request_cancel',literal('mechanics')],
      ['reentry',literal('nothing')]].map(([name,value])=>({name,value})),
    brings:{types:['PauseReason'],data:['previous','reason'],common_events:6,states:['Pause'],
      signals:['human_stop','parent_stop','cancel_request','parent_continue','parent_halt']}}])
  same(t.types,{variants:[{name:'PauseReason',cases:[{name:'Halted'},{name:'Cancelled'}],
    values:[['Halted','pause_halt'],['Cancelled','cancel_request']]}]})
  const fields=(...names)=>names.map(name=>({name,type:'str'}))
  const human=fields('human_word','author','source')
  same(t.signals,[{name:'human_stop',fields:human},...t.includes[0].brings.signals.slice(1).map(name=>({name,fields:fields('id')}))])
  same(t.parties[1],{name:'enhanced',id:'enhanced',kind:'enhanced',counter:'enhanced_attempt',
    signals:[{name:'continue',fields:human},{name:'halt'}]})
  same(t.data.slice(0,4),[
    {name:'call_request_id',type:'str',initial:{expr:literal('')},engine:true},
    {name:'open_requests',type:'[]str',initial:{expr:empty},engine:true},
    {name:'previous',type:'?State',initial:{expr:literal(null)}},
    {name:'reason',type:'?PauseReason',initial:{expr:literal(null)}}])
}

function compile(t) {
  keys(t,'kind alula_version machine revision title types data parties request_limit signals includes initial error_end common_events states ends')
  check(t.kind==='machine'&&t.alula_version==='0.38'&&t.revision===1&&lit(t.request_limit)===1,'Pausable version')
  id(t.machine)
  text(t.title,'title')
  const [agent,human]=tuple(t.parties,2)
  keys(agent,'name id kind result counter')
  check(agent.kind==='agent'&&agent.result==='str'&&id(agent.name)===agent.id&&agent.name!==human.name,'worker')
  const [,,,,reply,stop]=tuple(t.data,6)
  library(t)
  const names=[...t.data.map(d=>id(d.name)),id(agent.counter),human.counter,'state','event','ends']
  check(new Set(names).size===names.length,'data names')
  same(reply,{name:reply.name,type:'?str',initial:{expr:literal(null)}})
  same(stop,{name:stop.name,type:'"" | "failed"',initial:{expr:literal('')}})
  const [work,done,halt,error,pause]=tuple(t.states,5)
  check(new Set(t.states.map(s=>id(s.name))).size===5&&work.name===t.initial&&pause.name==='Pause'&&
    error.name===t.error_end,'states')
  keys(work,'name kind reads party silence inputs rows')
  same(work.reads,[])
  const silence=lit(work.silence)
  check(work.kind==='appeal'&&work.party===agent.name&&Number.isSafeInteger(silence)&&silence>0,'appeal')
  const [input]=tuple(work.inputs,1)
  keys(input,'field value reads')
  const prompt=lit(input.value)
  check(input.reads==='party'&&typeof prompt==='string','input')
  id(input.field)
  same(done,{name:done.name,kind:'end',reads:[reply.name]})
  same(halt,{name:halt.name,kind:'end',reads:['reason',stop.name],except:{field:stop.name,values:['']}})
  same(error,{name:error.name,kind:'end',reads_all:true,entry:[
    {do:'journal_value',value:ref('transition_note')},{do:'journal_all'}]})
  keys(pause,'name kind reads party inputs rows')
  check(pause.kind==='appeal'&&pause.party===human.name,'pause')
  same(pause.reads,['call_request_id','previous'])
  same(pause.inputs,[{field:'previous',value:required('previous'),reads:'party'},
    {field:'call_request_id',value:ref('call_request_id'),reads:'party'}])

  const end=call('end',ref('state')),active=pair('and',not(end),pair('!=',ref('state'),literal(pause.name)))
  const match=pair('==',ref('id'),ref('call_request_id'))
  const prev=call('text',required('previous'))
  const request={request:ref('id'),event:eventId}
  const humanLog={author:ref('author'),source:ref('source'),event:eventId}
  const save={do:'assign',target:'previous',value:ref('state')}
  const cancel={do:'cancel_open'}
  const reason=name=>({do:'assign',target:'reason',value:variant(name)})
  function log(a,params) {
    keys(a,'do code params')
    check(a.do==='journal','journal')
    id(a.code)
    same(a.params,Object.entries(params).map(([name,value])=>({name,value})))
  }
  function signal(row,n,name,bind,cond,to,params,actions) {
    keys(row,'n event actions to'+(cond?' cond':''))
    check(row.n===n&&row.to===to,'signal destination')
    same(row.event,{kind:'signal',name,...(bind.length?{bind:Object.fromEntries(bind.map(k=>[k,k]))}:{})})
    if(cond) same(row.cond,cond)
    const xs=tuple(row.actions,actions.length+Number(!!params))
    if(params) log(xs[0],params)
    same(xs.slice(params?1:0),actions)
  }
  const [interrupt,parent,foreign,closed,abort,fallback]=tuple(t.common_events,6)
  signal(interrupt,1,'human_stop',['human_word','author','source'],active,pause.name,humanLog,[save,cancel])
  signal(parent,2,'parent_stop',['id'],pair('and',active,match),pause.name,request,[save,cancel])
  signal(foreign,3,'cancel_request',['id'],pair('!=',match.left,match.right),'@same',request,[])
  signal(closed,4,'cancel_request',['id'],pair('and',match,end),'@same',request,[])
  signal(abort,5,'cancel_request',['id'],pair('and',match,not(end)),halt.name,request,[reason('Cancelled'),cancel])
  same(fallback,{n:6,event:abort.event,else:true,actions:[{do:'machine_error',code:'cancel_parse_no_match'}]})
  const [resume,quit,again,finish]=tuple(pause.rows,4)
  signal(resume,1,'continue',['author','source'],null,'@previous',{previous:prev,...humanLog},[])
  signal(quit,2,'halt',[],null,halt.name,null,[reason('Halted')])
  signal(again,3,'parent_continue',['id'],match,'@previous',{previous:prev,...request},[])
  signal(finish,4,'parent_halt',['id'],match,halt.name,null,[reason('Halted')])
  for(const [i,row] of tuple(work.rows,2).entries()) {
    keys(row,'n event actions to')
    keys(row.event,'kind bind')
    check(row.n===i+1&&row.event.kind===(i?'failure':'answer')&&row.to===(i?halt:done).name,'worker row')
    const binding=ref(id(row.event.bind))
    const [assign,journal]=tuple(row.actions,2)
    same(assign,{do:'assign',target:i?stop.name:reply.name,value:i?literal('failed'):binding})
    log(journal,i?{reason:call('text',binding)}:{text:binding})
  }
  keys(t.ends,'result rows')
  check(t.ends.result==='str','result')
  for(const [i,row] of tuple(t.ends.rows,5).entries()) {
    keys(row,'state n when answer')
    check(row.state===[done,error,halt,halt,halt][i].name&&row.n===[1,1,1,2,3][i],'end row')
    same(row.when,i<2?literal(true):i===2?pair('==',ref(stop.name),literal('failed')):
      pair('and',call('has',ref('reason')),pair('==',required('reason'),variant(i===3?'Halted':'Cancelled'))))
    if(!i) same(row.answer,{kind:'answer',value:required(reply.name)})
    else {
      const a=row.answer
      keys(a,'kind code text')
      keys(a.code,'op type name')
      check(a.kind==='refusal'&&a.code.op==='variant'&&a.code.type==='FailCode'&&FAIL_VALUES.has(a.code.name),'refusal')
      if(i===2) same(a.text,ref(stop.name))
      else check(typeof lit(a.text)==='string','refusal text')
    }
  }
  return {agent,work,pause,input,prompt,silence,ends:new Set([done.name,halt.name,error.name]),
    signals:new Map([...t.signals,...human.signals].map(s=>[s.name,s.fields??[]]))}
}

// Evaluate only the expression forms admitted by compile().
function evaluate(x,ctx) {
  const run=y=>evaluate(y,ctx)
  switch(x.op) {
    case 'lit':return x.value
    case 'name':return ctx[x.name]
    case 'variant':return {$variant:x.type,name:x.name}
    case 'field':return run(x.of)[x.name]
    case 'not':return !run(x.operand)
    case 'and':return run(x.left)&&run(x.right)
    case '==':return canonical(run(x.left))===canonical(run(x.right))
    case '!=':return canonical(run(x.left))!==canonical(run(x.right))
    case 'call': {
      const arg=run(x.args[0])
      switch(x.fn) {
        case 'end':return ctx.ends.has(arg)
        case 'has':return arg!==null
        case 'require':return arg.$some
        case 'text':return typeof arg==='string'?arg:FAIL_VALUES.get(arg.name)
      }
    }
  }
  check(false,'expression')
}

export function loadPausable(tree) {
  const t=dataOnlyCopy(tree)
  const {agent,work,pause,input,prompt,silence,ends,signals}=compile(t)
  const identity=canonical(t)
  function instance(options={},point) {
    const opts=dataOnlyCopy(options)
    exact(opts,Object.hasOwn(opts??{},'startAt')?['startAt']:[],'options')
    const {startAt=0}=opts
    check(Number.isSafeInteger(startAt)&&startAt>=0&&Number.isSafeInteger(startAt+silence),'start time')
    const data=Object.fromEntries(t.data.map(d=>[d.name,d.initial.expr.op==='list'?[]:d.initial.expr.value]))
    data[agent.counter]=data.enhanced_attempt=0
    const history=[],sent=[],cancelled=[]
    let state=t.initial,journal=[]
    const context=()=>({...data,state,ends})
    function snapshot() {
      const row=t.ends.rows.find(r=>r.state===state&&evaluate(r.when,context()))
      const outcome=!row?'none':row.answer.kind==='answer'?'answer:'+evaluate(row.answer.value,context()):
        'refusal:'+row.answer.code.name
      return dataOnlyCopy({state,data,journal,outcome,open:data.open_requests.slice(),sent,cancelled,queue:[]})
    }
    function send() {
      const request=agent.id+'-'+(++data[agent.counter])
      data.open_requests=[request]
      sent.push(request)
    }
    function apply(e) {
      check(history.length<4096,'history limit')
      if(!history.length) {
        keys(e,'kind')
        check(e.kind==='start','start')
        send()
        history.push(e)
        return
      }
      if(e===null) {
        history.push(null)
        journal=[]
        return
      }
      let row,ignored=[]
      const ctx=context()
      ctx.event={id:'input-'+(history.length+2)}
      if(e?.kind==='signal') {
        text(e.name,'signal')
        const fields=signals.get(e.name)
        keys(e,fields?.length?'kind name input':'kind name')
        if(fields?.length===1) {
          check(typeof e.input==='string','request id')
          ctx.id=e.input
        } else if(fields?.length) {
          exact(e.input,fields.map(f=>f.name),'signal fields')
          check(Object.values(e.input).every(v=>typeof v==='string'),'field value')
          Object.assign(ctx,e.input)
        }
        const rows=state===pause.name?[...t.common_events,...pause.rows]:t.common_events
        row=rows.find(r=>r.event.name===e.name&&(!r.cond||evaluate(r.cond,ctx)))
        if(!row) ignored=fields?[{code:'event_ignored',params:{event:e.name,state}}]:
          [{code:'event_unknown',params:{name:e.name}}]
      } else {
        check(['answer','failure'].includes(e?.kind)&&e.name===e.kind,'response')
        const ok=e.kind==='answer'
        keys(e,ok?'kind name request input':'kind name request code')
        check(ok?typeof e.input==='string':FAIL_VALUES.has(e.code),'response value')
        if(text(e.request,'request')===data.open_requests[0]) {
          row=work.rows.find(r=>r.event.kind===e.kind)
          ctx[row.event.bind]=ok?e.input:{$variant:'FailCode',name:e.code}
          data.open_requests=[]
        }
      }
      history.push(e)
      journal=ignored
      if(!row) return
      for(const a of row.actions) {
        switch(a.do) {
          case 'journal':
            journal.push({code:a.code,params:Object.fromEntries(a.params.map(p=>[p.name,evaluate(p.value,ctx)]))})
            break
          case 'assign': {
            const value=evaluate(a.value,ctx)
            data[a.target]=a.value.op==='lit'?value:{$some:value}
            break
          }
          case 'cancel_open':
            cancelled.push(...data.open_requests)
            data.open_requests=[]
            break
          default:check(false,'unreachable cancellation fallback')
        }
      }
      if(row.to==='@previous') {
        state=data.previous.$some
        send()
      } else if(row.to!=='@same') state=row.to
    }
    function checkpoint() {
      return {profile,tree:identity,startAt,history:dataOnlyCopy(history),state,data:dataOnlyCopy(data),
        sent:sent.slice(),cancelled:cancelled.slice()}
    }
    if(point) {
      for(const event of list(point.history,'history')) apply(event)
      check(canonical(checkpoint())===canonical(point),'checkpoint mismatch')
      journal=[]
    }
    return Object.freeze({snapshot,checkpoint,
      pending:()=>data.open_requests.length?{id:data.open_requests[0],input:{[input.field]:prompt},deadline:startAt+silence}:null,
      feed:value=>{check(value!==null,'event');apply(dataOnlyCopy(value));return snapshot()},
      restart:()=>{apply(null);return snapshot()}})
  }
  function restore(value) {
    const point=dataOnlyCopy(value)
    keys(point,'profile tree startAt history state data sent cancelled')
    check(point.profile===profile&&point.tree===identity,'checkpoint identity')
    return instance({startAt:point.startAt},point)
  }
  return Object.freeze({profile,create:options=>instance(options),restore})
}
