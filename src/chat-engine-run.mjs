// Chat profile, part 2: one instance. Requests, idle terms, the queue of effects,
// the inbox of the party events, the journal of a step and the restart record.
import {dataOnlyCopy, exact, list, requireShape as check, text, Unsupported} from './shape.mjs'
import {FAIL_CASES, own, profile} from './chat-engine.mjs'

const copy = event => dataOnlyCopy(event)

export function openChat(plan, options = {}) {
  check(options && typeof options === 'object' && !Array.isArray(options) && Object.keys(options).every(key => key === 'startAt'), 'options')
  check(!own(options, 'startAt') || (Number.isSafeInteger(options.startAt) && options.startAt >= 0), 'startAt')
  const data = new Map()
  for (const [key, datum] of plan.data) data.set(key, plan.codec.decode(datum.type, initial(datum.initial)))
  const live = {
    now: own(options, 'startAt') ? options.startAt : 0, state: plan.initial, data, outcome: 'none', journal: [],
    attempts: new Map(), requests: new Map(), queue: [], sent: [], cancelled: [], inbox: []
  }
  return instance(plan, live)
}

export function restoreChat(plan, saved) {
  const record = dataOnlyCopy(saved)
  exact(record, ['profile','tree','state','data','live'], 'chat checkpoint')
  check(record.profile === profile && record.tree === plan.identity, 'checkpoint identity')
  check(plan.plans.has(record.state) || plan.ends.has(record.state), 'checkpoint state')
  const live = record.live
  exact(live, ['now','outcome','attempts','requests','queue','sent','cancelled','inbox'], 'checkpoint live')
  check(Number.isSafeInteger(live.now) && live.now >= 0 && typeof live.outcome === 'string', 'checkpoint clock')
  const data = new Map()
  exact(record.data, [...plan.data.keys()], 'checkpoint data')
  for (const [key, datum] of plan.data) data.set(key, plan.codec.decode(datum.type, record.data[key]))
  const requests = new Map()
  for (const request of list(live.requests, 'checkpoint requests')) {
    exact(request, ['id','party','attempt','home','input','sent','closed','cancelled','deadline','fired'], 'checkpoint request')
    const party = [...plan.parties.values()].find(item => item.id === request.party && item.kind === 'agent')
    check(party && plan.plans.get(request.home)?.party === party && Number.isSafeInteger(request.attempt) && request.attempt >= 1 &&
      Number.isSafeInteger(request.deadline === null ? 0 : request.deadline) &&
      [request.sent, request.closed, request.cancelled, request.fired].every(flag => typeof flag === 'boolean') &&
      request.input && typeof request.input === 'object' && !Array.isArray(request.input), 'checkpoint request')
    check(request.id === request.party + '-' + request.attempt && !requests.has(request.id) &&
      (request.closed || !request.cancelled) && (request.sent || request.closed || !request.cancelled), 'checkpoint request')
    requests.set(request.id, {...request, input: copy(request.input)})
  }
  const attempts = new Map()
  for (const [id, count] of live.attempts) {
    check([...plan.parties.values()].some(party => party.id === id && party.kind === 'agent') &&
      Number.isSafeInteger(count) && count >= 0 && !attempts.has(id), 'checkpoint attempts')
    attempts.set(id, count)
  }
  const counts=new Map()
  for (const request of requests.values()) {
    counts.set(request.party,(counts.get(request.party)??0)+1)
    check((attempts.get(request.party) ?? 0) >= request.attempt, 'checkpoint attempts')
  }
  for (const [party,count] of attempts) check(counts.get(party)===count, 'checkpoint attempt count')
  const open = data.get('open_requests')
  const held = [...requests.values()].filter(request => !request.closed)
  check(held.every(request => request.home === record.state && plan.plans.has(request.home)) &&
    JSON.stringify(open) === JSON.stringify(held.map(request => request.id)), 'checkpoint open requests')
  const known = id => typeof id === 'string' && requests.has(id)
  // A record repeats no identifier: one effect and one receipt per request.
  for (const [items, detail] of [[live.queue.map(effect => effect.op + ' ' + effect.id), 'queue'],
    [live.sent, 'sent'], [live.cancelled, 'cancelled'], [live.requests.map(request => request.id), 'requests']]) {
    check(new Set(items).size === items.length, 'checkpoint ' + detail)
  }
  const effects = list(live.queue, 'checkpoint queue')
  for (const effect of effects) {
    exact(effect, ['op','id'], 'checkpoint effect')
    // A send of a request the record already cancelled stays in the queue: the
    // dispatch skips it and sends the cancel alone.
    check(known(effect.id) && ((effect.op === 'send' && !requests.get(effect.id).sent) ||
      (effect.op === 'cancel' && requests.get(effect.id).cancelled)), 'checkpoint effect')
  }
  // An open request not yet sent keeps exactly one send in the queue: a record
  // that drops it would lose the send, a record that repeats it would send twice.
  for (const request of held) {
    check(live.queue.filter(effect => effect.op === 'send' && effect.id === request.id).length === (request.sent ? 0 : 1),
      'checkpoint pending send')
  }
  // Compare exact identifiers. Joining them would confuse a single ID
  // containing a comma with a pair of different receipts.
  for (const [actual,flag] of [[live.sent,'sent'],
      [[...live.cancelled,...effects.filter(e=>e.op==='cancel').map(e=>e.id)],'cancelled']]) {
    const expected=new Set([...requests.values()].filter(r=>r[flag]).map(r=>r.id))
    check(actual.length===expected.size && actual.every(id=>expected.delete(id)), 'checkpoint receipts')
  }
  const end = plan.ends.get(record.state)
  const context = {data,state:record.state,event:new Map()}
  check(live.outcome === (end ? terminalOutcome(end,context) : 'none'), 'checkpoint outcome')
  // The inbox holds the party events that wait for the pump; a signal is committed at once.
  for (const event of list(live.inbox, 'checkpoint inbox')) check(eventOf(plan, event).kind !== 'signal', 'checkpoint inbox')
  return instance(plan, {
    now: live.now, state: record.state, data, outcome: live.outcome, journal: [],
    attempts, requests, queue: effects.filter(e=>e.op!=='send'||!requests.get(e.id).closed).map(effect => ({...effect})), sent: [...live.sent], cancelled: [...live.cancelled],
    inbox: live.inbox.map(copy)
  })
}

// The wire event is checked and copied before anything changes.
function eventOf(plan, raw) {
  const event = copy(raw)
  check(event && typeof event === 'object', 'event')
  const party = ['progress','answer','failure','timeout','start'].includes(event.kind)
  check(event.kind === 'signal' || party, 'event kind')
  const keys=['kind',...['input','name','source'].filter(k=>own(event,k))]
  if (party && own(event,'request')) keys.push('request')
  if (event.kind === 'failure' && own(event,'code')) keys.push('code')
  exact(event, keys, 'event')
  if (party && event.kind !== 'progress' && !own(event,'name')) event.name=event.kind
  text(event.name,'event name')
  if (own(event,'request')) check(typeof event.request==='string','event request')
  if (own(event,'code')) check(typeof event.code==='string','failure code')
  if (own(event,'source')) text(event.source,'event source')
  if (event.input == null) delete event.input
  else if (typeof event.input==='object') event.input=JSON.stringify(event.input)
  else check(typeof event.input==='string','event input')
  return event
}


function initial(expr) {
  check(expr?.op === 'lit' || (expr.op === 'list' && Array.isArray(expr.items) && !expr.items.length), 'datum initial')
  return expr.op === 'lit' ? expr.value : []
}

function terminalOutcome(end, context) {
  if (end.kind === 'answer') return 'answer:' + String(end.get(context))
  const value = end.code(context)
  check(value && value.$variant === 'FailCode', 'refusal code')
  return 'refusal:' + value.name
}

function instance(plan, live) {
  const run = {journal: live.journal}
  const planOf = name => plan.plans.get(name) ?? null
  const ctx = (event = new Map()) => ({data: live.data, state: live.state, event})

  // Fields of a signal or a progress record: one field carries its value, several an object.
  // A bound field is named by its alias (`bind`), otherwise by its own name.
  function bound(fields, input, bind = null) {
    const values = new Map()
    // A word without data binds nothing.
    if (!fields.size) return values
    if (input === undefined) input = ''
    const [only] = fields.keys()
    const record = fields.size === 1 ? {[only]: input} : input
    exact(record, [...fields.keys()], 'event input')
    for (const [name, type] of fields) values.set(bind?.[name] ?? name, plan.codec.decode(type, record[name]))
    return values
  }

  function arm(plan, context) {
    if (!plan.silence) return null
    const term = plan.silence(context)
    return term === null || term === 0 ? null : live.now + term
  }
  function enter(name) {
    const plan = planOf(name)
    if (!plan || plan.party.kind !== 'agent') return
    const attempt = (live.attempts.get(plan.party.id) ?? 0) + 1
    live.attempts.set(plan.party.id, attempt)
    const id = plan.party.id + '-' + attempt
    const input = {}
    for (const [field, get] of plan.inputs) input[field] = copy(get(ctx()))
    live.requests.set(id, {id, party: plan.party.id, attempt, home: name, input, sent: false, closed: false,
      cancelled: false, deadline: arm(plan, ctx()), fired: false})
    live.data.get('open_requests').push(id)
    live.queue.push({op: 'send', id})
  }
  function close(request, cancel) {
    if (request.closed) return
    request.closed = true
    const open = live.data.get('open_requests')
    open.splice(open.indexOf(request.id), 1)
    if (cancel) {
      request.cancelled = true
      live.queue.push({op: 'cancel', id: request.id})
    }
  }
  // `cancel_open`: every open request, or those of one party by name.
  run.cancel = party => {
    for (const request of live.requests.values()) {
      if (request.closed || (party !== undefined && plan.parties.get(party)?.id !== request.party)) continue
      close(request, true)
    }
  }
  function moveTo(name) {
    // A request left open by its state is cancelled; the dispatch sends the cancel alone.
    for (const request of live.requests.values()) {
      if (!request.closed && request.home === live.state) close(request, true)
    }
    live.state = name
    const end = plan.ends.get(name)
    if (!end) return enter(name)
    live.outcome = terminalOutcome(end,ctx())
  }
  function apply(row, values) {
    const context = ctx(values)
    for (const action of row.actions) action(run, context)
    if (row.to !== null) moveTo(row.to)
  }
  function ignored(name) {
    run.journal.push({code: 'event_ignored', params: {event: name, state: live.state}})
  }
  function unknown(name) {
    run.journal.push({code: 'event_unknown', params: {name}})
  }

  function signal(event) {
    const here = planOf(live.state)
    const declared = (here && plan.partyInfo.get(here.party.name).signals.get(event.name)) ?? plan.machineSignals.get(event.name) ??
      [...plan.partyInfo.values()].map(info => info.signals.get(event.name)).find(Boolean)
    if (!declared) return unknown(event.name)
    // The common events are parsed before the rows of every state, in their order.
    for (const row of plan.common) {
      if (row.kind !== 'signal' || row.name !== event.name) continue
      const values = bound(plan.machineSignals.get(event.name) ?? declared, event.input, row.bind)
      if (row.guard(ctx(values))) return apply(row, values)
    }
    const row = here?.rows.find(item => item.kind === 'signal' && item.name === event.name)
    if (!row) return ignored(event.name)
    apply(row, bound(declared, event.input, row.bind))
  }
  function partyEvent(event) {
    const request = live.requests.get(event.request)
    // A reply to an unknown or closed request is discarded and reopens nothing.
    if (!request || request.closed || request.home !== live.state) return
    const here = planOf(live.state)
    if (event.kind === 'start') return unknown(event.name)
    if (event.kind === 'progress') {
      // Every part of the answer renews the idle term.
      request.deadline = arm(here, ctx())
      request.fired = false
      if (!plan.partyInfo.get(here.party.name).progress.has(event.name)) return unknown(event.name)
    } else close(request, event.kind === 'timeout')
    const row = here.rows.find(item => item.kind === event.kind && (item.kind !== 'progress' || item.name === event.name))
    if (!row) return ignored(event.kind === 'progress' ? event.name : event.kind)
    const values = new Map()
    if (event.kind === 'progress') return apply(row, bound(row.fields, event.input, row.bind))
    if (event.kind === 'answer') {
      // `answer(name)`: the whole result under one name.
      const value = own(event, 'input') ? plan.codec.decode(here.party.result, event.input) : undefined
      if (row.bind !== null) values.set(row.bind, value)
    } else if (event.kind === 'failure') {
      // A code outside the closed list of the language is NoResult.
      if (row.bind !== null) values.set(row.bind, {$variant: 'FailCode', name: FAIL_CASES.has(event.code) ? event.code : 'NoResult'})
    }
    apply(row, values)
  }
  function step(raw) {
    const event = eventOf(plan, raw)
    return event.kind === 'signal' ? signal(event) : partyEvent(event)
  }

  function snapshot() {
    const data = {}
    for (const [key, datum] of plan.data) data[key] = plan.codec.decode(datum.type, live.data.get(key))
    return {state: live.state, data, outcome: live.outcome,
      journal: live.journal.map(({code, params}) => ({code, params: {...params}})),
      open: [...live.data.get('open_requests')], sent: [...live.sent], cancelled: [...live.cancelled],
      queue: [...live.queue.map(effect => effect.op + ' ' + effect.id), ...live.inbox.map(event => 'in ' + event.name)]}
  }
  const begin = () => { live.journal = []; run.journal = live.journal }
  // The waiting events are handled in the order of arrival; the effects they
  // produce go out at once, as a host that moves the clock would.
  function pump() {
    dispatch()
    // Native engine.nv processes one scheduling quantum before checking silence.
    for (const event of live.inbox.splice(0, 16)) {
      step(event)
      dispatch()
    }
    for (const request of live.requests.values()) {
      if (!request.closed && request.deadline !== null && request.deadline <= live.now) {
        step({kind:'timeout', name:'timeout', request:request.id})
        dispatch()
      }
    }
    return snapshot()
  }
  function dispatch() {
    const batch = live.queue
    live.queue = []
    for (const effect of batch) {
      const request = live.requests.get(effect.id)
      if (effect.op === 'send') {
        if (!request.closed) {
          request.sent = true
          live.sent.push(effect.id)
        }
      } else live.cancelled.push(effect.id)
    }
    return snapshot()
  }
  return Object.freeze({
    // A signal or a party event is committed now; its effects wait for `dispatch()`.
    accept(raw) {
      begin()
      step(raw)
      return snapshot()
    },
    // A party event is taken into the inbox in the order of arrival.
    deliver(raw) {
      const event = eventOf(plan, raw)
      check(event.kind !== 'signal', 'party event')
      begin()
      live.inbox.push(event)
      return snapshot()
    },
    dispatch: () => { begin(); return dispatch() },
    pump: () => { begin(); return pump() },
    advance(ms) {
      check(Number.isSafeInteger(ms) && ms >= 0, 'ms')
      check(Number.isSafeInteger(live.now + ms), 'clock range')
      begin()
      live.now += ms
      return snapshot()
    },
    // An immediate input leaves previously delivered events for pump().
    feed(raw) {
      const event = eventOf(plan, raw)
      begin()
      step(event)
      dispatch()
      return snapshot()
    },
    snapshot,
    checkpoint: () => {
      const data = {}
      for (const [key, datum] of plan.data) data[key] = plan.codec.decode(datum.type, live.data.get(key))
      return {profile, tree: plan.identity, state: live.state, data, live: {
        now: live.now, outcome: live.outcome, attempts: [...live.attempts],
        requests: [...live.requests.values()].map(request => ({...request, input: copy(request.input)})),
        queue: live.queue.map(effect => ({...effect})), sent: [...live.sent], cancelled: [...live.cancelled],
        inbox: live.inbox.map(copy)}}
    }
  })
}
