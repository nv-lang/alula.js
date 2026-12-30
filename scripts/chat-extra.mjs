const message={kind:'signal',name:'user_message',input:'hi'}
const cancel={kind:'signal',name:'cancel_request'}
const done={kind:'answer',name:'agent_done',request:'agent-1'}
const chunk=input=>({kind:'progress',name:'agent_chunk',request:'agent-1',input})
const tool={kind:'progress',name:'tool_call',request:'agent-1',input:'{"id":"c1"}'}
const feed=(event,extra)=>({do:'feed',event,...extra})
const advance=ms=>({do:'advance',ms})
const pump=()=>({do:'pump'})
export const extraCases=()=>[
  {name:'a pump drains at most sixteen messages before yielding',steps:[
    feed(message),...Array.from({length:17},(_,i)=>({do:'deliver',event:chunk(String(i))})),
    pump(),{do:'restart'},pump(),feed(done)
  ]},
  {name:'cancel after the answer is ignored by the finished machine',steps:[feed(message),feed(done),feed(cancel)]},
  {name:'a message after a refusal is ignored',steps:[feed(message),feed(cancel),feed({kind:'signal',name:'user_message',input:'again'})]},
  {name:'a repeated cancel after a refusal is ignored',steps:[feed(message),feed(cancel),feed(cancel)]},
  {name:'the silence term ends exactly at its bound',steps:[feed(message),advance(30000),pump()]},
  {name:'one tick before the bound the request stays open',steps:[feed(message),advance(29999),pump(),advance(1),pump()]},
  {name:'a far advance ends once and a later pump is silent',steps:[feed(message),advance(60000),pump(),pump(),advance(5),pump()]},
  {name:'an unknown progress of the open request renews the term',steps:[feed(message),feed(tool),advance(29000),feed(tool),advance(2000),pump()]},
  {name:'a timeout of a request nobody opened is discarded in Idle',steps:[feed({kind:'timeout',name:'timeout',request:'agent-1'})]},
  {name:'a timeout of a foreign request is discarded',steps:[feed(message),feed({kind:'timeout',name:'timeout',request:'agent-9'})]},
  {name:'the name of an answer is not checked',steps:[feed(message),feed({kind:'answer',name:'whatever',request:'agent-1'})]},
  {name:'the name of a refusal is not checked',steps:[feed(message),feed({kind:'failure',name:'whatever',request:'agent-1',code:'MaxTokens'})]},
  {name:'a refusal code outside the closed list is NoResult',steps:[feed(message),feed({kind:'failure',name:'agent_refused',request:'agent-1',code:'max_tokens'})]},
  {name:'a refusal without a code is NoResult',steps:[feed(message),feed({kind:'failure',name:'agent_refused',request:'agent-1'})]},
  {name:'an empty refusal code is NoResult',steps:[feed(message),feed({kind:'failure',name:'agent_refused',request:'agent-1',code:''})]},
  {name:'a repeated source key does not deduplicate in one step',steps:[feed(message),feed({...chunk('a'),source:'k'}),feed({...chunk('b'),source:'k'})]},
  {name:'an agent event without a request is discarded',steps:[feed(message),feed({kind:'progress',name:'agent_chunk',input:'a'})]},
  {name:'an unknown progress of a foreign request is discarded without a journal event',steps:[feed(message),feed({...tool,request:'agent-7'})]},
  {name:'a start event of the open request is an unknown event',steps:[feed(message),feed({kind:'start',name:'agent_done',request:'agent-1'})]},
  {name:'a cancel after a chunk keeps the reply and cancels the request',steps:[feed(message),feed(chunk('ab')),feed(cancel)]},
  {name:'a timeout event after a chunk keeps the reply',steps:[feed(message),feed(chunk('ab')),feed({kind:'timeout',name:'timeout',request:'agent-1'})]},
  {name:'an advance after the answer leaves the session finished',steps:[feed(message),feed(done),advance(999999),pump()]},
  {name:'a progress after the cancel in Idle is discarded',steps:[feed(cancel),feed(tool)]},
  {name:'an answer in Idle is discarded',steps:[feed(done)]},
  {name:'an inbox event is taken before the term of the same pump',steps:[feed(message),{do:'deliver',event:chunk('a')},advance(31000),pump()]},
  {name:'an inbox answer is taken before the term of the same pump',steps:[feed(message),{do:'deliver',event:done},advance(31000),pump()]},
  {name:'a signal input that is an object becomes its JSON text',steps:[feed({kind:'signal',name:'user_message',input:{a:1}})]},
  {name:'a signal input that is an array becomes its JSON text',steps:[feed({kind:'signal',name:'user_message',input:[1,'x']})]},
  {name:'a message without input is an empty message',steps:[feed({kind:'signal',name:'user_message'})]},
  {name:'a cancel with an input is the cancel',steps:[feed({...cancel,input:'x'})]},
  {name:'an unknown signal without input is an unknown event',steps:[feed({kind:'signal',name:'weather'})]},
  {name:'a cancel accepted in the window is dispatched after a restart',steps:[{do:'accept',event:message},{do:'accept',event:cancel},{do:'restart'},{do:'dispatch'},{do:'dispatch'}]},
  {name:'a chunk accepted before a restart is applied once',steps:[feed(message),{do:'accept',event:chunk('one ')},{do:'restart'},pump(),{do:'deliver',event:chunk('two')},pump()]},
  {name:'the term is counted from the entry, not from the restart',steps:[feed(message),advance(29000),{do:'restart'},advance(1000),pump()]},
  {name:'a second message accepted in the window queues behind the first send',steps:[{do:'accept',event:message},{do:'accept',event:{kind:'signal',name:'user_message',input:'second'}},{do:'dispatch'},pump()]},
  {name:'a refusal of another closed code ends the session with it',steps:[feed(message),feed({kind:'failure',name:'agent_refused',request:'agent-1',code:'CostLimit'})]}
].map(c=>({machine:'ChatSession',start_at:1000,kind:'test',...c}))
