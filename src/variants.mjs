import {canonical, dataOnlyCopy, exact, index, list, requireShape as check, text} from './shape.mjs'
import {FAIL_CASES, FAIL_VALUES} from './chat-engine.mjs'

const profile = 'alula/variants/1'
const clockProfile = 'alula/variants/2'
const inboxProfile = 'alula/variants/3'
const dispatchProfile = 'alula/variants/4'
const quantum = 16
const own = Object.hasOwn
function one(items) {
  check(list(items,'single entry').length === 1,'single entry')
  return items[0]
}
function lit(node) {
  exact(node,['op','value'],'literal')
  check(node.op === 'lit','literal')
  return node.value
}
function ref(node, expected) {
  exact(node,['op','name'],'reference')
  check(node.op === 'name' && node.name === expected,'reference')
  return node.name
}
function positive(value) {
  check(Number.isSafeInteger(value) && value > 0,'positive integer')
  return value
}
function name(value) {
  check(typeof value === 'string' && /^[a-zA-Z_][a-zA-Z_0-9]*$/.test(value),'identifier')
  return value
}

function compileEnds(tree,states,result) {
  exact(tree.ends,['result','rows'],'ends')
  check(tree.ends.result === 'str','end type')
  const ends = new Map()
  for (const row of list(tree.ends.rows,'ends')) {
    exact(row,['state','n','when','answer'],'end row')
    const state = states.get(row.state)
    exact(state,['name','kind','reads'],'end')
    check(state.kind === 'end' && one(state.reads) === result && !ends.has(row.state) &&
      row.n === 1 && lit(row.when) === true,'end condition')
    const a = row.answer
    if (a?.kind === 'answer') {
      exact(a,['kind','value'],'answer')
      const key = ref(a.value,result)
      ends.set(row.state,data => 'answer:'+data[key])
    } else {
      exact(a,['kind','code','text'],'refusal')
      exact(a.code,['op','type','name'],'refusal code')
      check(a.kind === 'refusal' && a.code.op === 'variant' && a.code.type === 'FailCode' &&
        FAIL_CASES.has(a.code.name),'refusal code')
      ref(a.text,result)
      ends.set(row.state,() => 'refusal:'+a.code.name)
    }
  }
  check(ends.size === states.size-1,'all ends')
  return ends
}

function compileAccept(items,count) {
  const increments = new Map()
  for (const rule of list(items,'accept')) {
    exact(rule,['event','actions'],'accept rule')
    exact(rule.event,['kind'],'accept event')
    const {kind} = rule.event
    check(['answer','failure'].includes(kind) && !increments.has(kind),'accept kind')
    const write = one(rule.actions)
    exact(write,['do','target','value'],'accept write')
    exact(write.value,['op','left','right'],'counter expression')
    check(write.do === 'assign' && write.target === count && write.value.op === '+','accept increment')
    ref(write.value.left,count)
    increments.set(kind,positive(lit(write.value.right)))
  }
  check(increments.size === 2,'accept coverage')
  return increments
}

function expression(node,binding,failure) {
  if (node?.op === 'lit') {
    const value = lit(node)
    check(typeof value === 'string','string literal')
    return () => value
  }
  check(binding,'unbound expression')
  if (failure) {
    exact(node,['op','fn','args'],'failure expression')
    check(node.op === 'call' && node.fn === 'text','failure text')
    ref(one(node.args),binding)
    return value => FAIL_VALUES.get(value)
  }
  ref(node,binding)
  return value => value
}

function compileRows(items,variants,ends,result) {
  const answers = new Map(), failures = new Map()
  let fallback, timeout, number = 0
  for (const row of list(items,'appeal rows')) {
    const retry = row?.to === '@same'
    exact(row,['n','event','actions','to',...(retry ? ['restart'] : [])],'appeal row')
    check(row.n === ++number && (retry ? row.restart === true : ends.has(row.to)),'destination')
    const e = row.event
    const plan = {to:row.to}
    let binding
    if (e?.kind === 'answer_variant') {
      check(variants.has(e.variant) && !answers.has(e.variant),'answer case')
      const field = variants.get(e.variant)
      exact(e,field ? ['kind','variant','bind'] : ['kind','variant'],'answer event')
      if (field) {
        exact(e.bind,[field],'answer binding')
        binding = name(e.bind[field])
      }
      answers.set(e.variant,plan)
    } else if (e?.kind === 'failure' && own(e,'reasons')) {
      exact(e,['kind','reasons'],'failure filter')
      for (const code of list(e.reasons,'reasons',false)) {
        check(!fallback && FAIL_CASES.has(code) && !failures.has(code),'failure order')
        failures.set(code,plan)
      }
    } else if (e?.kind === 'failure') {
      exact(e,['kind','bind'],'failure event')
      check(!fallback,'duplicate fallback')
      binding = name(e.bind)
      fallback = plan
    } else {
      exact(e,['kind'],'timeout')
      check(e.kind === 'timeout' && !timeout && !retry,'timeout')
      timeout = plan
    }
    plan.actions = list(row.actions,'actions',false).map(action => {
      const evaluate = node => expression(node,binding,e.kind === 'failure')
      if (action?.do === 'assign') {
        exact(action,['do','target','value'],'assignment')
        check(action.target === result,'assignment target')
        const value = evaluate(action.value)
        return ctx => { ctx.data[action.target] = value(ctx.binding) }
      }
      const params = own(action ?? {},'params')
      exact(action,params ? ['do','code','params'] : ['do','code'],'journal')
      check(action.do === 'journal','action')
      const code = name(action.code)
      const entries = params ? [...index(action.params,'parameters',['name','value'])]
        .map(([key,param])=>[name(key),evaluate(param.value)]) : []
      return ctx => ctx.journal.push({code,params:Object.fromEntries(
        entries.map(([key,get])=>[key,get(ctx.binding)]))})
    })
  }
  check(answers.size === variants.size && fallback && timeout,'row coverage')
  return {answers,failures,fallback,timeout}
}

function compile(tree) {
  exact(tree,['kind','alula_version','machine','revision','title','types','data','parties','initial','states','ends'],'root')
  check(tree.kind === 'machine' && tree.alula_version === '0.38' && tree.revision === 1,'version')
  name(tree.machine)
  text(tree.title,'title')
  exact(tree.types,['variants'],'types')
  const type = one(tree.types.variants)
  exact(type,['name','cases'],'variant type')
  const variants = new Map()
  for (const [key,item] of index(type.cases,'cases',null)) {
    const payload = own(item,'fields')
    exact(item,payload ? ['name','fields'] : ['name'],'case')
    let field
    if (payload) {
      const f = one(item.fields)
      exact(f,['name','type'],'case field')
      check(f.type === 'str','field type')
      field = name(f.name)
    }
    variants.set(name(key),field)
  }
  const party = one(tree.parties)
  exact(party,['kind','name','id','result','counter'],'party')
  check(party.kind === 'agent' && name(party.name) === party.id &&
    party.result === name(type.name),'agent')
  name(party.counter)
  let count, result
  for (const [key,item] of index(tree.data,'data',null)) {
    const monotonic = item.type === 'int>=0'
    exact(item,['name','type','initial',...(monotonic ? ['monotonic'] : [])],'data')
    exact(item.initial,['expr'],'initial value')
    const value = lit(item.initial.expr)
    if (monotonic) {
      check(!count && item.monotonic === true && value === 0,'counter')
      count = name(key)
    } else {
      check(!result && item.type === 'str' && value === '','result')
      result = name(key)
    }
  }
  check(count && result,'data fields')
  const states = index(tree.states,'states',null)
  for (const key of states.keys()) name(key)
  const ask = states.get(tree.initial)
  exact(ask,['name','kind','reads','party','silence','inputs','accept','rows'],'appeal')
  check(ask.kind === 'appeal' && ask.party === party.name && one(ask.reads) === count,'appeal')
  const silence = positive(lit(ask.silence))
  const inputs = new Map()
  for (const item of list(ask.inputs,'inputs',false)) {
    exact(item,['field','value','reads'],'request input')
    check(item.reads === 'party' && !inputs.has(item.field),'request field')
    if (item.value?.op === 'lit') {
      const value = lit(item.value)
      check(typeof value === 'string','request literal')
      inputs.set(name(item.field),()=>value)
    } else {
      const key = ref(item.value,count)
      inputs.set(name(item.field),data=>data[key])
    }
  }
  const ends = compileEnds(tree,states,result)
  const rows = compileRows(ask.rows,variants,ends,result)
  return {identity:canonical(tree),start:ask.name,party:party.id,count,result,variants,
    increments:compileAccept(ask.accept,count),inputs,silence,ends,...rows}
}

function record(value,keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k=>own(value,k))
}

function select(plan,event) {
  if (event.kind === 'timeout') return [plan.timeout]
  if (event.kind === 'failure') return [plan.failures.get(event.code) ?? plan.fallback,event.code]
  const input = event.input
  if (!record(input,['case','fields']) || !plan.variants.has(input.case)) return []
  const field = plan.variants.get(input.case)
  if (!record(input.fields,field ? [field] : [])) return []
  if (field && typeof input.fields[field] !== 'string') return []
  return [plan.answers.get(input.case),field ? input.fields[field] : undefined]
}

function instance(plan,startAt,point) {
  check(Number.isSafeInteger(startAt) && startAt >= 0,'start time')
  const history = [], sent = [], cancelled = []
  const inbox = [], outgoing = [], recoveries = []
  let attempts = 0, split = false
  let now = startAt, timed = false, multiple = false
  let state = plan.start, data = {[plan.count]:0,[plan.result]:''}, pending = null, journal = []
  function snapshot() {
    return {state,data:{...data},outcome:plan.ends.get(state)?.(data) ?? 'none',
      journal:dataOnlyCopy(journal),open:pending ? [pending.id] : [],sent:[...sent],
      cancelled:[...cancelled],queue:[...outgoing.map(item=>item.op+' '+item.id),...inbox.map(event=>'in '+event.name)]}
  }
  function request(next) {
    const deadline = now + plan.silence
    check(Number.isSafeInteger(deadline),'deadline')
    return {id:plan.party+'-'+(attempts+1),deadline,
      input:Object.fromEntries([...plan.inputs].map(([key,get])=>[key,get(next)]))}
  }
  function enqueue(next) {
    attempts++
    outgoing.push({op:'send',id:next.id})
  }
  // These are simulated receipts. No external service is contacted.
  function flush() {
    const cancellations = new Set(outgoing.filter(item=>item.op === 'cancel').map(item=>item.id))
    for (const {op,id} of outgoing) {
      if (op === 'cancel') cancelled.push(id)
      else if (!cancellations.has(id)) sent.push(id)
    }
    outgoing.length = 0
  }
  function validate(event) {
    const kind = event?.kind
    check(['answer','failure','timeout'].includes(kind),'event kind')
    exact(event,['kind','name','request',...(kind === 'answer' ? ['input'] : kind === 'failure' ? ['code'] : [])],'event')
    check(event.name === kind && (kind !== 'failure' || FAIL_CASES.has(event.code)),'event name or code')
    text(event.request,'request')
  }
  function consume(event) {
    const kind = event.kind
    const [row,binding] = select(plan,event)
    const ctx = {data:{...data},journal:[],binding}
    if (row) {
      const step = plan.increments.get(kind)
      if (step) {
        ctx.data[plan.count] += step
        check(Number.isSafeInteger(ctx.data[plan.count]),'counter overflow')
      }
      for (const action of row.actions) action(ctx)
    } else {
      ctx.journal.push({code:'event_malformed',params:{name:event.name}})
    }
    const next = row?.to === '@same' ? request(ctx.data) : null
    if (kind === 'timeout') outgoing.push({op:'cancel',id:pending.id})
    if (next) enqueue(next)
    else if (row) state = row.to
    pending = next
    data = ctx.data
    journal = ctx.journal
  }
  function receive(event) {
    if (!history.length) {
      exact(event,['kind'],'start')
      check(event.kind === 'start','start')
      pending = request(data)
      enqueue(pending)
    } else {
      validate(event)
      if (event.request !== pending?.id) {
        journal = []
        return false
      }
      consume(event)
    }
    return true
  }
  function apply(event,allowClock) {
    check(history.length < 4096,'history limit')
    if (allowClock && event?.kind === 'accept') {
      exact(event,['kind','event'],'accept')
      if (!receive(event.event)) return
      split = true
    } else if (allowClock && event?.kind === 'dispatch') {
      exact(event,['kind'],'dispatch')
      check(history.length > 0,'start required')
      journal = []
      if (!outgoing.length) return
      flush()
    } else if (!history.length) {
      receive(event)
      flush()
    } else if (allowClock && event?.kind === 'advance') {
      exact(event,['kind','ms'],'advance')
      check(Number.isSafeInteger(event.ms) && event.ms >= 0 &&
        Number.isSafeInteger(now + event.ms),'clock range')
      journal = []
      if (!event.ms) return
      now += event.ms
      timed = true
    } else if (allowClock && event?.kind === 'deliver') {
      exact(event,['kind','event'],'delivery')
      validate(event.event)
      check(event.event.request === pending?.id && event.event.kind !== 'timeout','delivery target')
      inbox.push(event.event)
      multiple ||= inbox.length > 1
      journal = []
      timed = true
    } else if (allowClock && event?.kind === 'pump') {
      exact(event,['kind'],'pump')
      // Only replies to the active request may enter. Consuming one
      // closes that ID, so at most one row can fire in this quantum.
      // Keep the batch intact until all fallible actions have succeeded.
      const batch = inbox.slice(0,quantum)
      const reply = batch.find(item=>item.request === pending?.id)
      if (reply) {
        // A delivered reply cannot be a timeout, so it cannot cancel
        // earlier sends. Stage its actions before publishing receipts.
        consume(reply)
        flush()
      } else {
        const due = pending && pending.deadline <= now
        journal = []
        if (!batch.length && !outgoing.length && !due) return
        flush()
        if (due) {
          consume({kind:'timeout',name:'timeout',request:pending.id})
          flush()
        }
      }
      inbox.splice(0,batch.length)
      timed = true
    } else {
      if (!receive(event) && !outgoing.length) return
      flush()
    }
    history.push(event)
  }
  function step(event,clock) {
    dataOnlyCopy({history:[event]})
    apply(event,clock)
    return snapshot()
  }
  // The replay log may require a multi-entry inbox even after it drains.
  function version() {
    if (split) return dispatchProfile
    return multiple ? inboxProfile : timed ? clockProfile : profile
  }
  function durable() {
    const {journal:omitted,...view} = snapshot()
    return {...view,pending:dataOnlyCopy(pending),...(timed ? {now,inbox:dataOnlyCopy(multiple ? inbox : inbox[0] ?? null)} : {})}
  }
  // The native restart reconstructs sends only for open requests.
  // Remember pruning boundaries for later replay without spending a
  // history slot or restoring an obsolete send on a subsequent dispatch.
  function recover() {
    const keep = outgoing.filter(item=>item.op === 'cancel' || item.id === pending?.id)
    if (keep.length === outgoing.length) return false
    outgoing.splice(0,outgoing.length,...keep)
    recoveries.push(history.length)
    return true
  }
  // Rebuild private request state without sending anything. The saved view
  // catches inconsistent edits. Authenticity remains a host responsibility.
  if (point) {
    const events = list(point.history,'history')
    check(events.length <= 4096,'history limit')
    const marks = point.profile === dispatchProfile ? list(point.recoveries,'recoveries') : []
    for (const event of events) {
      apply(event,point.profile !== profile)
      if (marks[recoveries.length] === history.length) check(recover(),'invalid recovery')
    }
    check(marks.length === recoveries.length,'recovery boundaries')
    check(version() === point.profile,'checkpoint profile')
    journal = []
    check(canonical(point.view) === canonical(durable()),'checkpoint view')
    recover()
  }
  return Object.freeze({
    snapshot,
    pending:()=>dataOnlyCopy(pending),
    accept:value => step({kind:'accept',event:dataOnlyCopy(value)},true),
    dispatch:() => step({kind:'dispatch'},true),
    feed:value => step(dataOnlyCopy(value),false),
    advance:ms => step({kind:'advance',ms},true),
    deliver:value => step({kind:'deliver',event:dataOnlyCopy(value)},true),
    pump:() => step({kind:'pump'},true),
    checkpoint:()=>({profile:version(),tree:plan.identity,startAt,history:dataOnlyCopy(history),view:durable(),
      ...(split ? {recoveries:[...recoveries]} : {})})
  })
}

export function loadVariants(tree) {
  const plan = compile(dataOnlyCopy(tree))
  return Object.freeze({profile,
    create(options={}) {
      const opts = dataOnlyCopy(options)
      exact(opts,own(opts ?? {},'startAt') ? ['startAt'] : [],'options')
      return instance(plan,own(opts,'startAt') ? opts.startAt : 0)
    },
    restore(value) {
      const point = dataOnlyCopy(value)
      exact(point,['profile','tree','startAt','history','view',
        ...(point?.profile === dispatchProfile ? ['recoveries'] : [])],'checkpoint')
      check([profile,clockProfile,inboxProfile,dispatchProfile].includes(point.profile) && point.tree === plan.identity,'checkpoint identity')
      return instance(plan,point.startAt,point)
    }
  })
}
