import {canonical,dataOnlyCopy,exact,list,requireShape as check,text} from './shape.mjs'
import {FAIL_CASES} from './chat-engine.mjs'

const keys=(obj,names)=>exact(obj,names.split(' '),'Keeper '+names)
function id(s) {
  check(/^[A-Za-z][A-Za-z0-9_]*$/.test(text(s,'identifier')),'identifier')
  return s
}
function distinct(names) {
  check(new Set(names.map(id)).size===names.length,'duplicate name')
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
function positive(x) {
  check(Number.isSafeInteger(x)&&x>0,'positive integer')
  return x
}
function ref(x,name) {
  keys(x,'op name')
  check(x.op==='name'&&x.name===name,'reference')
}
function state(s,kind,field) {
  check(s.kind===kind&&tuple(s.reads,1)[0]===field,'state reads')
}
function compile(t) {
  keys(t,'kind alula_version machine revision title constants data parties initial states ends')
  check(t.kind==='machine'&&t.alula_version==='0.38'&&t.revision===1,'Keeper version')
  id(t.machine)
  text(t.title,'title')
  const [limit]=tuple(t.constants,1)
  keys(limit,'name type value')
  const threshold=positive(lit(limit.value))
  const [count,reason]=tuple(t.data,2)
  keys(count,'name type initial monotonic')
  keys(reason,'name type initial')
  for(const field of t.data) keys(field.initial,'expr')
  check(limit.type==='int>=0'&&count.type===limit.type&&count.monotonic===true&&
    lit(count.initial.expr)===0&&lit(reason.initial.expr)==='','initial data')
  const [party]=tuple(t.parties,1)
  keys(party,'name id kind setting counter signals')
  check(party.kind==='gatekeeper'&&id(party.name)===party.id,'gatekeeper')
  id(party.setting)
  distinct([count.name,reason.name,limit.name,party.counter])
  const signals=tuple(party.signals,2).map(s=>{keys(s,'name');return s.name})
  distinct(signals)
  const [wait,fork,opened,denied]=tuple(t.states,4)
  distinct(t.states.map(s=>s.name))
  keys(wait,'name kind reads party rows')
  keys(fork,'name kind reads rows')
  keys(opened,'name kind reads')
  keys(denied,'name kind reads except')
  state(wait,'appeal',count.name)
  state(fork,'fork',count.name)
  state(opened,'end',count.name)
  state(denied,'end',reason.name)
  keys(denied.except,'field values')
  check(denied.except.field===reason.name&&tuple(denied.except.values,1)[0]==='','except')
  check(t.initial===wait.name&&wait.party===party.name,'appeal')
  const routes=new Map()
  let stride,stop
  for(const [i,row] of tuple(wait.rows,2).entries()) {
    keys(row,'n event actions to')
    keys(row.event,'kind name')
    check(row.n===i+1&&row.event.kind==='signal'&&row.event.name===signals[i],'signal')
    const adding=row.to===fork.name
    check(adding||row.to===denied.name,'destination')
    const actions=tuple(row.actions,2)
    const write=actions.find(a=>a.do===(adding?'add':'assign'))
    const log=actions.find(a=>a.do==='journal')
    keys(write,'do target value')
    keys(log,adding?'do code params':'do code')
    id(log.code)
    check(write.target===(adding?count:reason).name,'target')
    if(adding) {
      stride=positive(lit(write.value))
      const [param]=tuple(log.params,1)
      keys(param,'name value')
      id(param.name)
      keys(param.value,'op fn args')
      check(param.value.op==='call'&&param.value.fn==='text','text')
      ref(tuple(param.value.args,1)[0],count.name)
    } else {
      stop=id(lit(write.value))
      check(reason.type==='"" | '+JSON.stringify(stop),'reason')
    }
    routes.set(row.event.name,row)
  }
  check(stride&&stop,'both routes')
  const [yes,no]=tuple(fork.rows,2)
  keys(yes,'n event cond to')
  keys(no,'n event else to')
  for(const row of fork.rows) {
    keys(row.event,'kind')
    check(row.event.kind==='now','fork event')
  }
  keys(yes.cond,'op left right')
  ref(yes.cond.left,count.name)
  ref(yes.cond.right,limit.name)
  check(yes.n===1&&no.n===2&&yes.cond.op==='>='&&no.else===true&&
    yes.to===opened.name&&no.to===wait.name,'fork')
  keys(t.ends,'result rows')
  check(t.ends.result==='int','result')
  const [ok,fail]=tuple(t.ends.rows,2)
  for(const row of t.ends.rows) {
    keys(row,'state n when answer')
    check(row.n===1,'end row')
  }
  keys(ok.answer,'kind value')
  check(ok.state===opened.name&&lit(ok.when)===true&&ok.answer.kind==='answer','answer')
  ref(ok.answer.value,count.name)
  keys(fail.when,'op left right')
  ref(fail.when.left,reason.name)
  keys(fail.answer,'kind code text')
  ref(fail.answer.text,reason.name)
  const code=fail.answer.code
  keys(code,'op type name')
  check(fail.state===denied.name&&fail.when.op==='=='&&lit(fail.when.right)===stop&&
    fail.answer.kind==='refusal'&&code.op==='variant'&&code.type==='FailCode'&&FAIL_CASES.has(code.name),'refusal')
  return {count:count.name,reason:reason.name,threshold,stride,stop,party,routes,fork,yes,no,ok,fail}
}

export function loadKeeper(tree) {
  const t=dataOnlyCopy(tree)
  const {count,reason,threshold,stride,stop,party,routes,fork,yes,no,ok,fail}=compile(t)
  const profile='alula/keeper/1',identity=canonical(t)
  function instance(state,data) {
    let journal=[]
    function snapshot() {
      const outcome=state===ok.state?'answer:'+data[ok.answer.value.name]:
        state===fail.state?'refusal:'+fail.answer.code.name:'none'
      return dataOnlyCopy({state,data,journal,outcome,open:[],sent:[],cancelled:[],queue:[]})
    }
    function feed(input) {
      const event=dataOnlyCopy(input)
      const start=event?.kind==='start'
      keys(event,start?'kind':'kind name')
      check(start||event.kind==='signal','event')
      const name=start?'start':text(event.name,'signal')
      const row=start?undefined:routes.get(name)
      const next={...data},entries=[]
      let to=state
      if(!row) entries.push({code:'event_unknown',params:{name}})
      else if(state!==t.initial) entries.push({code:'event_ignored',params:{event:name,state}})
      else {
        for(const a of row.actions) {
          if(a.do==='add') next[a.target]=positive(next[a.target]+a.value.value)
          else if(a.do==='assign') next[a.target]=a.value.value
          else {
            const p=a.params?.[0]
            entries.push({code:a.code,params:p?{[p.name]:String(next[p.value.args[0].name])}:{}})
          }
        }
        to=row.to
        if(to===fork.name) to=next[yes.cond.left.name]>=threshold?yes.to:no.to
      }
      state=to
      data=next
      journal=entries
      return snapshot()
    }
    function checkpoint() {return {profile,tree:identity,state,data:{...data}}}
    return Object.freeze({feed,snapshot,checkpoint})
  }
  function restore(input) {
    const point=dataOnlyCopy(input)
    keys(point,'profile tree state data')
    const {state,data}=point
    check(point.profile===profile&&point.tree===identity,'checkpoint tree')
    exact(data,[count,reason,party.counter],'checkpoint data')
    const n=data[count]
    check(Number.isSafeInteger(n)&&n>=0&&n%stride===0&&data[party.counter]===0,'counter')
    check(state===fail.state?data[reason]===stop&&n<threshold:
      data[reason]===''&&(state===ok.state?n>=threshold&&n-stride<threshold:
        state===t.initial&&n<threshold),'unreachable checkpoint')
    return instance(state,data)
  }
  return Object.freeze({profile,restore,create:()=>instance(t.initial,{[count]:0,[reason]:'',[party.counter]:0})})
}
