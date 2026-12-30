import {canonical, dataOnlyCopy, exact, requireShape as check} from './shape.mjs'

const profile = 'alula/echo/1'
const lit = value => ({op:'lit', value})
const ref = name => ({op:'name', name})
const field = (name, type, value) => ({name, type, initial:{expr:lit(value)}})

// A closed profile. Check every action, binding and end before using the
// specialized transitions below. A different program needs a separate review.
const program = canonical({
  kind:'machine', alula_version:'0.38', machine:'Echo', revision:1, title:'Echo',
  data:[
    {...field('messages','int>=0',0), monotonic:true},
    field('last','str',''),
    field('stop_reason','"" | "closed"','')
  ],
  parties:[{name:'user', id:'user', kind:'free_input', signals:[
    {name:'message', fields:[{name:'content',type:'str'}]}, {name:'close'}
  ]}],
  initial:'Idle',
  states:[
    {name:'Idle', kind:'appeal', reads:[], party:'user', rows:[
      {n:1, event:{kind:'signal',name:'message',bind:{content:'word'}}, actions:[
        {do:'journal',code:'echoed',params:[{name:'text',value:ref('word')}]},
        {do:'add',target:'messages',value:lit(1)},
        {do:'assign',target:'last',value:ref('word')}
      ], to:'@same'},
      {n:2, event:{kind:'signal',name:'close'}, actions:[
        {do:'journal',code:'closed_by_user'},
        {do:'assign',target:'stop_reason',value:lit('closed')}
      ], to:'Closed'}
    ]},
    {name:'Closed',kind:'end',reads:['messages']}
  ],
  ends:{result:'int',rows:[{state:'Closed',n:1,when:lit(true),
    answer:{kind:'answer',value:ref('messages')}}]}
})

function restore(value) {
  const point = dataOnlyCopy(value)
  exact(point, ['profile','tree','started','state','data'], 'Echo checkpoint')
  check(point.profile === profile && point.tree === program, 'Echo identity')
  const {started,state,data} = point
  exact(data, ['messages','last','stop_reason'], 'Echo checkpoint data')
  check(typeof started === 'boolean' && (state === 'Idle' || state === 'Closed') &&
    (started || (state === 'Idle' && data.messages === 0)), 'Echo lifecycle')
  check(Number.isSafeInteger(data.messages) && data.messages >= 0 &&
    typeof data.last === 'string' && (data.messages !== 0 || data.last === '') &&
    data.stop_reason === (state === 'Closed' ? 'closed' : ''), 'Echo data')
  return instance(started, state, data)
}

function instance(started, state, data) {
  // Journal is the observation of one successful step, never durable work.
  let journal = []
  function snapshot() {
    return {state, data:{...data}, outcome:state === 'Closed' ? 'answer:'+data.messages : 'none',
      journal:dataOnlyCopy(journal), open:[], sent:[], queue:[]}
  }
  function checkpoint() {
    return {profile, tree:program, started, state, data:{...data}}
  }
  function feed(value) {
    const event = dataOnlyCopy(value)
    if (!started) {
      exact(event, ['kind'], 'Echo start')
      check(event.kind === 'start', 'Echo start')
      started = true
      journal = [{code:'event_unknown', params:{name:'start'}}]
      return snapshot()
    }
    const message = event?.name === 'message'
    exact(event, message ? ['kind','name','input'] : ['kind','name'], 'Echo signal')
    check(event.kind === 'signal' && (message ? typeof event.input === 'string' :
      event.name === 'close'), 'Echo signal')
    if (state === 'Closed') {
      journal = [{code:'event_ignored', params:{event:event.name,state}}]
    } else if (message) {
      check(Number.isSafeInteger(data.messages + 1), 'Echo count')
      journal = [{code:'echoed', params:{text:event.input}}]
      data.messages++
      data.last = event.input
    } else {
      journal = [{code:'closed_by_user', params:{}}]
      data.stop_reason = 'closed'
      state = 'Closed'
    }
    return snapshot()
  }
  return Object.freeze({feed, snapshot, checkpoint})
}

export function loadEcho(tree) {
  check(canonical(dataOnlyCopy(tree)) === program, 'Echo program')
  return Object.freeze({profile, restore,
    create:() => instance(false, 'Idle', {messages:0,last:'',stop_reason:''})})
}
