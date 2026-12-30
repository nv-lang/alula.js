import {canonical,exact,list,requireShape as check,text} from './shape.mjs'

const keys=(obj,names)=>exact(obj,names.split(' '),'Pausable '+names)
const same=(a,b)=>check(canonical(a)===canonical(b),'Pause shape')
function id(s) {
  check(/^[A-Za-z][A-Za-z0-9_]*$/.test(text(s,'identifier')),'identifier')
  return s
}
function tuple(xs,n) {
  check(list(xs,'tuple').length===n,'arity')
  return xs
}
const ref=name=>({op:'name',name})
const literal=value=>({op:'lit',value})
const call=(fn,x)=>({op:'call',fn,args:[x]})
const pair=(op,left,right)=>({op,left,right})
const not=operand=>({op:'not',operand})
const variant=name=>({op:'variant',type:'PauseReason',name})
const eventId={op:'field',of:ref('event'),name:'id'}
const required=name=>call('require',ref(name))
const empty={op:'list',items:[]}

// Validate expanded Pause metadata, guards, bindings and propagation together.
export function checkPause(t,pause,halt,{nested=false,callee,group=false}={}) {
  const enhanced=t.parties[1]
  const ru=nested&&t.includes?.[0]?.file==='libs/pause.alula.md'
  const nestedList={op:'list',items:callee?[literal(callee)]:[]}
  const args=ru?
    [['сигнал_остановки',literal('halt')],['вложенные',nestedList],
      ['отмена_запросов',literal(group?'без_возврата_в_к_отправке':'механика')],
      ['вход_заново',literal(group?'запросы_из_к_отправке':'ничего')]]:
    [['halt_signal',literal('halt')],['nested',nestedList],
      ['request_cancel',literal(group?'without_return_to_send':'mechanics')],
      ['reentry',literal(group?'requests_from_to_send':'nothing')]]
  same(t.includes,[{name:'pause',hash:ru?'3a7c54d28e9f':'4aff70efe097',
    file:ru?'libs/pause.alula.md':'libs/pause.en.alula.md',heading:ru?'Пауза':'Pause',
    args:args.map(([name,value])=>({name,value})),
    brings:{types:['PauseReason'],data:['previous','reason'],common_events:6,states:['Pause'],
      signals:['human_stop','parent_stop','cancel_request','parent_continue','parent_halt']}}])
  same(nested?{variants:t.types.variants}:t.types,{variants:[{name:'PauseReason',cases:[{name:'Halted'},{name:'Cancelled'}],
    values:[['Halted','pause_halt'],['Cancelled','cancel_request']]}]})
  const fields=(...names)=>names.map(name=>({name,type:'str'}))
  const human=fields('human_word','author','source')
  same(t.signals,[{name:'human_stop',fields:human},...t.includes[0].brings.signals.slice(1).map(name=>({name,fields:fields('id')}))])
  same(t.parties[1],{name:ru?'усиленный':'enhanced',id:'enhanced',kind:'enhanced',counter:'enhanced_attempt',
    signals:[{name:'continue',fields:human},{name:'halt'}]})
  same(t.data.slice(0,4),[
    {name:'call_request_id',type:'str',initial:{expr:literal('')},engine:true},
    {name:'open_requests',type:'[]str',initial:{expr:empty},engine:true},
    {name:'previous',type:'?State',initial:{expr:literal(null)}},
    {name:'reason',type:'?PauseReason',initial:{expr:literal(null)}}])
  keys(pause,'name kind reads party inputs rows')
  check(pause.kind==='appeal'&&pause.party===enhanced.name,'pause')
  same(pause.reads,['call_request_id','previous'])
  same(pause.inputs,[{field:'previous',value:required('previous'),reads:'party'},
    {field:'call_request_id',value:ref('call_request_id'),reads:'party'}])

  const end=call('end',ref('state')),active=pair('and',not(end),pair('!=',ref('state'),literal(pause.name)))
  const match=pair('==',ref('id'),ref('call_request_id'))
  const prev=call('text',required('previous'))
  const request={request:ref('id'),event:eventId}
  const humanLog={author:ref('author'),source:ref('source'),event:eventId}
  const save={do:'assign',target:'previous',value:ref('state')}
  const pass=signal=>callee?[{do:'pass',nested:nestedList,signal}]:[]
  const stopActions=[save,...pass('stop'),callee?{do:'cancel_open',except:[nestedList]}:{do:'cancel_open'}]
  const cancel={do:'cancel_open'}
  const reason=name=>({do:'assign',target:'reason',value:variant(name)})
  function log(a,params) {
    keys(a,'do code params')
    check(a.do==='journal','journal')
    id(a.code)
    same(a.params,Object.entries(params).map(([name,value])=>({name,value})))
  }
  function signal(row,n,name,bind,cond,to,params,actions) {
    keys(row,'n event actions to'+(cond?' cond':''))
    check(row.n===n&&row.to===to,'signal destination')
    same(row.event,{kind:'signal',name,...(bind.length?{bind:Object.fromEntries(bind.map(k=>[k,k]))}:{})})
    if(cond) same(row.cond,cond)
    const xs=tuple(row.actions,actions.length+Number(!!params))
    if(params) {
      log(xs[0],params)
      if(nested) {
        const codes=to===pause.name?['human_stop','pause_by_parent_stop']:
          to==='@previous'?['human_continue',null,'parent_continue']:
          [null,null,'cancel_discarded_foreign_request','cancel_discarded_already_replied','request_cancelled']
        check(xs[0].code===codes[n-1],'Pause journal')
      }
    }
    same(xs.slice(params?1:0),actions)
  }
  const [interrupt,parent,foreign,closed,abort,fallback]=tuple(t.common_events,6)
  signal(interrupt,1,'human_stop',['human_word','author','source'],active,pause.name,humanLog,stopActions)
  signal(parent,2,'parent_stop',['id'],pair('and',active,match),pause.name,request,stopActions)
  signal(foreign,3,'cancel_request',['id'],pair('!=',match.left,match.right),'@same',request,[])
  signal(closed,4,'cancel_request',['id'],pair('and',match,end),'@same',request,[])
  signal(abort,5,'cancel_request',['id'],pair('and',match,not(end)),halt.name,request,[reason('Cancelled'),...pass('cancel'),cancel])
  same(fallback,{n:6,event:abort.event,else:true,actions:[{do:'machine_error',code:'cancel_parse_no_match'}]})
  const [resume,quit,again,finish]=tuple(pause.rows,4)
  signal(resume,1,'continue',['author','source'],null,'@previous',{previous:prev,...humanLog},pass('continue'))
  signal(quit,2,'halt',[],null,halt.name,null,[reason('Halted'),...pass('halt')])
  signal(again,3,'parent_continue',['id'],match,'@previous',{previous:prev,...request},pass('continue'))
  signal(finish,4,'parent_halt',['id'],match,halt.name,null,[reason('Halted'),...pass('halt')])
}
