import {operationCopy,exact,index,list,text,requireShape as check,Unsupported} from './shape.mjs'
import {readTypes} from './types.mjs'
import {compiler,eventTime,MachineFault,display,expose} from './operation-values.mjs'

const own=Object.hasOwn
function shape(obj,required,optional=[]) {
  exact(obj,[...required,...optional.filter(k=>obj && own(obj,k))],required.join('/'))
}
function optional(obj,key) {
  return own(obj,key)?list(obj[key],key):[]
}
function declare(scope,name,type) {
  check(!scope.has(text(name,'name')) && name!=='event','duplicate or reserved name')
  scope.set(name,type)
}
function exhaustive(rows,types) {
  const name=rows[0].cond?.left?.name
  const cases=types.get(rows[0].cond?.right?.type)
  const seen=new Set()
  for(const {cond} of rows) {
    check(cases && cond?.op==='==' && cond.left.op==='name' && cond.left.name===name &&
      cond.right.op==='variant' && !seen.has(cond.right.name),'enum fork')
    seen.add(cond.right.name)
  }
  check(seen.size===cases.size,'incomplete fork')
}

export function loadOperation(source) {
  const m=operationCopy(source)
  shape(m,['kind','machine','revision','title','alula_version','input','data','parties','states','initial','error_end','ends'],
    ['types','constants','params','definitions'])
  check(m.kind==='machine' && m.alula_version==='0.38' && Number.isSafeInteger(m.revision) && m.revision>0 &&
    list(m.parties,'parties').length===0,'automatic 0.38 machine')
  text(m.machine,'machine')
  text(m.title,'title')
  const types=own(m,'types')?readTypes(m.types):new Map()
  const {schema,decode,expr,define,fits}=compiler(types)
  const scope=new Map(), defaults=new Map(), projects=new Map()
  for(const group of ['constants','params']) for(const item of optional(m,group)) {
    const param=group==='params'
    shape(item,param?['name','type','default','project_key']:['name','type','value'])
    const type=schema(item.type)
    declare(scope,item.name,type)
    const value=param?item.default:item.value
    shape(value,['op','value'])
    check(value.op==='lit','constant literal')
    defaults.set(item.name,decode(type,value.value))
    if(param) {
      check(!projects.has(text(item.project_key,'project key')),'duplicate key')
      projects.set(item.project_key,item.name)
    }
  }
  for(const def of optional(m,'definitions')) define(def)
  shape(m.input,['fields'],['invariants'])
  const fields=index(m.input.fields,'input',['name','type'])
  const inputScope=new Map(scope)
  for(const [key,f] of fields) declare(inputScope,key,schema(f.type))
  const invariants=optional(m.input,'invariants').map(x=>expr(x,inputScope,new Set(),'bool'))
  const data=index(m.data,'data',null)
  const init=new Map()
  for(const [key,d] of data) {
    shape(d,['name','type','initial'],['monotonic'])
    const type=schema(d.type,true)
    check(!own(d,'monotonic') || (d.monotonic===true && type.kind==='int'),'monotonic integer')
    declare(scope,key,{...type,datum:true})
    if(own(d.initial??{},'from_input')) {
      shape(d.initial,['from_input'])
      const input=d.initial.from_input
      check(fields.get(input)?.type===d.type,'input field')
      init.set(key,values=>values.get(input))
    } else {
      shape(d.initial,['expr'])
      const x=d.initial.expr
      if(type.element) {
        const prop=type.list?'items':'entries'
        shape(x,['op',prop])
        check(x.op===(type.list?'list':'dict') && list(x[prop],prop).length===0,'empty collection')
        init.set(key,()=>type.list?[]:new Map())
      } else {
        check(['lit','variant'].includes(x?.op),'initial literal')
        const value=expr(x,new Map(),new Set(),type.kind).get()
        check(fits(type,value),'initial bound')
        init.set(key,()=>value)
      }
    }
  }
  scope.set(eventTime,true)
  const states=index(m.states,'states',null), plans=new Map()
  check(states.has(m.initial) && states.has(m.error_end) && m.initial!==m.error_end,'initial/error states')
  shape(m.ends,['result','rows'])
  const result=schema(m.ends.result)
  check(['int','str','bool'].includes(result.kind),'result')
  const ends=new Map()
  for(const row of list(m.ends.rows,'answers',false)) {
    shape(row,['state','n','when','answer'])
    shape(row.when,['op','value'])
    check(states.get(row.state)?.kind==='end' && !ends.has(row.state) && row.n===1 &&
      row.when.op==='lit' && row.when.value===true,'unconditional end')
    ends.set(row.state,row.answer)
  }
  const failure=states.get(m.error_end)
  shape(failure,['name','kind','entry','reads_all'])
  check(failure.kind==='end' && failure.reads_all===true,'error end')
  const entries=list(failure.entry,'error entry',false)
  check(entries.length<=2,'error journal')
  shape(entries.at(-1),['do'])
  check(entries.at(-1).do==='journal_all','journal_all')
  function note(x) {
    shape(x,['op','name'])
    check(x.op==='name' && x.name==='transition_note','transition_note')
  }
  if(entries.length===2) {
    shape(entries[0],['do','value'])
    check(entries[0].do==='journal_value','journal_value')
    note(entries[0].value)
  }
  const refusal=ends.get(m.error_end)
  shape(refusal,['kind','code','text'])
  shape(refusal.code,['op','type','name'])
  check(refusal.kind==='refusal' && refusal.code.op==='variant' && refusal.code.type==='FailCode' &&
    refusal.code.name==='NoResult','refusal')
  if(refusal.text?.op==='call') {
    shape(refusal.text,['op','fn','args'])
    check(refusal.text.fn==='record_text' && list(refusal.text.args,'note').length===1,'record_text')
    note(refusal.text.args[0])
  } else {
    shape(refusal.text,['op','value'])
    check(refusal.text.op==='lit' && typeof refusal.text.value==='string','refusal text')
  }

  for(const [name,state] of states) {
    if(name===m.error_end) continue
    const reads=new Set(), locals=new Map(scope)
    const compile=(x,kind)=>expr(x,locals,reads,kind).get
    if(state.kind==='end') {
      shape(state,['name','kind','reads'])
      const answer=ends.get(name)
      shape(answer,['kind','value'])
      check(answer.kind==='answer','answer')
      plans.set(name,{answer:compile(answer.value,result.kind)})
    } else {
      shape(state,['name','kind','reads','rows'],['entry'])
      const binds=optional(state,'entry').map(a=>{
        shape(a,['do','name','value'])
        check(a.do==='bind','entry binding')
        const field=expr(a.value,locals,reads)
        declare(locals,a.name,{kind:field.kind})
        return env=>env.set(a.name,field.get(env))
      })
      function action(a) {
        if(a?.do==='journal'||a?.do==='machine_error') {
          shape(a,['do','code','params'])
          text(a.code,'journal code')
          const params=[...index(a.params,'journal params',['name','value'])].map(([k,p])=>[k,compile(p.value,'str')])
          return (env,journal)=>{
            const values=Object.fromEntries(params.map(([k,get])=>[k,get(env)]))
            if(a.do==='machine_error') throw new MachineFault(a.code,values)
            journal.push({code:a.code,params:values})
          }
        }
        shape(a,['do','target','value'])
        const target=a.target
        if(typeof target!=='string') {
          shape(target,['name','path'])
          const type=scope.get(target.name)
          check(a.do==='assign' && type?.datum && type.element && !type.list &&
            list(target.path,'path').length===1,'dictionary key')
          shape(target.path[0],['key'])
          const key=compile(target.path[0].key,'str'), value=compile(a.value,type.element)
          return env=>env.get(target.name).set(key(env),value(env))
        }
        const type=scope.get(target)
        check(type?.datum,'data target')
        if(a.do==='push') {
          check(type.list,'push list')
          const get=compile(a.value,type.element)
          return env=>env.get(target).push(get(env))
        }
        check(a.do==='assign' && !type.element,'scalar assignment')
        const get=compile(a.value,type.kind)
        return env=>{
          const value=get(env)
          if(!fits(type,value)) throw new MachineFault('bound_violation')
          if(data.get(target).monotonic && value<env.get(target)) throw new MachineFault('bound_violation')
          env.set(target,value)
        }
      }
      const rows=list(state.rows,'rows',false)
      const operation=state.kind==='operation'
      check(operation?rows.length===1:state.kind==='fork','automatic rows')
      const steps=rows.map((row,i)=>{
        shape(row,['n','event'],['cond','else','actions','to'])
        shape(row.event,['kind'])
        check(row.n===i+1 && row.event.kind==='now','ordered immediate row')
        const cond=own(row,'cond'), fallback=own(row,'else')
        check(operation?!cond&&!fallback:cond!==fallback,'guard')
        if(fallback) check(row.else===true && i===rows.length-1,'last else')
        const actions=optional(row,'actions')
        const fault=actions.findIndex(a=>a?.do==='machine_error')
        check(fault<0?states.has(row.to)&&row.to!==m.error_end:fault===actions.length-1&&!own(row,'to'),'destination')
        return {when:cond?compile(row.cond,'bool'):()=>true,actions:actions.map(action),to:row.to}
      })
      if(!operation && !rows.at(-1).else) exhaustive(rows,types)
      plans.set(name,{binds,steps})
    }
    const declared=list(state.reads,'reads')
    check(declared.length===reads.size && new Set(declared).size===reads.size &&
      declared.every(k=>reads.has(k)),'exact reads')
  }
  const reachable=new Set([m.initial])
  for(const name of reachable) for(const {to} of plans.get(name).steps??[]) if(to) reachable.add(to)
  check(reachable.size===plans.size && !plans.get(m.initial).answer,'reachable operations')
  return Object.freeze({create})

  function create(options={}) {
    const opts=operationCopy(options)
    shape(opts,[],['startAt','params'])
    const env=new Map(defaults)
    env.set(eventTime,decode({kind:'int'},own(opts,'startAt')?opts.startAt:0))
    if(own(opts,'params')) {
      check(opts.params && typeof opts.params==='object' && !Array.isArray(opts.params),'params')
      for(const [k,v] of Object.entries(opts.params)) {
        const name=projects.get(k)
        check(name,'project parameter')
        env.set(name,decode(scope.get(name),v))
      }
    }
    const reset=()=>{
      const empty=new Map([...fields.keys()].map(k=>[k,null]))
      for(const [key,get] of init) env.set(key,get(empty))
    }
    reset()
    let state=m.initial,outcome='none',journal=[]
    const snapshot=()=>({state,outcome,journal:journal.map(({code,params})=>({code,params:{...params}})),
      data:Object.fromEntries([...data.keys()].map(k=>[k,expose(env.get(k))]))})
    function reject(params) {
      journal=[{code:'input_rejected',params}]
      outcome='refusal:NoResult'
      return snapshot()
    }
    function feed(raw) {
      const event=operationCopy(raw)
      const signal=event?.kind==='signal'
      shape(event,['kind',signal?'name':'input'])
      if(signal) text(event.name,'signal')
      else check(event.kind==='start','start event')
      journal=[]
      if(outcome!=='none') return snapshot()
      if(signal) {
        journal.push({code:'event_ignored',params:{event:event.name,state}})
        return snapshot()
      }
      const input=event.input, values=new Map(env)
      if(!input || typeof input!=='object' || Array.isArray(input)) return reject({reason:'json'})
      for(const field of fields.keys()) {
        if(!own(input,field)) return reject({reason:'missing',field})
        try {values.set(field,decode(inputScope.get(field),input[field]))}
        catch(e) {
          if(!(e instanceof Unsupported)) throw e
          return reject({reason:'type',field})
        }
      }
      try {
        for(const [i,test] of invariants.entries()) if(!test.get(values)) return reject({reason:'invariant',index:String(i)})
        for(const [key,get] of init) env.set(key,get(values))
        for(let i=0;i<1000;i++) {
          const plan=plans.get(state)
          if(plan.answer) {
            const answer=plan.answer(env)
            if(!fits(result,answer)) throw new MachineFault('bound_violation')
            outcome='answer:'+String(answer)
            return snapshot()
          }
          for(const bind of plan.binds) bind(env)
          const row=plan.steps.find(r=>r.when(env))
          for(const act of row.actions) act(env,journal)
          state=row.to
        }
        state=m.initial
        reset()
        journal=[{code:'machine_defect',params:{kind:'chain_too_long',message:'more than 1000 transitions in one step'}}]
      } catch(e) {
        if(!(e instanceof MachineFault)) throw e
        state=m.error_end
        journal.push(e.entry)
        if(entries.length===2) journal.push(e.entry)
        const dump=[...data.keys()].map(k=>k+'='+display(env.get(k))).join('; ')
        journal.push({code:'machine_data',params:{data:dump}})
      }
      outcome='refusal:NoResult'
      return snapshot()
    }
    return Object.freeze({feed,snapshot})
  }
}
