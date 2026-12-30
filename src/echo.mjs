import {canonical, dataOnlyCopy, exact, index, list, text, requireShape as check} from './shape.mjs'

const profile = 'alula/echo/1'
function one(items) {
  check(list(items,'single entry').length === 1,'single entry')
  return items[0]
}
function literal(expr) {
  exact(expr,['op','value'],'literal')
  check(expr.op === 'lit','literal')
  return expr.value
}
function reference(expr, name) {
  exact(expr,['op','name'],'reference')
  check(expr.op === 'name' && expr.name === name,'reference')
  return expr.name
}
function identifier(name) {
  check(typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name),'identifier')
  return name
}

// Roles are inferred from the three declarations. Only the signal loop
// writes the string and monotonic counter, only the terminal row sets the tag.
function declarations(items) {
  const fields = index(items,'data',null)
  const roles = new Map()
  const initial = {}
  for (const [name,field] of fields) {
    identifier(name)
    const counter = field.type === 'int>=0'
    exact(field,['name','type','initial',...(counter ? ['monotonic'] : [])],'field')
    exact(field.initial,['expr'],'initializer')
    const value = literal(field.initial.expr)
    check(!roles.has(field.type) && (counter ? field.monotonic === true && value === 0 :
      ['str','"" | "closed"'].includes(field.type) && value === ''),'field type')
    roles.set(field.type,name)
    Object.defineProperty(initial,name,{value,enumerable:true})
  }
  check(fields.size === 3,'data roles')
  return {initial,count:roles.get('int>=0'),last:roles.get('str'),tag:roles.get('"" | "closed"')}
}

function compileRow(row, signal, data, end) {
  const loop = Object.hasOwn(signal,'fields')
  exact(signal,loop ? ['name','fields'] : ['name'],'signal')
  exact(row.event,loop ? ['kind','name','bind'] : ['kind','name'],'event')
  check(row.to === (loop ? '@same' : end),'transition')
  let binding
  if (loop) {
    const field = one(signal.fields)
    exact(field,['name','type'],'signal field')
    identifier(field.name)
    check(field.type === 'str','signal type')
    exact(row.event.bind,[field.name],'binding')
    binding = identifier(row.event.bind[field.name])
    check(!Object.hasOwn(data.initial,binding),'shadowed binding')
  }
  const seen = new Set()
  let increment
  const actions = list(row.actions,'actions').map(action => {
    check(!seen.has(action?.do),'duplicate action')
    seen.add(action?.do)
    if (action?.do === 'journal') {
      exact(action,loop ? ['do','code','params'] : ['do','code'],'journal')
      const code = identifier(action.code)
      if (!loop) return ctx => ctx.journal.push({code,params:{}})
      const param = one(action.params)
      exact(param,['name','value'],'journal parameter')
      const key = identifier(param.name)
      const source = reference(param.value,binding)
      return ctx => ctx.journal.push({code,params:{[key]:ctx.locals[source]}})
    }
    exact(action,['do','target','value'],'write')
    const {target,value} = action
    if (action.do === 'add') {
      increment = literal(value)
      check(loop && target === data.count && Number.isSafeInteger(increment) && increment > 0,'add')
      return ctx => {
        const next = ctx.data[target] + increment
        check(Number.isSafeInteger(next),'count overflow')
        ctx.data[target] = next
      }
    }
    check(action.do === 'assign' && target === (loop ? data.last : data.tag),'assign')
    if (loop) {
      const source = reference(value,binding)
      return ctx => { ctx.data[target] = ctx.locals[source] }
    }
    const tag = literal(value)
    check(tag === 'closed','terminal tag')
    return ctx => { ctx.data[target] = tag }
  })
  check(actions.length === (loop ? 3 : 2),'incomplete actions')
  return {binding,increment,actions,to:row.to}
}

function compile(tree) {
  exact(tree,['kind','alula_version','machine','revision','title','data','parties','initial','states','ends'],'root')
  check(tree.kind === 'machine' && tree.alula_version === '0.38' && tree.revision === 1,'version')
  identifier(tree.machine)
  text(tree.title,'title')
  const data = declarations(tree.data)
  const party = one(tree.parties)
  exact(party,['name','id','kind','signals'],'party')
  check(party.kind === 'free_input' && party.id === identifier(party.name),'free input')
  const signals = index(party.signals,'signals',null)
  const states = index(tree.states,'states',null)
  for (const name of states.keys()) identifier(name)
  for (const name of signals.keys()) identifier(name)
  const start = states.get(tree.initial)
  exact(start,['name','kind','reads','party','rows'],'appeal')
  check(start.kind === 'appeal' && start.party === party.name && !list(start.reads,'reads').length,'appeal')
  exact(tree.ends,['result','rows'],'ends')
  const result = one(tree.ends.rows)
  exact(result,['state','n','when','answer'],'end row')
  const end = states.get(result.state)
  exact(end,['name','kind','reads'],'end')
  check(states.size === 2 && end.kind === 'end' && one(end.reads) === data.count,'end reads')
  check(tree.ends.result === 'int' && result.n === 1 && literal(result.when) === true,'end condition')
  exact(result.answer,['kind','value'],'answer')
  check(result.answer.kind === 'answer','answer')
  const answer = reference(result.answer.value,data.count)
  const rows = new Map()
  let stride
  for (const row of list(start.rows,'rows')) {
    exact(row,['n','event','actions','to'],'row')
    const name = row.event?.name
    check(row.n === rows.size+1 && row.event?.kind === 'signal' &&
      signals.has(name) && !rows.has(name),'signal row')
    const entry = compileRow(row,signals.get(name),data,end.name)
    if (entry.binding) {
      check(stride === undefined,'multiple loops')
      stride = entry.increment
    }
    rows.set(name,entry)
  }
  check(rows.size === 2 && signals.size === 2 && stride !== undefined,'signal pair')
  return {...data,rows,stride,answer,start:start.name,end:end.name,identity:canonical(tree)}
}

function restore(plan,value) {
  const point = dataOnlyCopy(value)
  exact(point,['profile','tree','started','state','data'],'checkpoint')
  check(point.profile === profile && point.tree === plan.identity,'identity')
  const {started,state,data} = point
  exact(data,Object.keys(plan.initial),'checkpoint data')
  const count = data[plan.count]
  check(typeof started === 'boolean' && (state === plan.start || state === plan.end) &&
    (started || (state === plan.start && count === 0)),'lifecycle')
  check(Number.isSafeInteger(count) && count >= 0 && count % plan.stride === 0 &&
    typeof data[plan.last] === 'string' && (count !== 0 || data[plan.last] === '') &&
    data[plan.tag] === (state === plan.end ? 'closed' : ''),'checkpoint values')
  return instance(plan,started,state,data)
}

function instance(plan,started,state,data) {
  let journal = []
  function snapshot() {
    return {state,data:{...data},outcome:state === plan.end ? 'answer:'+data[plan.answer] : 'none',
      journal:dataOnlyCopy(journal),open:[],sent:[],queue:[]}
  }
  function checkpoint() {
    return {profile,tree:plan.identity,started,state,data:{...data}}
  }
  function feed(value) {
    const event = dataOnlyCopy(value)
    if (!started) {
      exact(event,['kind'],'start')
      check(event.kind === 'start','start')
      started = true
      journal = [{code:'event_unknown',params:{name:'start'}}]
      return snapshot()
    }
    const row = plan.rows.get(event?.name)
    check(row && event.kind === 'signal','signal')
    exact(event,row.binding ? ['kind','name','input'] : ['kind','name'],'signal')
    check(!row.binding || typeof event.input === 'string','payload')
    if (state === plan.end) {
      journal = [{code:'event_ignored',params:{event:event.name,state}}]
    } else {
      // Publish neither writes nor journal entries if any action fails.
      const ctx = {data:{...data},journal:[],locals:row.binding ? {[row.binding]:event.input} : {}}
      for (const action of row.actions) action(ctx)
      data = ctx.data
      journal = ctx.journal
      if (row.to !== '@same') state = row.to
    }
    return snapshot()
  }
  return Object.freeze({feed,snapshot,checkpoint})
}

export function loadEcho(tree) {
  const plan = compile(dataOnlyCopy(tree))
  return Object.freeze({profile,restore:value => restore(plan,value),
    create:() => instance(plan,false,plan.start,{...plan.initial})})
}
