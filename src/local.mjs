// Compiled 0.38, local signals only. No host capabilities or external effects.
import {canonical, dataOnlyCopy, describeMachine, exact, index, list, requireShape as check, text} from './shape.mjs'
import {readTypes} from './types.mjs'
import {values} from './local-values.mjs'

const profile = 'alula/local/1'
const optional = (node,key) => Object.hasOwn(node,key) ? [key] : []

// Only a signal may start a new chain. Prove that all automatic paths
// terminate, including paths not taken by the initial data.
function checkGraph(initial,states,edges) {
  check(states.get(initial)?.kind === 'appeal','initial appeal')
  const reached = new Set([initial])
  const incoming = new Map()
  for (const name of reached) {
    for (const to of edges.get(name) ?? []) {
      reached.add(to)
      if (states.get(name).kind === 'fork' && states.get(to).kind === 'fork')
        incoming.set(to,(incoming.get(to) ?? 0)+1)
    }
  }
  check(reached.size === states.size,'unreachable state')
  const pending = [...states.keys()].filter(name => states.get(name).kind === 'fork' && !incoming.has(name))
  for (const name of pending) {
    for (const to of edges.get(name)) {
      if (!incoming.has(to)) continue
      const left = incoming.get(to)-1
      if (left) incoming.set(to,left)
      else { incoming.delete(to); pending.push(to) }
    }
  }
  check(incoming.size === 0,'automatic cycle')
}

export function loadLocal(source) {
  const tree = dataOnlyCopy(source)
  check(tree && typeof tree === 'object','local tree')
  exact(tree,['kind','alula_version','machine','revision','title',...optional(tree,'types'),
    'data','parties','initial','states','ends'],'local root')
  check(tree.kind === 'machine' && tree.alula_version === '0.38','local version')
  text(tree.machine,'machine')
  check(tree.revision > 0 && Number.isSafeInteger(tree.revision) && typeof tree.title === 'string','header')
  const codec = values(Object.hasOwn(tree,'types') ? readTypes(tree.types) : new Map())
  const data = list(tree.data,'data').length ? index(tree.data,'data',['name','type','initial']) : new Map()
  const initial = new Map()
  for (const [name,item] of data) {
    exact(item.initial,['expr'],'initial value')
    const get = codec.compile(item.initial.expr,codec.declared(item.type),new Map(),new Set())
    initial.set(name,get(new Map()))
  }

  const parties = index(tree.parties,'parties',null)
  const ids = new Set(), counters = new Set(), signals = new Map()
  for (const [party,item] of parties) {
    const human = item.kind === 'human'
    exact(item,['name','kind','id','signals',...(human?['counter']:[])],'party')
    check((human || item.kind === 'free_input') && !ids.has(text(item.id,'party id')),'party kind or id')
    ids.add(item.id)
    if (human) {
      check(!data.has(text(item.counter,'counter')) && !counters.has(item.counter),'counter collision')
      counters.add(item.counter)
    }
    for (const [name,signal] of index(item.signals,'signals',null)) {
      exact(signal,['name',...optional(signal,'fields')],'signal')
      check(!signals.has(name),'ambiguous signal')
      const fields = Object.hasOwn(signal,'fields') ? index(signal.fields,'fields',['name','type']) : new Map()
      for (const field of fields.values()) codec.declared(field.type)
      signals.set(name,{party,fields})
    }
  }

  const states = index(tree.states,'states',null)
  const edges = new Map(), appeals = new Map(), forks = new Map(), answers = new Map()
  const readsByState = new Map()
  for (const [name,state] of states) {
    check(!name.startsWith('@'),'reserved state')
    const reads = new Set()
    readsByState.set(name,reads)
    if (state.kind === 'end') {
      exact(state,['kind','name','reads'],'end')
      continue
    }
    const fork = state.kind === 'fork'
    exact(state,['kind','name','reads','rows',...(fork?[]:['party'])],'local state')
    check(fork || (state.kind === 'appeal' && parties.has(state.party)),'local state kind')
    const rows = list(state.rows,'rows',false)
    const targets = new Set(), cases = [], events = new Map()
    edges.set(name,targets)
    for (const [i,row] of rows.entries()) {
      check(row && row.n === i+1,'row number')
      const last = i === rows.length-1
      const fields = ['n','event','to',...optional(row,'actions')]
      const scope = new Map(data), bindings = new Map()
      let guard
      if (fork) {
        exact(row,[...fields,last?'else':'cond'],'fork row')
        exact(row.event,['kind'],'fork event')
        check(row.event.kind === 'now' && (!last || row.else === true),'fork default')
        guard = last ? () => true : codec.compile(row.cond,'bool',scope,reads)
      } else {
        exact(row,fields,'appeal row')
        const event = row.event
        check(event?.kind === 'signal' && !events.has(event.name),'signal row')
        const signal = signals.get(event.name)
        check(signal?.party === state.party,'signal party')
        exact(event,['kind','name',...(signal.fields.size?['bind']:[])],'signal event')
        if (signal.fields.size) exact(event.bind,[...signal.fields.keys()],'bindings')
        for (const [field,{type}] of signal.fields) {
          const key = text(event.bind[field],'binding')
          check(!scope.has(key) && !counters.has(key),'binding collision')
          scope.set(key,{type,bound:true})
          bindings.set(key,field)
        }
      }
      const to = !fork && row.to === '@same' ? name : row.to
      check(states.has(to),'target')
      targets.add(to)
      const actions = Object.hasOwn(row,'actions') ? list(row.actions,'actions',false) : []
      const assignments = actions.map(action => {
        exact(action,['do','target','value'],'action')
        const key = action.target
        check(action.do === 'assign' && data.has(key),'assignment target')
        const get = codec.compile(action.value,data.get(key).type,scope,reads)
        return env => env.set(key,get(env))
      })
      const compiled = {n:row.n,to,guard,assignments,bindings}
      if (fork) cases.push(compiled)
      else events.set(row.event.name,compiled)
    }
    if (fork) forks.set(name,cases)
    else appeals.set(name,events)
  }

  exact(tree.ends,['result','rows'],'ends')
  const result = codec.declared(tree.ends.result)
  for (const row of list(tree.ends.rows,'answers',false)) {
    exact(row,['state','n','when','answer'],'answer row')
    check(states.get(row.state)?.kind === 'end' && row.n === 1 && !answers.has(row.state),'answer state')
    exact(row.when,['op','value'],'answer condition')
    exact(row.answer,['kind','value'],'answer')
    check(row.when.op === 'lit' && row.when.value === true && row.answer.kind === 'answer','answer kind')
    check(row.answer.value?.op !== 'list' || row.answer.value.items?.length,'untyped empty answer')
    answers.set(row.state,codec.compile(row.answer.value,result,data,readsByState.get(row.state)))
  }
  for (const [name,state] of states) {
    check(state.kind !== 'end' || answers.has(name),'missing answer')
    const reads = readsByState.get(name)
    for (const key of list(state.reads,'reads')) check(reads.delete(key),'unexpected read')
    check(!reads.size,'missing read')
  }
  checkGraph(tree.initial,states,edges)
  const identity = canonical(tree)
  const description = describeMachine(tree,profile,tree.data)
  function decode(fields,record) {
    exact(record,[...fields.keys()],'field set')
    return new Map([...fields].map(([key,{type}])=>[key,codec.decode(type,record[key])]))
  }
  function open(state,env) {
    function record() {
      return Object.fromEntries([...data].map(([key,{type}])=>[key,codec.encode(type,env.get(key))]))
    }
    const answerAt = (cursor,values) => answers.has(cursor)
      ? answers.get(cursor)(values) : null
    let answer = answerAt(state,env)
    function snapshot() {
      return {state,data:record(),answer:answer === null ? null : codec.encode(result,answer)}
    }
    function transition(signal,fields={}) {
      check(signals.has(signal),'unknown signal')
      const input = decode(signals.get(signal).fields,dataOnlyCopy(fields))
      const from = state, path = []
      let row = appeals.get(state)?.get(signal)
      if (row) {
        const next = new Map(env)
        let cursor = state
        while (row) {
          path.push({state:cursor,row:row.n})
          for (const [key,field] of row.bindings) next.set(key,input.get(field))
          for (const assign of row.assignments) assign(next)
          for (const key of row.bindings.keys()) next.delete(key)
          cursor = row.to
          row = forks.get(cursor)?.find(item => item.guard(next))
        }
        // Answer evaluation can fail. Commit only after the entire chain succeeds.
        answer = answerAt(cursor,next)
        env = next
        state = cursor
      }
      return {status:path.length?'applied':'ignored',from,path,snapshot:snapshot()}
    }
    return {snapshot,transition,checkpoint:()=>({profile,tree:identity,state,data:record()})}
  }
  function resume(saved) {
    const copy = dataOnlyCopy(saved)
    exact(copy,['profile','tree','state','data'],'local checkpoint')
    check(copy.profile === profile && copy.tree === identity,'checkpoint identity')
    check(appeals.has(copy.state) || answers.has(copy.state),'checkpoint state')
    return open(copy.state,decode(data,copy.data))
  }
  return Object.freeze({create:()=>open(tree.initial,new Map(initial)),resume,describe:()=>description})
}
