// Chat profile, part 1: the checked tree. Appeal states with requests to an agent
// party, idle terms, common events, journal, assignment and cancel actions, and ends.
// The plan keeps names and primitives only: no node of the source tree survives.
import {canonical, dataOnlyCopy, exact, index, list, requireShape as check, text, Unsupported} from './shape.mjs'
import {makeCodec} from './chat-data.mjs'

export const profile = 'alula/chat/1'
export const own = Object.hasOwn
export const optional = (node, ...keys) => keys.filter(key => own(node, key))

// The language enumeration FailCode: a case and its journal value.
export const FAIL_CODES = Object.freeze([
  ['NoResult','no_result'],['ModelRefused','model_refused'],['ConnectionLost','connection_lost'],
  ['FormNotFixed','form_not_fixed'],['Timeout','timeout'],['StoppedByHuman','stopped_by_human'],
  ['CeilingReached','ceiling_reached'],['Cancelled','cancelled'],['MaxTokens','max_tokens'],
  ['MaxTurnRequests','max_turn_requests']])
export const FAIL_CASES = new Set(FAIL_CODES.map(([name]) => name))
export const FAIL_VALUES = new Map(FAIL_CODES)

// A fault of the machine at run time: the tree is valid, a value does not fit.
export class ChatFault extends Error {
  constructor(detail) {
    super('Alula machine fault: ' + detail)
    this.name = 'ChatFault'
  }
}

export function compileChat(source) {
  const tree = dataOnlyCopy(source)
  check(tree && typeof tree === 'object', 'chat tree')
  exact(tree, ['kind','alula_version','machine','revision','title','types','constants','data','parties',
    'signals','includes','initial','common_events','states','ends'], 'chat root')
  check(tree.kind === 'machine' && tree.alula_version === '0.38', 'chat kind and version')
  text(tree.machine, 'machine')
  check(Number.isSafeInteger(tree.revision) && tree.revision >= 1 && typeof tree.title === 'string', 'chat header')
  const codec = makeCodec(tree.types)
  // Data and constants share one scope of names.
  const scope = new Map()
  function declare(name, type) {
    check(!scope.has(text(name, 'name')) && name !== 'state', 'duplicate or reserved name ' + name)
    scope.set(name, type)
  }

  const constants = new Map()
  for (const node of list(tree.constants, 'constants')) {
    exact(node, ['name','type','value'], 'constant')
    check(node.value?.op === 'lit', 'constant literal')
    declare(node.name, node.type)
    constants.set(node.name, codec.decode(node.type, node.value.value))
  }
  // Engine data (`open_requests`) is written by the engine alone; rows only read it.
  const data = new Map()
  for (const [name, node] of index(tree.data, 'data', null)) {
    text(node?.name, 'datum name')
    const engine = own(node, 'engine')
    exact(node, ['name','type','initial',...(engine ? ['engine'] : [])], 'datum')
    check(!engine || (node.engine === true && node.name === 'open_requests' && node.type === '[]str'), 'engine datum ' + node.name)
    exact(node.initial, ['expr'], 'datum initial')
    declare(node.name, node.type)
    data.set(node.name, {type:node.type, initial:node.initial.expr, engine})
  }
  check(data.has('open_requests'), 'open_requests datum')

  // Parties of the profile: free input waits for a word, an agent answers a request.
  // Parties of the tree and their fields, kept apart: the tree is not changed.
  const parties = new Map(), partyInfo = new Map(), ids = new Set()
  for (const [name, party] of index(tree.parties, 'parties', null)) {
    const agent = party.kind === 'agent'
    check(agent || party.kind === 'free_input', 'party kind')
    exact(party, ['name','kind','id',...(agent ? ['result','counter','progress'] : ['signals']),
      ...optional(party, ...(agent ? ['signals'] : []))], 'party')
    check(!ids.has(text(party.id, 'party id')), 'party id')
    ids.add(party.id)
    check(list(party.signals ?? [], 'signals').every(signal => {
      exact(signal, ['name','fields'], 'party signal')
      index(signal.fields, 'signal fields', ['name','type'])
      return true
    }), 'party signals')
    const signals = new Map((party.signals ?? []).map(signal => [signal.name, new Map(signal.fields.map(f => [f.name, f.type]))]))
    partyInfo.set(name, {signals, progress: new Map()})
    if (agent) {
      check(typeof party.result === 'string' && !scope.has(text(party.counter, 'party counter')), 'agent party')
      for (const record of list(party.progress, 'progress', false)) {
        exact(record, ['name','fields'], 'progress type')
        partyInfo.get(name).progress.set(text(record.name, 'progress name'), new Map(record.fields.map(f => [f.name, f.type])))
      }
    }
    parties.set(name, party)
  }
  const machineSignals = new Map()
  for (const signal of list(tree.signals, 'signals')) {
    exact(signal, ['name','fields'], 'machine signal')
    machineSignals.set(text(signal.name, 'signal'), new Map(signal.fields.map(f => [f.name, f.type])))
  }
  // An include only names what the tree already carries; the library rows are in the tree.
  for (const include of list(tree.includes, 'includes')) {
    exact(include, ['name','hash','file','heading','brings'], 'include')
    exact(include.brings, ['common_events','signals'], 'include brings')
    check(Number.isSafeInteger(include.brings.common_events) && typeof include.hash === 'string', 'include')
    for (const name of list(include.brings.signals, 'include signals')) check(machineSignals.has(name), 'include signal')
  }

  const expr = compiler(codec, scope, data, constants)
  const states = index(tree.states, 'states', null), plans = new Map(), ends = new Map()
  function checkReads(state, reads) {
    const declared = list(state.reads, 'reads')
    check(declared.length === reads.size && new Set(declared).size === reads.size && declared.every(key => reads.has(key)),
      'reads of ' + state.name)
  }

  // Common events are parsed before the rows of every state; their reads belong to no state.
  const common = list(tree.common_events, 'common_events').map(node => compileRow(node, null, new Set()))

  for (const [name, state] of states) {
    check(!name.startsWith('@'), 'reserved state')
    if (state.kind === 'end') {
      exact(state, ['name','kind','reads'], 'end')
      continue
    }
    check(state.kind === 'appeal', 'state kind ' + state.kind)
    const party = parties.get(state.party)
    check(party !== undefined, 'appeal party')
    const agent = party.kind === 'agent'
    exact(state, ['name','kind','reads','party','rows',...optional(state, 'silence', 'inputs')], 'appeal')
    check(agent || (!own(state, 'silence') && !own(state, 'inputs')), 'free input request')
    const reads = new Set()
    const rows = list(state.rows, 'rows', false)
    const compiled = rows.map((node, i) => {
      check(node?.n === i + 1, 'row number')
      return compileRow(node, name, reads, party)
    })
    const keys = new Set(compiled.map(row => row.key))
    check(keys.size === compiled.length, 'duplicate row')
    for (const row of compiled) {
      if (row.kind === 'signal') check(partyInfo.get(state.party).signals.has(row.name) || machineSignals.has(row.name), 'signal party')
      else check(agent, 'free input rows')
      if (row.kind === 'progress') check(partyInfo.get(state.party).progress.has(row.name), 'progress type')
    }
    const plan = {kind:'appeal', party, rows:compiled, silence:null, inputs:[]}
    if (agent && own(state, 'silence')) plan.silence = expr(state.silence, new Map(), '?int>=0', reads)
    if (agent && own(state, 'inputs')) {
      const fields = new Set()
      for (const input of list(state.inputs, 'request inputs', false)) {
        exact(input, ['field','value','reads'], 'request input')
        check(!fields.has(text(input.field, 'request field')) && input.reads === 'party', 'request input')
        fields.add(input.field)
        plan.inputs.push([input.field, expr(input.value, new Map(), null, reads)])
      }
    }
    checkReads(state, reads)
    plans.set(name, plan)
  }

  exact(tree.ends, ['result','rows'], 'ends')
  text(tree.ends.result, 'result')
  for (const node of list(tree.ends.rows, 'ends rows', false)) {
    exact(node, ['state','n','when','answer'], 'ends row')
    check(states.get(node.state)?.kind === 'end' && node.n === 1 && !ends.has(node.state), 'ends row state')
    exact(node.when, ['op','value'], 'ends when')
    check(node.when.op === 'lit' && node.when.value === true, 'ends when')
    const reads = new Set()
    if (node.answer?.kind === 'answer') {
      exact(node.answer, ['kind','value'], 'ends answer')
      ends.set(node.state, {kind:'answer', result:tree.ends.result, get:expr(node.answer.value, new Map(), tree.ends.result, reads)})
    } else {
      exact(node.answer, ['kind','code','text'], 'ends answer')
      check(node.answer.kind === 'refusal', 'ends answer kind')
      ends.set(node.state, {kind:'refusal', code:expr(node.answer.code, new Map(), 'FailCode', reads), text:expr(node.answer.text, new Map(), 'str', reads)})
    }
    checkReads(states.get(node.state), reads)
  }
  for (const [name, state] of states) check(state.kind !== 'end' || ends.has(name), 'missing end ' + name)
  const initial = text(tree.initial, 'initial state')
  check(plans.has(initial) && plans.get(initial).party.kind === 'free_input', 'initial free input')
  return Object.freeze({profile, identity:canonical(tree), machine:tree.machine, initial, data, constants,
    parties, partyInfo, machineSignals, plans, common, ends, codec})

  // One row of a state (`state` is its name) or of the common events (`state` is null).
  function compileRow(node, state, reads, party) {
    const common = state === null
    exact(node, ['n','event','to',...optional(node, 'actions', 'cond')], common ? 'common event' : 'appeal row')
    check(common ? own(node, 'cond') : !own(node, 'cond'), 'row condition')
    const event = node.event
    const kind = event?.kind
    check(['signal','progress','answer','failure','timeout'].includes(kind), 'row event kind')
    exact(event, ['kind',...(['signal','progress'].includes(kind) ? ['name'] : []),...optional(event, 'bind')], 'row event')
    let fields = null
    if (kind === 'signal') {
      fields = common ? machineSignals.get(event.name) : (partyInfo.get(party.name).signals.get(event.name) ?? machineSignals.get(event.name))
      check(fields !== undefined, 'signal ' + event.name)
    } else if (kind === 'progress') {
      fields = partyInfo.get(party.name).progress.get(event.name)
      check(fields !== undefined, 'progress type ' + event.name)
    } else {
      check(party.kind === 'agent', 'party event ' + kind)
    }
    // A binding renames a field of the event; the names are local to the row.
    const locals = new Map()
    if (own(event, 'bind')) {
      if (kind === 'signal' || kind === 'progress') {
        exact(event.bind, [...fields.keys()], 'row bindings')
        for (const [field, alias] of Object.entries(event.bind)) locals.set(alias, field)
      } else {
        // `answer(name)` and `failure(name)`: the whole value under one name.
        locals.set(text(event.bind, 'binding'), null)
      }
      for (const alias of locals.keys()) check(!scope.has(alias) && alias !== 'state', 'binding collision ' + alias)
    }
    const to = node.to === '@same' ? null : text(node.to, 'row target')
    check(to === null || states.has(to), 'row target ' + to)
    const actions = own(node, 'actions') ? list(node.actions, 'actions', false).map(a => compileAction(a, locals, reads)) : []
    return {
      key: kind + ' ' + (event.name ?? ''), kind, name:event.name, fields,
      bind: event.bind ?? null,
      guard: common ? expr(node.cond, locals, 'bool', reads) : null,
      actions, to
    }
  }
  function compileAction(node, locals, reads) {
    if (node?.do === 'journal') {
      exact(node, ['do','code',...optional(node, 'params')], 'journal action')
      text(node.code, 'journal code')
      const params = own(node, 'params')
        ? [...index(node.params, 'journal params', ['name','value'])].map(([key, p]) => [key, expr(p.value, locals, 'str', reads)])
        : []
      return (run, ctx) => {
        const values = {}
        for (const [key, get] of params) values[key] = display(get(ctx))
        run.journal.push({code:node.code, params:values})
      }
    }
    if (node?.do === 'cancel_open') {
      exact(node, ['do',...optional(node, 'party')], 'cancel_open action')
      check(!own(node, 'party') || parties.has(node.party), 'cancel_open party')
      return run => run.cancel(node.party)
    }
    exact(node, ['do','target','value'], 'assign action')
    check(node.do === 'assign' && data.has(node.target) && !data.get(node.target).engine, 'assign target ' + node.target)
    const {type} = data.get(node.target)
    const get = expr(node.value, locals, null, reads)
    // The value is checked against the datum and copied; an optional datum wraps a bare value.
    return (run, ctx) => ctx.data.set(node.target, codec.decode(type, fit(type, get(ctx))))
  }
}

// Expressions of the profile: literals, names, FailCode cases, `+`, `==`, `!=`, `text` and `require`.
// A context is {data, state, event}; `event` is a Map of the bound names of the row.
// A value written into an optional datum is `some` of it; `none` stays null.
export function fit(type, value) {
  return type.startsWith('?') && value !== null && (typeof value !== 'object' || !own(value, '$some'))
    ? {$some: value} : value
}

function compiler(codec, scope, data, constants) {
  function compile(node, locals, expected, reads) {
    const bad = detail => { throw new Unsupported('expression ' + detail) }
    if (!node || typeof node !== 'object') bad('shape')
    switch (node.op) {
      case 'lit': {
        exact(node, ['op','value'], 'literal')
        const value = expected ? codec.decode(expected, node.value) : dataOnlyCopy(node.value)
        return () => value
      }
      case 'name': {
        exact(node, ['op','name'], 'name')
        const name = text(node.name, 'name')
        if (locals.has(name)) return ctx => ctx.event.get(name)
        if (scope.has(name)) {
          if (data.has(name)) reads.add(name)
          return constants.has(name) ? () => constants.get(name) : ctx => ctx.data.get(name)
        }
        if (name === 'state') return ctx => ctx.state
        return bad('unknown name ' + name)
      }
      case 'variant': {
        exact(node, ['op','type','name'], 'variant')
        check(node.type === 'FailCode' && FAIL_CASES.has(node.name), 'variant ' + node.name)
        return () => ({$variant:'FailCode', name:node.name})
      }
      case '+': case '==': case '!=': {
        exact(node, ['op','left','right'], 'binary operation')
        const left = compile(node.left, locals, null, reads), right = compile(node.right, locals, null, reads)
        if (node.op === '+') return ctx => add(left(ctx), right(ctx))
        return ctx => same(left(ctx), right(ctx)) === (node.op === '==')
      }
      case 'call': {
        exact(node, ['op','fn','args'], 'call')
        const args = list(node.args, 'call args').map(arg => compile(arg, locals, null, reads))
        check(args.length === 1, 'call arity')
        const unwrap = value => value !== null && typeof value === 'object' && own(value, '$some') ? value.$some : value
        if (node.fn === 'text') return ctx => display(args[0](ctx))
        if (node.fn === 'require') return ctx => {
          const value = args[0](ctx)
          if (value === null) throw new ChatFault('require(none)')
          return unwrap(value)
        }
        return bad('function ' + node.fn)
      }
      default: return bad('op ' + node.op)
    }
  }
  return (node, locals, expected, reads) => compile(node, locals, expected, reads)
}

export function add(left, right) {
  if (typeof left === 'string' && typeof right === 'string') return left + right
  if (Number.isSafeInteger(left) && Number.isSafeInteger(right)) return left + right
  if (Array.isArray(left) && Array.isArray(right)) return [...left, ...right]
  throw new ChatFault('addition of incompatible values')
}
export function same(left, right) {
  if (left === right) return true
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false
  if (left.$variant !== undefined) return left.$variant === right.$variant && left.name === right.name
  if (Array.isArray(left) !== Array.isArray(right)) return false
  const a = Object.keys(left), b = Object.keys(right)
  return a.length === b.length && a.every(key => same(left[key], right[key]))
}
// A journal parameter is text: the value of a FailCode case, a name, a number.
export function display(value) {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value !== null && typeof value === 'object' && own(value, '$some')) return display(value.$some)
  if (value !== null && typeof value === 'object' && value.$variant) return FAIL_VALUES.get(value.name) ?? value.name
  throw new ChatFault('text of a value without a text form')
}
