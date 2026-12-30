import {canonical,dataOnlyCopy,exact,index,list,requireShape as check,text} from './shape.mjs'
import {FAIL_CASES,FAIL_VALUES} from './chat-engine.mjs'

const profile = 'alula/retry/1'
const own = Object.hasOwn
function one(items) {
  check(list(items,'single entry').length === 1,'single entry')
  return items[0]
}
function positive(value) {
  check(Number.isSafeInteger(value) && value > 0,'positive integer')
  return value
}
function lit(node) {
  exact(node,['op','value'],'literal')
  check(node.op === 'lit','literal')
  return node.value
}
function ref(node,key) {
  exact(node,['op','name'],'name')
  check(node.op === 'name' && node.name === key,'reference')
}
function call(node,fn,key) {
  exact(node,['op','fn','args'],'call')
  check(node.op === 'call' && node.fn === fn,'function')
  ref(one(node.args),key)
}
function binary(node,op,key) {
  exact(node,['op','left','right'],'condition')
  check(node.op === op,'operator')
  ref(node.left,key)
  return lit(node.right)
}
function identifier(value) {
  check(typeof value === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(value),'identifier')
  return value
}

function declarations(items) {
  const values = new Map(), counters = new Set()
  let reply, stop
  for (const [key,item] of index(items,'data',null)) {
    identifier(key)
    const counter = item.type === 'int>=0'
    exact(item,['name','type','initial',...(counter ? ['monotonic'] : [])],'datum')
    exact(item.initial,['expr'],'initial')
    const value = lit(item.initial.expr)
    if (counter) {
      check(value === 0 && item.monotonic === true,'monotonic counter')
      counters.add(key)
    } else if (item.type === '?str') {
      check(!reply && value === null,'optional reply')
      reply = key
    } else {
      check(!stop && item.type === '"" | "rejected" | "failed"' && value === '','reason')
      stop = key
    }
    values.set(key,value)
  }
  check(reply && stop && counters.size === 2,'Retry data')
  return {values,counters,reply,stop}
}

function endings(tree,states,data) {
  exact(tree.ends,['result','rows'],'ends')
  check(tree.ends.result === 'str','end type')
  const refusals = new Map()
  let accepted, stopped
  for (const row of list(tree.ends.rows,'ends')) {
    exact(row,['state','n','when','answer'],'end row')
    const state = states.get(row.state)
    check(state?.kind === 'end','end target')
    const a = row.answer
    if (a?.kind === 'answer') {
      exact(state,['kind','name','reads'],'answer state')
      exact(a,['kind','value'],'answer')
      check(!accepted && one(state.reads) === data.reply && row.n === 1 && lit(row.when) === true,'answer row')
      call(a.value,'require',data.reply)
      accepted = row.state
    } else {
      exact(state,['kind','name','reads','except'],'refusal state')
      exact(state.except,['field','values'],'exception')
      check(one(state.reads) === data.stop && state.except.field === data.stop &&
        one(state.except.values) === '' && (!stopped || stopped === row.state),'refusal guard')
      const reason = binary(row.when,'==',data.stop)
      check(['failed','rejected'].includes(reason) && !refusals.has(reason) &&
        row.n === refusals.size+1,'refusal row')
      exact(a,['kind','code','text'],'refusal')
      exact(a.code,['op','type','name'],'code')
      ref(a.text,data.stop)
      check(a.kind === 'refusal' && a.code.op === 'variant' && a.code.type === 'FailCode' &&
        FAIL_CASES.has(a.code.name),'refusal code')
      refusals.set(reason,a.code.name)
      stopped = row.state
    }
  }
  check(accepted && refusals.size === 2,'end coverage')
  return {accepted,stopped,refusals}
}

// Compile in source order. Every binding belongs to the current row only.
function actions(items,data,binding,failure,target) {
  let assigned = false
  const ops = list(items,'actions',false).map(item=>{
    if (item?.do === 'journal') {
      const params = own(item,'params')
      exact(item,['do','code',...(params ? ['params'] : [])],'journal')
      const code = identifier(item.code)
      if (!params) return ctx=>ctx.journal.push({code,params:{}})
      const param = one(item.params)
      exact(param,['name','value'],'parameter')
      const key = identifier(param.name)
      check(binding,'journal binding')
      if (failure) call(param.value,'text',binding)
      else ref(param.value,binding)
      return ctx=>ctx.journal.push({code,params:{[key]:failure ? FAIL_VALUES.get(ctx.value) : ctx.value}})
    }
    exact(item,['do','target','value'],'write')
    const key = item.target
    if (item.do === 'add') {
      check(data.counters.has(key),'counter target')
      const delta = positive(lit(item.value))
      return ctx=>{ ctx.data[key] = positive(ctx.data[key]+delta) }
    }
    check(!assigned && item.do === 'assign' && target && target === key,'assignment')
    assigned = true
    if (target === data.reply) {
      ref(item.value,binding)
      return ctx=>{ ctx.data[key] = {$some:ctx.value} }
    }
    const reason = lit(item.value)
    check(['failed','rejected'].includes(reason),'stop reason')
    return ctx=>{ ctx.data[key] = reason }
  })
  check(assigned === Boolean(target),'required assignment')
  return ops
}

function budget(state,ask,stop,agent,data) {
  exact(state,['name','kind','reads','rows'],'retry fork')
  check(state.kind === 'fork' && one(state.reads) === agent.counter &&
    list(state.rows,'fork rows').length === 2,'budget')
  const [more,empty] = state.rows
  exact(more,['n','event','cond','to'],'retry')
  exact(empty,['n','event','else','actions','to'],'exhaustion')
  for (const row of state.rows) {
    exact(row.event,['kind'],'automatic event')
    check(row.event.kind === 'now','automatic event')
  }
  check(more.n === 1 && more.to === ask && empty.n === 2 && empty.else === true &&
    empty.to === stop,'budget targets')
  return {limit:positive(binary(more.cond,'<',agent.counter)),more:more.to,empty:empty.to,
    exhausted:actions(empty.actions,data,null,false,data.stop)}
}

function compile(tree) {
  exact(tree,['kind','alula_version','machine','revision','title','data','parties','initial','states','ends'],'Retry tree')
  check(tree.kind === 'machine' && tree.alula_version === '0.38' && tree.revision === 1,'Retry version')
  identifier(tree.machine)
  text(tree.title,'title')
  const data = declarations(tree.data)
  const parties = index(tree.parties,'parties',null), states = index(tree.states,'states',null)
  for (const key of states.keys()) identifier(key)
  const ask = states.get(tree.initial)
  exact(ask,['kind','name','party','reads','silence','inputs','rows'],'agent appeal')
  check(ask.kind === 'appeal' && !list(ask.reads,'agent reads').length,'agent appeal')
  const review = [...states.values()].find(s=>s !== ask && s.kind === 'appeal')
  exact(review,['kind','name','party','reads','rows'],'human appeal')
  check(!list(review.reads,'human reads').length && parties.size === 2,'review')
  const agent = parties.get(ask.party), human = parties.get(review.party)
  exact(agent,['kind','name','id','counter','result'],'agent')
  exact(human,['kind','name','id','counter','signals'],'human')
  check(agent.kind === 'agent' && agent.result === 'str' && human.kind === 'human','party type')
  for (const party of [agent,human]) {
    check(identifier(party.name) === party.id && !data.values.has(identifier(party.counter)),'party identity')
    data.values.set(party.counter,0)
  }
  const input = one(ask.inputs)
  exact(input,['field','reads','value'],'request field')
  const prompt = lit(input.value)
  check(input.reads === 'party' && typeof prompt === 'string','prompt')
  const request = {[identifier(input.field)]:prompt}
  const silence = positive(lit(ask.silence))
  const ends = endings(tree,states,data)
  const fork = [...states.values()].find(s=>s.kind === 'fork')
  check(states.size === (fork ? 5 : 4),'state coverage')
  const limit = fork && budget(fork,ask.name,ends.stopped,agent,data)
  const signals = index(human.signals,'signals',null)
  const events = new Map(), failures = new Map()
  for (const from of [ask,review]) {
    let n=0
    for (const row of list(from.rows,'rows')) {
      const again = own(row ?? {},'restart')
      exact(row,['n','event','actions','to',...(again ? ['restart'] : [])],'row')
      check(row.n === ++n && (!again || (row.to === '@same' && row.restart === true)),'row order')
      const e = row.event, entry = {to:row.to,restart:again}
      let binding, target
      if (from === review) {
        const signal = signals.get(e?.name)
        check(signal && !events.has(e.name) && e.kind === 'signal','signal')
        const field = own(signal,'fields')
        exact(signal,field ? ['name','fields'] : ['name'],'signal definition')
        exact(e,field ? ['kind','name','bind'] : ['kind','name'],'signal row')
        if (field) {
          const f = one(signal.fields)
          exact(f,['name','type'],'signal field')
          check(f.type === 'str','signal type')
          exact(e.bind,[identifier(f.name)],'signal binding')
          binding = identifier(e.bind[f.name])
        }
        check(['@same',ends.accepted,ends.stopped].includes(row.to),'signal target')
        if (row.to === ends.stopped) target = data.stop
        entry.payload = field
        events.set(identifier(e.name),entry)
      } else {
        const filter = own(e ?? {},'reasons')
        exact(e,filter ? ['kind','bind','reasons'] : ['kind','bind'],'agent event')
        binding = identifier(e.bind)
        if (e.kind === 'answer') {
          check(!filter && !events.has('answer') && row.to === review.name,'answer row')
          target = data.reply
          events.set('answer',entry)
        } else {
          check(e.kind === 'failure' && !events.has('failure'),'ordered failure rows')
          if (filter) {
            check(fork ? row.to === fork.name : again,'retry target')
            for (const reason of list(e.reasons,'failure filter',false)) {
              check(FAIL_CASES.has(reason) && !failures.has(reason),'failure reason')
              failures.set(reason,entry)
            }
          } else {
            check(row.to === ends.stopped,'failure target')
            target = data.stop
            events.set('failure',entry)
          }
        }
      }
      check(!binding || !data.values.has(binding),'binding scope')
      entry.actions = actions(row.actions,data,binding,e.kind === 'failure',target)
    }
  }
  check(events.has('answer') && events.has('failure') && failures.has('Timeout') &&
    events.size === signals.size+2,'event coverage')
  return {tree:canonical(tree),agent,human,request,silence,initial:Object.fromEntries(data.values),
    ask:ask.name,review:review.name,events,failures,ends,limit,fork:fork?.name,reply:data.reply,stop:data.stop}
}

function instance(plan,startAt,point) {
  check(Number.isSafeInteger(startAt) && startAt >= 0,'start time')
  const history=[], sent=[], cancelled=[]
  let now=startAt, data={...plan.initial}, state=plan.ask, pending=null, journal=[]
  function open(draft) {
    const attempt=positive(draft[plan.agent.counter]+1)
    const deadline=now+plan.silence
    check(Number.isSafeInteger(deadline),'deadline')
    draft[plan.agent.counter]=attempt
    return {id:plan.agent.id+'-'+attempt,deadline,input:{...plan.request}}
  }
  function snapshot() {
    const outcome=state===plan.ends.accepted ? 'answer:'+data[plan.reply].$some :
      state===plan.ends.stopped ? 'refusal:'+plan.ends.refusals.get(data[plan.stop]) : 'none'
    return {state,data:dataOnlyCopy(data),outcome,journal:dataOnlyCopy(journal),open:pending?[pending.id]:[],
      sent:[...sent],cancelled:[...cancelled],queue:[]}
  }
  function transition(row,value,timeout=false) {
    const ctx={data:{...data},value,journal:[]}
    for (const action of row.actions) action(ctx)
    if (row.to === '@same' && !row.restart) {
      // A note runs only the row actions. A rerun re-enters below.
      data=ctx.data
      journal=ctx.journal
      return
    }
    let to=row.to === '@same' ? state : row.to
    if (to === plan.fork) {
      const rule=plan.limit
      if (ctx.data[plan.agent.counter] < rule.limit) to=rule.more
      else {
        for (const action of rule.exhausted) action(ctx)
        to=rule.empty
      }
    }
    // The pinned CLI creates no external request on human re-entry.
    const next=to===plan.ask ? open(ctx.data) : null
    if (timeout) cancelled.push(pending.id)
    if (next) sent.push(next.id)
    pending=next
    state=to
    data=ctx.data
    journal=ctx.journal
  }
  function apply(event,clock) {
    check(history.length < 4096,'history limit')
    const kind=event?.kind
    if (!history.length) {
      exact(event,['kind'],'start')
      check(kind==='start','start')
      pending=open(data)
      sent.push(pending.id)
    } else if (clock && kind==='advance') {
      exact(event,['kind','ms'],'clock')
      check(Number.isSafeInteger(event.ms) && event.ms>=0 && Number.isSafeInteger(now+event.ms),'clock')
      now+=event.ms
      journal=[]
      if (!event.ms) return
    } else if (clock && kind==='pump') {
      exact(event,['kind'],'pump')
      if (!pending || now<pending.deadline) { journal=[]; return }
      transition(plan.failures.get('Timeout'),'Timeout',true)
    } else if (kind==='signal') {
      const row=plan.events.get(event.name)
      check(row && typeof row.payload==='boolean','signal')
      exact(event,row.payload ? ['kind','name','input'] : ['kind','name'],'signal')
      check(!row.payload || typeof event.input==='string','signal value')
      if (state!==plan.review) {
        journal=[{code:'event_ignored',params:{event:event.name,state}}]
        return
      }
      transition(row,event.input)
    } else {
      check(['answer','failure','timeout'].includes(kind),'response')
      exact(event,['kind','name','request',...(kind==='answer'?['input']:kind==='failure'?['code']:[])],'response')
      check(event.name===kind && (kind!=='answer' || typeof event.input==='string') &&
        (kind!=='failure' || FAIL_CASES.has(event.code)),'response value')
      text(event.request,'request')
      if (event.request!==pending?.id) { journal=[]; return }
      if (kind==='answer') transition(plan.events.get(kind),event.input)
      else {
        const code=kind==='timeout'?'Timeout':event.code
        transition(plan.failures.get(code) ?? plan.events.get('failure'),code,kind==='timeout')
      }
    }
    history.push(event)
  }
  function view() {
    const {journal:omitted,...durable}=snapshot()
    return {...durable,now,pending:dataOnlyCopy(pending)}
  }
  if (point) {
    check(list(point.history,'history').length<=4096,'history limit')
    for (const event of point.history) apply(event,true)
    journal=[]
    check(canonical(point.view)===canonical(view()),'checkpoint view')
  }
  function step(event,clock) {
    apply(event,clock)
    return snapshot()
  }
  return Object.freeze({snapshot,pending:()=>dataOnlyCopy(pending),
    feed:value=>step(dataOnlyCopy(value),false),
    advance:ms=>step({kind:'advance',ms},true),
    pump:()=>step({kind:'pump'},true),
    checkpoint:()=>({profile,tree:plan.tree,startAt,history:dataOnlyCopy(history),view:view()})})
}

export function loadRetry(tree) {
  const plan=compile(dataOnlyCopy(tree))
  return Object.freeze({profile,
    create(options={}) {
      const opts=dataOnlyCopy(options)
      const supplied=own(opts ?? {},'startAt')
      exact(opts,supplied?['startAt']:[],'options')
      return instance(plan,supplied?opts.startAt:0)
    },
    restore(value) {
      const point=dataOnlyCopy(value)
      exact(point,['profile','tree','startAt','history','view'],'checkpoint')
      check(point.profile===profile && point.tree===plan.tree,'Retry identity')
      return instance(plan,point.startAt,point)
    }
  })
}
