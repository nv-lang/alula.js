import {canonical,exact,list,requireShape as check,text} from './shape.mjs'
import {checkPause} from './pause-contract.mjs'
import {FAIL_VALUES} from './chat-engine.mjs'

const keys=(obj,names)=>exact(obj,names.split(' '),'nested '+names)
const same=(actual,expected,what)=>check(canonical(actual)===canonical(expected),what)
const ref=name=>({op:'name',name})
const lit=value=>({op:'lit',value})
const call=(fn,...args)=>({op:'call',fn,args})
const binary=(op,left,right)=>({op,left,right})
const field=(of,name)=>({op:'field',of,name})
const required=name=>call('require',ref(name))
const length=name=>call('length',ref(name))
const empty={op:'list',items:[]}
const init=(name,type,expr)=>({name,type,initial:{expr}})
const from=({name,type})=>({name,type,initial:{from_input:name}})
const arg=(field,value)=>({field,value,reads:'party'})
const legacy={name:'CallOutput',fields:[{name:'answer',type:'str'},{name:'score',type:'int>=0'}]}
const inputs=[{name:'label',type:'str'},{name:'count',type:'int>=0'},{name:'profile',type:'str'}]
const natural=x=>Number.isSafeInteger(x)&&x>=0
const positive=x=>natural(x)&&x>0
const string=x=>typeof x==='string'
function id(x) {
  check(x!=='__proto__'&&/^[\p{L}_][\p{L}\p{N}_]*$/u.test(text(x,'identifier')),'identifier')
  return x
}
function unique(names) {
  check(new Set(names.map(id)).size===names.length,'duplicate name')
}
function tuple(xs,n) {
  check(list(xs,'list').length===n,'arity')
  return xs
}
function literal(x,valid) {
  keys(x,'op value')
  check(x.op==='lit'&&valid(x.value),'literal type')
  return x.value
}
function source(x,name) {
  if(x.op==='lit') literal(x,string)
  else same(x,ref(name),'input binding')
}

// The evaluator only sees trees whose complete paths have been checked.
// A slot is optional only where the corresponding runtime can omit it.
function common(t,role,callee,output) {
  const group=role==='group',kid=role==='child'
  const extra=group&&t.constants?' constants':(group||kid&&t.params)?' params':''
  keys(t,'kind alula_version machine revision title types input data parties request_limit signals includes initial error_end common_events states ends'+extra)
  check(t.kind==='machine'&&t.alula_version==='0.38'&&t.revision===1,'nested version')
  id(t.machine)
  text(t.title,'title')
  keys(t.types,t.types.records?'records variants':'variants')
  keys(t.input,'fields')
  keys(t.ends,'result rows')
  const [party,enhanced]=tuple(t.parties,2)
  unique([party.name,enhanced.name])
  const data=list(t.data,'data')
  const states=list(t.states,'states')
  unique(states.map(s=>s.name))
  unique([...data.map(d=>d.name),...(group?[]:[party.counter]),enhanced.counter,
    ...(t.params??t.constants??[]).map(p=>p.name),'event','state','ends','party','input','id','author','source','human_word'])
  const [halt,error,pause]=states.slice(-3)
  check(t.initial===states[0].name&&t.error_end===error.name&&pause.name==='Pause'&&halt.name==='Halted'&&error.name==='Errored','control states')
  same(error,{name:error.name,kind:'end',reads_all:true,entry:[
    {do:'journal_value',value:ref('transition_note')},{do:'journal_all'}]},'error handler')
  checkPause(t,pause,halt,{nested:true,callee,group})
  if(!group) same(t.request_limit,lit(1),'single request')
  if(kid) {
    keys(party,'name id kind result counter')
    check(party.kind==='agent'&&party.result==='str','agent')
  } else {
    keys(party,'name id kind nested input result profile counter'+(output.fields?' callee_types':''))
    check(party.kind==='machine'&&party.nested===callee&&party.result===output.name,'child contract')
    same(party.input,inputs,'child input')
    if(output.fields) same(party.callee_types,[output.name],'child output')
    if(group) {
      const prefix=party.profile.left
      literal(prefix,string)
      same(party.profile,binary('+',prefix,ref('party')),'member profile')
    } else literal(party.profile,string)
  }
  if(group) check(party.id==='','set party')
  else unique([party.id,enhanced.id])
  if(!kid) same(halt,{name:halt.name,kind:'end',reads:['reason']},'halt end')
  return {party,halt,error}
}

function refuses(row,state,n,when,reason) {
  const a=row.answer
  check(FAIL_VALUES.has(a.code.name),'refusal code')
  if(!reason) literal(a.text,string)
  same(row,{state,n,when,answer:{kind:'refusal',code:{op:'variant',type:'FailCode',name:a.code.name},
    text:reason?ref(reason):a.text}},'guarded refusal')
}
function ends(t,done,type,value,extra) {
  check(t.ends.result===type,'result type')
  const rows=tuple(t.ends.rows,extra.length+3)
  same(rows[0],{state:done.name,n:1,when:lit(true),answer:{kind:'answer',value}},'answer expression')
  extra.forEach((args,i)=>refuses(rows[i+1],...args))
  const offset=extra.filter(([state])=>state==='Halted').length
  for(const [i,name] of ['Halted','Cancelled'].entries()) {
    const guard=binary('and',call('has',ref('reason')),binary('==',required('reason'),{op:'variant',type:'PauseReason',name}))
    refuses(rows[1+extra.length+i],'Halted',offset+i+1,guard)
  }
}

// Bindings are local to a row. Check the write and the journal in either
// order only when the log reads the binding or immutable input.
function response(row,n,to,kind,write,logs,timeout=false) {
  keys(row,'n event actions to')
  check(row.n===n&&row.to===to,'row destination')
  const bind=id(row.event.bind)
  check(!['party','event','state','ends','label','count'].includes(bind),'shadowed binding')
  same(row.event,{kind,bind,...timeout?{reasons:['Timeout']}:{}},'event')
  const x=ref(bind)
  const actions=tuple(row.actions,2)
  const log=actions.find(a=>a.do==='journal')
  same(actions.find(a=>a.do!=='journal'),write(x),'write target or type')
  keys(log,'do code params')
  const params=logs(x)[log.code]
  check(Array.isArray(params),'journal code')
  same(log.params,params.map(([name,value])=>({name,value})),'journal arguments')
}
const assign=(target,value)=>({do:'assign',target,value})
const lost=x=>({work_lost:[['reason',call('text',x)]]})
const worked=x=>({worked:[['text',x]]})

function declaration(t) {
  const name=id(t.ends.result)
  if(!t.types.records) {
    check(['str','bool','int'].includes(name),'scalar type')
    return {name}
  }
  const [record]=tuple(t.types.records,1)
  keys(record,'name fields')
  check(record.name===name&&!['str','int','bool','PauseReason','State','FailCode'].includes(name),'record name')
  unique(list(record.fields,'fields',false).map(f=>f.name))
  for(const f of record.fields) {
    keys(f,'name type')
    check(['str','bool','int>=0'].includes(f.type),'field type')
  }
  if(name===legacy.name) same(record,legacy,'reserved CallOutput')
  return record
}

function projection(output,base,expr,type) {
  if(!output.fields) {
    check(output.name===type,'scalar projection')
    same(expr,base,'scalar binding')
    return
  }
  const f=output.fields.find(f=>f.name===expr.name)
  check(f&&type===(f.type==='int>=0'?'int':f.type),'field type')
  same(expr,field(base,f.name),'field binding')
}

function childContract(t) {
  const {party,halt,error}=common(t,'child')
  const output=declaration(t)
  same(t.input.fields,inputs,'callee input')
  const [work,done]=tuple(t.states,5)
  const [caption,issue]=tuple(t.data.slice(7),2).map(d=>d.name)
  const [ok,timeout,failed]=tuple(work.rows,3)
  const reasons=[timeout,failed].map(row=>id(row.actions.find(a=>a.do==='assign').value.value))
  unique(reasons)
  same(t.data.slice(4),[...inputs.map(from),init(caption,'?str',lit(null)),
    init(issue,['',...reasons].map(x=>JSON.stringify(x)).join(' | '),lit(''))],'child initial values')
  keys(work,'name kind reads party silence inputs rows')
  check(work.kind==='appeal'&&work.party===party.name,'child appeal')
  same(work.reads,['label'],'worker reads')
  same(work.inputs,[arg('prompt',ref('label'))],'worker input')
  if(t.params) {
    const [param]=tuple(t.params,1)
    keys(param,'name type default project_key')
    check(param.type==='int>=0','deadline type')
    id(param.project_key)
    literal(param.default,positive)
    same(work.silence,ref(id(param.name)),'silence parameter')
  } else literal(work.silence,positive)
  response(ok,1,done.name,'answer',x=>assign(caption,x),x=>({...worked(x),callee_answered:[['label',ref('label')]]}))
  for(const [i,row] of [timeout,failed].entries())
    response(row,i+2,halt.name,'failure',()=>assign(issue,lit(reasons[i])),
      x=>({...lost(x),...i?{callee_failed:[['reason',call('text',x)]]}:{callee_silent:[['label',ref('label')]]}}),!i)

  same(halt,{name:halt.name,kind:'end',reads:['reason',issue],except:{field:issue,values:['']}},'child halt')
  const value=t.ends.rows[0].answer.value
  let increment=0
  const reads=new Set()
  function scalar(type,x) {
    if(type==='str'||type==='bool') {
      reads.add(caption)
      const answer=required(caption)
      if(type==='str') same(x,answer,'answer binding')
      else same(x,binary('==',answer,lit(literal(x.right,string))),'answer comparison')
    } else if(x.op==='lit') literal(x,natural)
    else {
      reads.add('count')
      if(x.op==='+') {
        const delta=literal(x.right,natural)
        increment=Math.max(delta,increment)
        same(x,binary('+',ref('count'),lit(delta)),'score addition')
      } else same(x,ref('count'),'score')
    }
  }
  if(output.fields) {
    keys(value,'op type fields')
    check(value.op==='record'&&value.type===output.name,'result constructor')
    exact(value.fields,output.fields.map(f=>f.name),'result fields')
    for(const f of output.fields) scalar(f.type,value.fields[f.name])
  } else scalar(output.name,value)
  // Older CallOutput fixtures retain the count read for a literal score.
  if(output.name===legacy.name) reads.add('count')
  same(done,{name:done.name,kind:'end',reads:['count',caption].filter(x=>reads.has(x))},'child answer reads')
  ends(t,done,output.name,value,
    [[error.name,1,lit(true)],...reasons.map((r,i)=>[halt.name,i+1,binary('==',ref(issue),lit(r)),issue])])
  return {output,increment}
}

function request(appeal,party,name,group,increment) {
  check(appeal.kind==='appeal'&&appeal.party===party.name,'nested appeal')
  same(appeal.reads,[name],'request reads')
  const [label,count]=tuple(appeal.inputs,2)
  source(label.value,group?'party':name)
  check(natural(literal(count.value,natural)+increment),'score overflow')
  same(appeal.inputs,[arg('label',label.value),arg('count',count.value)],'request fields')
}
function single(t,child,{output,increment}) {
  const {party,error}=common(t,'single',child.machine,output)
  const [appeal,done,failed]=tuple(t.states,6)
  const [input]=tuple(t.input.fields,1)
  same(input,{name:id(input.name),type:'str'},'parent input')
  same(t.types.records,output.fields?[output]:undefined,'parent record')
  const [,proof,fault]=tuple(t.data.slice(4),3).map(d=>d.name)
  same(t.data.slice(4),[from(input),init(proof,'?'+output.name,lit(null)),init(fault,'str',lit(''))],'parent data')
  keys(appeal,'name kind reads party inputs rows')
  request(appeal,party,input.name,false,increment)
  const [ok,loss]=tuple(appeal.rows,2)
  response(ok,1,done.name,'answer',x=>assign(proof,x),x=>{
    const log=ok.actions.find(a=>a.do==='journal')
    if(log.code==='child_answered') {
      check(output.name===legacy.name,'legacy journal')
      return {child_answered:[['answer',field(x,'answer')],['score',call('text',field(x,'score'))]]}
    }
    const expr=log.params[0].value
    if(!output.fields&&output.name!=='str') return worked(call('text',x))
    projection(output,x,expr,'str')
    return worked(expr)
  })
  response(loss,2,failed.name,'failure',x=>assign(fault,call('text',x)),
    x=>({...lost(x),child_failed:[['code',call('text',x)]]}))
  same(done,{name:done.name,kind:'end',reads:[proof]},'parent answer reads')
  same(failed,{name:failed.name,kind:'end',reads:[fault]},'failure reads')
  const base=required(proof)
  const value=t.ends.rows[0].answer.value
  const result=t.ends.result
  if(output.fields&&result===output.name) same(value,base,'whole child record')
  else if(result==='str'&&value.fn==='concat') {
    const [left,right]=tuple(value.args,2)
    projection(output,base,left,'str')
    projection(output,base,right.args[0],'int')
    same(value,call('concat',left,call('text',right.args[0])),'concat')
  } else if(result==='bool'&&value.op==='==') {
    projection(output,base,value.left,'str')
    same(value,binary('==',value.left,lit(literal(value.right,string))),'compare')
  } else projection(output,base,value,result)
  ends(t,done,result,value,[[failed.name,1,lit(true),fault],[error.name,1,lit(true)]])
}

// Bound every intermediate before dispatch. Endpoints are exact BigInts,
// but checkpoints and public results contain only safe JS integers.
function interval(min,max=min) {
  check(min>=BigInt(Number.MIN_SAFE_INTEGER)&&max<=BigInt(Number.MAX_SAFE_INTEGER),'summary overflow')
  check(min<=max,'empty interval')
  return {type:'int',min,max}
}
const parts=x=>x.parts??[x]
function combine(ranges) {
  const merged=[]
  for(const {min,max} of ranges.sort((a,b)=>a.min<b.min?-1:a.min>b.min?1:0)) {
    const last=merged.at(-1)
    if(!last||min>last.max+1n) merged.push(interval(min,max))
    else if(max>last.max) last.max=max
  }
  if(merged.length===1) return merged[0]
  const hull=interval(merged[0].min,merged.at(-1).max)
  // Limit each binary expression to 64 pairs. Widen separately by
  // sign to retain the previous proof for signed nonzero divisors.
  if(merged.length>8) {
    if(merged.some(x=>x.min<=0n&&x.max>=0n)||hull.min>0n||hull.max<0n) return hull
    hull.parts=[interval(hull.min,-1n),interval(1n,hull.max)]
  } else hull.parts=merged
  return hull
}
function bounds(op,a,b) {
  if(!a.parts&&!b.parts) return segmentBounds(op,a,b)
  return combine(parts(a).flatMap(x=>parts(b).map(y=>segmentBounds(op,x,y))))
}
// Both subtrees must already have passed inference in the same scope.
// Equality never excuses an invalid intermediate or a zero divisor.
function repeatedBounds(op,operand) {
  if(op==='-') return interval(0n)
  if(op==='/'||op==='%') {
    check(parts(operand).every(x=>x.min>0n||x.max<0n),'possible zero divisor')
    return interval(op==='/'?1n:0n)
  }
  return combine(parts(operand).map(({min,max})=>{
    const left=min*min,right=max*max
    const low=min<=0n&&max>=0n?0n:left<right?left:right
    return interval(low,left>right?left:right)
  }))
}
// Maintain scale * node + offset. Both original operands have already
// passed inference, including every intermediate overflow check.
function affine(node) {
  let scale=1n,offset=0n
  while(node.op==='+'||node.op==='-'||node.op==='*') {
    const {op,left,right}=node
    const literalRight=right.op==='lit'
    if(!literalRight&&left.op!=='lit') break
    const value=BigInt(literalRight?right.value:left.value)
    if(op==='*') {
      const next=scale*value
      // Even long products over zero must have bounded proof cost.
      // Keep the entire remaining subtree as the opaque base.
      if(next>9007199254740991n||next< -9007199254740991n) break
      scale=next
    } else {
      offset+=scale*(op==='-'&&literalRight?-value:value)
      if(op==='-'&&!literalRight) scale=-scale
    }
    node=literalRight?left:right
  }
  return {base:canonical(node),scale,offset}
}
// Invert each factor's already validated range over the shared integer
// base. BigInt division truncates toward zero, so compute floor and ceiling explicitly.
function floorRatio(n,d) {
  if(d<0n) return floorRatio(-n,-d)
  return n/d-(n%d<0n?1n:0n)
}
function baseRange({scale,offset},{min,max}) {
  const low=(scale>0n?min:max)-offset
  const high=(scale>0n?max:min)-offset
  return {min:-floorRatio(-low,scale),max:floorRatio(high,scale)}
}
// A real integer zero would give residue zero for every modulus. Enumerate
// all assignments, sharing a slot only for identical pure subexpressions.
// Division, remainder and calls are opaque: truncation is not modular.
function excludesZero(node,inferred) {
  let hasTruncation=false
  return proveNonzero(false)||(hasTruncation&&proveNonzero(true))

  function proveNonzero(expand) {
    let budget=32
    const slots=new Map()
    const domains=[]
    function compile(x) {
      if(--budget<0) return null
      if(x.op==='lit') {
        const value=BigInt(x.value)
        return (inputs,m)=>value%m
      }
      if(x.op==='neg') {
        const child=compile(x.operand)
        return child&&((inputs,m)=>-child(inputs,m))
      }
      if(['+','-','*'].includes(x.op)) {
        const left=compile(x.left),right=compile(x.right)
        if(!left||!right) return null
        return (inputs,m)=>{
          const l=left(inputs,m),r=right(inputs,m)
          return (x.op==='+'?l+r:x.op==='-'?l-r:l*r)%m
        }
      }
      // Only expand direct local truncations in the exact pass. Neither
      // division nor remainder commutes with modular reduction.
      const truncation=(x.op==='/'||x.op==='%')&&x.left.op==='name'&&x.right.op==='lit'
      if(truncation) hasTruncation=true
      if(expand&&truncation) {
        const divisor=BigInt(x.right.value)
        if(!divisor||--budget<0) return null
        const input=compile(x.left)
        if(!input) return null
        return x.op==='/'?values=>input(values)/divisor:values=>input(values)%divisor
      }
      const key=canonical(x)
      if(!slots.has(key)) {
        slots.set(key,slots.size)
        domains.push(inferred.get(x))
      }
      const index=slots.get(key)
      return inputs=>inputs[index]
    }
    const evaluate=compile(node)
    if(!evaluate) return false
    if(expand) return finiteNonzero(domains,evaluate,1n<<53n)
    for(const m of [4n,3n,5n,7n]) {
      if(m**BigInt(slots.size)>256n) continue
      const residues=Array.from({length:slots.size},()=>interval(0n,m-1n))
      if(finiteNonzero(residues,evaluate,m)) return true
    }
    if(slots.size===1&&noIntegerRoot(node,domains[0])) return true
    return finiteNonzero(domains,evaluate,1n<<53n)
  }
}

// Domains may be correlated. A proof must cover their full product.
// For the final check every validated intermediate has magnitude < 2^53.
function finiteNonzero(domains,evaluate,modulus) {
  let size=1n
  for(const domain of domains) {
    if(domain?.type!=='int') return false
    size*=parts(domain).reduce((n,r)=>n+r.max-r.min+1n,0n)
    if(size>256n) return false
  }
  const inputs=[]
  function visit(index) {
    if(index===domains.length) return evaluate(inputs,modulus)!==0n
    for(const {min,max} of parts(domains[index])) {
      for(let v=min;v<=max;v++) {
        inputs[index]=v
        if(!visit(index+1)) return false
      }
    }
    return true
  }
  return visit(0)
}

// Called only after the residue walk verified one shared opaque integer
// expression and at most 32 nodes. Coefficients are ordered by degree.
function noIntegerRoot(node,domain) {
  function coefficients(x) {
    if(x.op==='lit') return [BigInt(x.value),0n,0n]
    if(x.op==='neg') return coefficients(x.operand)?.map(v=>-v)
    if(!['+','-','*'].includes(x.op)) return [0n,1n,0n]
    const l=coefficients(x.left),r=coefficients(x.right)
    if(!l||!r) return null
    if(x.op!=='*') return l.map((v,i)=>x.op==='+'?v+r[i]:v-r[i])
    const product=[0n,0n,0n]
    for(let i=0;i<3;i++) for(let j=0;j<3;j++){
      if(!l[i]||!r[j]) continue
      if(i+j>2) return null
      product[i+j]+=l[i]*r[j]
    }
    return product
  }
  const poly=coefficients(node)
  if(!poly) return false
  const [c,b,a]=poly
  // An unknown domain must include every integer.
  function excluded(n,d) {
    if(n%d!==0n) return true
    const root=n/d
    return domain!==undefined&&parts(domain).every(({min,max})=>root<min||root>max)
  }
  if(a===0n) return b===0n?c!==0n:excluded(-c,b)
  const delta=b*b-4n*a*c
  if(delta<0n) return true
  // Exact floor square root, including the double-root case.
  let low=0n,high=delta+1n
  while(high-low>1n) {
    const mid=(low+high)/2n
    if(mid*mid<=delta) low=mid
    else high=mid
  }
  return low*low!==delta||(excluded(-b+low,2n*a)&&excluded(-b-low,2n*a))
}
// Every value of scale*v + offset has the same residue modulo |scale|.
// A nonzero residue leaves a gap around zero regardless of the dividend.
function divisorRange(range,{scale,offset},node,inferred) {
  const step=scale<0n?-scale:scale
  let positive=step>1n?((offset%step)+step)%step:0n
  let negative=positive-step
  if(positive===0n) {
    if(!parts(range).some(x=>x.min<=0n&&x.max>=0n)||!excludesZero(node,inferred)) return range
    positive=1n
    negative=-1n
  }
  const segments=[]
  for(const {min,max} of parts(range)) {
    if(min<=negative) segments.push(interval(min,max<negative?max:negative))
    if(max>=positive) segments.push(interval(min>positive?min:positive,max))
  }
  return segments.length?combine(segments):range
}
function dependentBounds(op,left,right,a,b) {
  // Isolate each integral root and split at the first integer above
  // a fractional root. Never fill a sign gap with an invented zero.
  const cuts=new Set()
  for(const {scale,offset} of [left,right]) {
    const root=floorRatio(-offset,scale)
    if(scale*root+offset===0n) cuts.add(root)
    cuts.add(root+1n)
  }
  const starts=[...cuts].sort((p,q)=>p<q?-1:p>q?1:0)
  const quadratic=left.scale*right.scale
  const linear=left.scale*right.offset+right.scale*left.offset
  const vertex=floorRatio(-linear,2n*quadratic)
  const ranges=[]
  for(const x of parts(a)) for(const y of parts(b)) {
    const l=baseRange(left,x),r=baseRange(right,y)
    const min=l.min>r.min?l.min:r.min
    const max=l.max<r.max?l.max:r.max
    if(min>max) continue
    const points=[min,...starts.filter(v=>min<v&&v<=max),max+1n]
    for(let i=1;i<points.length;i++){
      const lo=points[i-1],hi=points[i]-1n
      // A ratio of affine terms is monotone on each side of its pole.
      // Truncation toward zero preserves that ordering.
      const candidates=op==='/'?[lo,hi]:[lo,hi,vertex,vertex+1n]
      const values=candidates.filter(v=>v>=lo&&v<=hi).map(v=>{
        const p=left.scale*v+left.offset,q=right.scale*v+right.offset
        if(op==='*') return p*q
        check(q!==0n,'possible zero divisor')
        return p/q
      })
      ranges.push(interval(values.reduce((p,q)=>p<q?p:q),values.reduce((p,q)=>p>q?p:q)))
    }
  }
  return ranges.length?combine(ranges):bounds(op,a,b)
}
// Prove a constant sum or difference without rewriting the runtime tree.
// Budget exhaustion discards the entire proof, including partial cancellations.
function linearConstant(left,right,add) {
  const terms=new Map()
  let offset=0n,budget=64
  function collect(node,factor) {
    if(--budget<0||factor>9007199254740991n||factor< -9007199254740991n) return false
    const {op,left,right}=node
    if(op==='lit') {
      offset+=factor*BigInt(node.value)
      return true
    }
    if(op==='neg') return collect(node.operand,-factor)
    if(op==='+'||op==='-')
      return collect(left,factor)&&collect(right,op==='+'?factor:-factor)
    if(op==='*'&&left.op==='lit') return collect(right,factor*BigInt(left.value))
    if(op==='*'&&right.op==='lit') return collect(left,factor*BigInt(right.value))
    // A product is one opaque term. Only its two integer factors commute.
    const key=op==='*'?JSON.stringify([canonical(left),canonical(right)].sort()):canonical(node)
    const total=(terms.get(key)??0n)+factor
    if(total===0n) terms.delete(key)
    else terms.set(key,total)
    return true
  }
  if(collect(left,1n)&&collect(right,add?1n:-1n)&&!terms.size) return offset
  return null
}
// A second, bounded proof for products of sums. Treat calls, names and
// integer division/remainder as indivisible expressions in this scope.
function quadraticConstant(left,right,add) {
  let nodes=64,pairs=64
  function expand(node) {
    if(--nodes<0) return null
    const {op}=node
    if(op==='lit') return [{factor:BigInt(node.value),atoms:[]}]
    if(op==='neg') return expand(node.operand)?.map(({factor,atoms})=>({factor:-factor,atoms}))
    if(!['+','-','*'].includes(op)) return [{factor:1n,atoms:[canonical(node)]}]
    const a=expand(node.left)
    if(!a) return null
    const b=expand(node.right)
    if(!b) return null
    if(op==='+') return a.concat(b)
    if(op==='-') return a.concat(b.map(({factor,atoms})=>({factor:-factor,atoms})))
    pairs-=a.length*b.length
    if(pairs<0) return null
    const product=[]
    for(const x of a) for(const y of b) {
      const factor=x.factor*y.factor
      if(x.atoms.length+y.atoms.length>2||factor>9007199254740991n||factor< -9007199254740991n) return null
      product.push({factor,atoms:x.atoms.concat(y.atoms).sort()})
    }
    return product
  }
  const expanded=expand({op:add?'+':'-',left,right})
  if(!expanded||pairs===64) return null
  const terms=new Map()
  let offset=0n
  for(const {factor,atoms} of expanded) {
    if(!atoms.length) offset+=factor
    else {
      const key=JSON.stringify(atoms)
      terms.set(key,(terms.get(key)??0n)+factor)
    }
  }
  return [...terms.values()].every(value=>value===0n)?offset:null
}
function segmentBounds(op,a,b) {
  if(op==='+') return interval(a.min+b.min,a.max+b.max)
  if(op==='-') return interval(a.min-b.max,a.max-b.min)
  if(op==='/'||op==='%') check(b.min>0n||b.max<0n,'possible zero divisor')
  if(op==='%') {
    // The sign follows the dividend. Remainder extrema can be interior.
    const cap=(-b.min>b.max?-b.min:b.max)-1n
    const low=a.min>=0n?0n:a.min < -cap?-cap:a.min
    const high=a.max<=0n?0n:a.max>cap?cap:a.max
    return interval(low,high)
  }
  // Each segment of a valid divisor has one sign.
  const ends=[b.min,b.max]
  const values=[a.min,a.max].flatMap(x=>ends.map(y=>op==='*'?x*y:x/y))
  return interval(values.reduce((x,y)=>x<y?x:y),values.reduce((x,y)=>x>y?x:y))
}

// A fact applies only on the edge where it was established, and only
// to the same pure expression over immutable completion data.
const noneLiteral=x=>x.op==='lit'&&x.value===null
function guarded(guards,test,truth,integerLiterals=false) {
  if(test.op==='not') return guarded(guards,test.operand,!truth,integerLiterals)
  if((truth&&test.op==='and')||(!truth&&test.op==='or'))
    return guarded(guarded(guards,test.left,truth,integerLiterals),test.right,truth,integerLiterals)
  if(truth&&test.op==='call'&&test.fn==='has')
    return [...guards,{op:'present',key:canonical(test.args[0])}]
  const inverse={'==':'!=','!=':'==','>':'<=','<':'>=','>=':'<','<=':'>'}
  const reverse={'==':'==','!=':'!=','>':'<','<':'>','>=':'<=','<=':'>='}
  if(!Object.hasOwn(inverse,test.op)) return guards
  const literal=x=>x.op==='lit'&&(integerLiterals?Number.isSafeInteger(x.value):x.value===0)
  const op=truth?test.op:inverse[test.op]
  if(op==='!=') {
    if(noneLiteral(test.left)) return [...guards,{op:'present',key:canonical(test.right)}]
    if(noneLiteral(test.right)) return [...guards,{op:'present',key:canonical(test.left)}]
  }
  if(literal(test.right)) return [...guards,{op,key:canonical(test.left),value:BigInt(test.right.value)}]
  if(literal(test.left)) return [...guards,{op:reverse[op],key:canonical(test.right),value:BigInt(test.left.value)}]
  return guards
}

// Infer from the two completed collections. Constructor field order does
// not define the schema or the order of the compiler's data dependencies.
function summaryReads(schema,value,collections,t) {
  const reserved=new Set(['party','event','state','input',...t.parties.map(p=>p.counter),
    ...[...t.data,...(t.params??t.constants),...t.parties,...t.input.fields].map(d=>d.name)])
  const locals=new Map()
  let callback=null
  keys(schema,'name fields')
  keys(value,'op type fields')
  check(value.op==='record'&&value.type===schema.name,'summary constructor')
  const names=list(schema.fields,'summary fields',false).map(f=>f.name)
  unique(names)
  exact(value.fields,names,'constructed fields')
  const used=new Set()
  const scalar=['str','bool','int']
  const optionalScalar=type=>type.startsWith('?')&&scalar.includes(type.slice(1))
  const scalarList=type=>type.startsWith('[]')&&scalar.includes(type.slice(2))
  const rows=type=>type.startsWith('[]')&&scalarList(type.slice(2))
  const sequence=type=>scalarList(type)||rows(type)
  const arrayLimit=0xffffffffn
  const minItems=collection=>collection.minimum??0n
  const maxItems=collection=>collection.limit??arrayLimit
  const intItem=collection=>collection.element??interval(BigInt(Number.MIN_SAFE_INTEGER),BigInt(Number.MAX_SAFE_INTEGER))
  const union=(a,b)=>combine([...parts(a),...parts(b)])
  const rowItem=collection=>collection.element??{type:collection.type.slice(2)}
  // Joining adds outer lengths. Each inner row still comes from just one side.
  function listUnion(a,b) {
    const sizes=union(interval(minItems(a),maxItems(a)),interval(minItems(b),maxItems(b)))
    const result={type:a.type,minimum:sizes.min,limit:sizes.max}
    if(a.type==='[]int') result.element=union(intItem(a),intItem(b))
    if(rows(a.type)) result.element=listUnion(rowItem(a),rowItem(b))
    return result
  }
  const comparableList=type=>sequence(type)||(type.startsWith('[]')&&optionalScalar(type.slice(2)))
  function emptyLiteral(x) {
    if(x.op!=='list') return false
    keys(x,'op items')
    return list(x.items,'summary items').length===0
  }
  function conditionalShape(x) {
    keys(x,'op cond then else')
    // Format 3.3 allows else-if chains but rejects a direct if in then.
    check(x.then.op!=='if','nested then expression')
  }
  // The declared field supplies context for none only at the output
  // boundary. A nullable map item cannot leak into untyped arithmetic.
  function output(x,guards,expected) {
    if(x.op==='if') {
      conditionalShape(x)
      check(infer(x.cond,guards).type==='bool','conditional guard')
      output(x.then,guarded(guards,x.cond,true),expected)
      output(x.else,guarded(guards,x.cond,false),expected)
      return {type:expected}
    }
    if(sequence(expected)) {
      if(rows(expected)&&x.op==='list') {
        keys(x,'op items')
        for(const row of list(x.items,'summary rows')) output(row,guards,expected.slice(2))
      } else if(!emptyLiteral(x)) check(infer(x,guards).type===expected,'summary list type')
      return {type:expected}
    }
    const optionalItems=expected.startsWith('[]?')
    if(optionalItems&&x.op==='list') {
      keys(x,'op items')
      for(const item of list(x.items,'optional result items')) output(item,guards,expected.slice(2))
      return {type:expected}
    }
    if(!optionalItems&&x.op==='lit'&&x.value===null) {
      keys(x,'op value')
      return {type:expected}
    }
    if(!optionalItems&&x.op==='some') {
      keys(x,'op operand')
      const inner=expected.slice(1)
      if(inner.startsWith('?')||scalarList(inner)) output(x.operand,guards,inner)
      else check(infer(x.operand,guards).type===inner,'explicit optional payload')
      return {type:expected}
    }
    const bare=optionalItems?'[]'+expected.slice(3):expected.slice(1)
    if(!optionalItems&&scalarList(bare)&&emptyLiteral(x)) return {type:expected}
    const actual=inspect(x,guards,optionalItems?expected.slice(2):null).type
    const scalarType=expected.replace('??','')
    check(actual===bare||actual===expected||(expected.includes('??')&&actual===scalarType),
      'optional field value')
    return {type:expected}
  }
  const inferred=new WeakMap()
  function infer(x,guards=[]) {
    const result=inspect(x,guards)
    if(result.type!=='int') return result
    const domain=guards.length?narrow(result,canonical(x),guards)??result:result
    inferred.set(x,domain)
    return domain
  }
  function narrow(result,key,guards) {
    let current=result
    for(const {op,key:target,value} of guards) {
      if(target!==key||op==='present') continue
      const kept=[]
      for(let {min,max} of parts(current)) {
        if(op==='!='&&min<=value&&value<=max) {
          if(min<value) kept.push(interval(min,value-1n))
          if(value<max) kept.push(interval(value+1n,max))
          continue
        }
        if(op==='>'&&min<=value) min=value+1n
        if(op==='<'&&max>=value) max=value-1n
        if((op==='>='||op==='==')&&min<value) min=value
        if((op==='<='||op==='==')&&max>value) max=value
        if(min<=max) kept.push(interval(min,max))
      }
      if(!kept.length) return null
      current=combine(kept)
    }
    return current
  }
  // Each predicate node is visited once. Conjunction refines the
  // previous range. Alternatives start from the same input and retain
  // every possible match without expanding to disjunctive normal form.
  function predicateRange(source,key,test,truth=true) {
    if(test.op==='not') return predicateRange(source,key,test.operand,!truth)
    if(test.op!=='and'&&test.op!=='or')
      return narrow(source,key,guarded([],test,truth,true))
    const left=predicateRange(source,key,test.left,truth)
    if((test.op==='and')===truth)
      return left && predicateRange(left,key,test.right,truth)
    const right=predicateRange(source,key,test.right,truth)
    if(!left||!right) return left??right
    return union(left,right)
  }
  function matchedItem(collection,name,body) {
    const item=collection.type.slice(2)
    const source=item==='int'?intItem(collection):rows(collection.type)?rowItem(collection):{type:item}
    if(name==='_' || (item!=='int'&&!scalarList(item))) return source
    // A wholly impossible predicate gets no extra proof.
    if(item==='int') return predicateRange(source,canonical(ref(name)),body)??source
    const key=canonical({op:'call',fn:'length',args:[ref(name)]})
    const lengths=interval(minItems(source),maxItems(source))
    const size=predicateRange(lengths,key,body)??lengths
    return {...source,minimum:size.min,limit:size.max}
  }
  function inspect(x,guards,optionalItem=null) {
    const visit=node=>infer(node,guards)
    switch(x.op) {
      case 'list': {
        keys(x,'op items')
        const items=list(x.items,'summary items',false)
        const first=visit(items[0])
        const type=first.type
        check(scalar.includes(type)||scalarList(type)||optionalScalar(type),'list item type')
        let element=first
        for(const item of items.slice(1)) {
          const next=visit(item)
          check(next.type===type,'mixed list')
          if(type==='int') element=union(element,next)
          if(scalarList(type)) element=listUnion(element,next)
        }
        const literal={type:'[]'+type,minimum:BigInt(items.length),limit:BigInt(items.length)}
        if(type==='int'||scalarList(type)) literal.element=element
        return literal
      }
      case 'let': {
        keys(x,'op name value body')
        const name=id(x.name)
        // A guard on an outer name must never apply to a different binding.
        check(!reserved.has(name)&&!locals.has(name),'summary shadow')
        const binding=visit(x.value)
        locals.set(name,binding)
        try { return visit(x.body) } finally { locals.delete(name) }
      }
      case 'name': {
        keys(x,'op name')
        if(locals.has(x.name)) return locals.get(x.name)
        const source=collections.find(c=>c.name===x.name)
        check(source,'summary binding')
        used.add(source)
        return {type:source.type}
      }
      case 'lit': {
        keys(x,'op value')
        if(string(x.value)) return {type:'str'}
        if(typeof x.value==='boolean') return {type:'bool'}
        check(Number.isSafeInteger(x.value),'summary integer')
        return interval(BigInt(x.value))
      }
      case 'call': {
        keys(x,'op fn args')
        if(x.fn==='has'||x.fn==='require') {
          const [source]=tuple(x.args,1)
          const optional=visit(source)
          const type=optional.type
          const item=type.slice(1)
          check(type.startsWith('?')&&(scalar.includes(item)||optionalScalar(item)||scalarList(item)),'optional scalar, nested scalar or list')
          if(x.fn==='has') return {type:'bool'}
          const key=canonical(source)
          check(guards.some(g=>g.op==='present'&&g.key===key),'unguarded require')
          if(optional.present) return optional.present
          return item==='int'
            ?interval(BigInt(Number.MIN_SAFE_INTEGER),BigInt(Number.MAX_SAFE_INTEGER))
            :{type:item}
        }
        if(['first_where','fold','map','filter','count','any','all'].includes(x.fn)) {
          const fold=x.fn==='fold'
          const args=tuple(x.args,fold?3:2)
          const source=args[0],fn=args.at(-1)
          // An inner traversal may only consume the current row directly.
          const outer=callback
          if(outer) check(outer.row&&source.op==='name'&&source.name===outer.row,'nested list source')
          const collection=visit(source)
          const item=collection.type.slice(2)
          const overRows=rows(collection.type)
          const overOptional=collection.type.startsWith('[]')&&optionalScalar(item)
          check(sequence(collection.type)||overOptional,'callback collection')
          keys(fn,'op params body')
          check(fn.op==='lambda','list callback')
          const params=tuple(fn.params,fold?2:1)
          const name=id(params.at(-1))
          const acc=fold?id(params[0]):null
          const seed=fold?visit(args[1]):null
          if(fold) {
            check(acc!=='_'&&acc!==name&&!reserved.has(acc)&&!locals.has(acc),'fold binding')
            check(seed.type==='bool'||seed.type==='int','fold seed')
          }
          check(!reserved.has(name)&&!locals.has(name),'callback shadow')
          if(name!=='_') locals.set(name,item==='int'?intItem(collection):overRows?rowItem(collection):{type:item})
          callback={row:overRows&&name!=='_'?name:null}
          let result
          try {
            if(fold) {
              if(seed.type==='bool') {
                locals.set(acc,seed)
                check(visit(fn.body).type==='bool','boolean fold')
                return seed
              }
              // Only an independent delta may be applied to an integer accumulator.
              // Include the empty prefix and every prefix up to the JS array limit.
              const body=fn.body
              keys(body,'op left right')
              check(body.op==='+'||body.op==='-','fold operation')
              same(body.left,ref(acc),'fold accumulator')
              const delta=visit(body.right)
              check(delta.type==='int','fold delta')
              const lo=body.op==='+'?delta.min:-delta.max
              const hi=body.op==='+'?delta.max:-delta.min
              // A prefix can be empty even when the final list cannot.
              // Check all prefix extremes before narrowing the final result.
              const limit=maxItems(collection)
              interval(seed.min+(lo<0n?lo*limit:0n),
                seed.max+(hi>0n?hi*limit:0n))
              const minimum=minItems(collection)
              return interval(seed.min+lo*(lo<0n?limit:minimum),
                seed.max+hi*(hi>0n?limit:minimum))
            }
            if(optionalItem&&x.fn==='map') {
              output(fn.body,guards,optionalItem)
              return {type:'[]'+optionalItem}
            }
            result=visit(fn.body)
          } finally {
            if(fold) locals.delete(acc)
            callback=outer
            if(name!=='_') locals.delete(name)
          }
          if(x.fn==='map') {
            const rowTransform=overRows&&fn.body.op==='call'&&['map','filter'].includes(fn.body.fn)
            check(scalar.includes(result.type)||optionalScalar(result.type)||(rowTransform&&scalarList(result.type)),'mapping result')
            const mapped={type:'[]'+result.type,minimum:minItems(collection),limit:maxItems(collection)}
            if(result.type==='int'||rowTransform) mapped.element=result
            return mapped
          }
          check(result.type==='bool','list predicate')
          if(x.fn==='first_where'||x.fn==='filter') {
            const present=matchedItem(collection,name,fn.body)
            if(x.fn==='first_where') return {type:'?'+item,present}
            return {...collection,minimum:0n,element:present}
          }
          if(x.fn==='count') return interval(0n,maxItems(collection))
          return {type:'bool'}
        }
        const extrema=x.fn==='min'||x.fn==='max'
        const args=tuple(x.args,extrema||x.fn==='concat'?2:1).map(visit)
        if(extrema) {
          check(args.every(a=>a.type==='int'),'integer extrema')
          const [a,b]=args
          // Both functions are monotone in each argument, including negatives.
          const pick=x.fn==='min'?(l,r)=>l<r?l:r:(l,r)=>l>r?l:r
          return interval(pick(a.min,b.min),pick(a.max,b.max))
        }
        if(x.fn==='length') {
          check(args[0].type.startsWith('[]'),'collection length')
          return interval(minItems(args[0]),maxItems(args[0]))
        }
        if(x.fn==='text') check(scalar.includes(args[0].type),'scalar text')
        else check(x.fn==='concat'&&args.every(a=>a.type==='str'),'string concatenation')
        return {type:'str'}
      }
      case 'some': {
        keys(x,'op operand')
        const present=visit(x.operand)
        const {type}=present
        check(scalar.includes(type)||scalarList(type)||(type.startsWith('?')&&scalar.includes(type.slice(1))),
          'optional constructor type')
        return {type:'?'+type,present}
      }
      case '??': {
        keys(x,'op left right')
        const left=visit(x.left)
        if(left.type.startsWith('?')&&scalarList(left.type.slice(1))&&emptyLiteral(x.right))
          return {type:left.type.slice(1)}
        const right=visit(x.right)
        check(left.type==='?'+right.type,'optional fallback type')
        // Join both alternatives. Unknown optional payloads stay unrestricted.
        if(left.present && right.type==='int') return union(left.present,right)
        if(left.present && scalarList(right.type)) return listUnion(left.present,right)
        return right.type==='int'
          ?interval(BigInt(Number.MIN_SAFE_INTEGER),BigInt(Number.MAX_SAFE_INTEGER))
          :{type:right.type}
      }
      case 'if': {
        conditionalShape(x)
        check(visit(x.cond).type==='bool','conditional guard')
        const yes=infer(x.then,guarded(guards,x.cond,true))
        const no=infer(x.else,guarded(guards,x.cond,false))
        check(yes.type===no.type,'conditional branches')
        if(yes.type==='int') return union(yes,no)
        if(!yes.type.startsWith('[]')) return {type:yes.type}
        return listUnion(yes,no)
      }
      case 'neg': {
        keys(x,'op operand')
        const operand=visit(x.operand)
        check(operand.type==='int','integer negation')
        return combine(parts(operand).map(x=>interval(-x.max,-x.min)))
      }
      case 'not':
        keys(x,'op operand')
        check(visit(x.operand).type==='bool','boolean operand')
        return {type:'bool'}
      case '==': case '!=': {
        keys(x,'op left right')
        // An empty literal requires a typed peer. Two empty literals have none.
        if(emptyLiteral(x.left)||emptyLiteral(x.right)) {
          const peer=emptyLiteral(x.left)?x.right:x.left
          check(sequence(visit(peer).type),'typed list comparison')
          return {type:'bool'}
        }
        // A bare scalar never acquires an implicit tag in a comparison.
        const operand=node=>{
          if(!noneLiteral(node)) return visit(node).type
          keys(node,'op value')
          return null
        }
        const left=operand(x.left),right=operand(x.right)
        const type=left??right
        if(left===null||right===null) check(type?.startsWith('?'),'typed absence')
        else check(left===right,'operand types')
        check(comparableList(type)||(type.startsWith('?')&&scalarList(type.slice(1)))||scalar.includes(type)||/^[?]{1,2}(bool|int|str)$/.test(type),'equality type')
        return {type:'bool'}
      }
      case 'and': case 'or':
      case '-': case '*': case '/': case '%':
      case '+': case '>=': case '>': case '<': case '<=': {
        keys(x,'op left right')
        const a=x.op==='+'&&emptyLiteral(x.left)?null:visit(x.left)
        if(x.op==='+'&&(!a||comparableList(a.type))) {
          // A literal or original collection adds a fixed number of elements.
          // Reject repeated doubling via locals and per-item expansion.
          const fixed=node=>node.op==='list'||(node.op==='name'&&collections.some(c=>c.name===node.name))
          check(!callback&&(fixed(x.left)||fixed(x.right)),'list addition source')
          const right=emptyLiteral(x.right)?null:visit(x.right)
          if(!a||!right) {
            const peer=a??right
            check(peer&&comparableList(peer.type),'empty list addition')
            return peer
          }
          check(a.type===right.type,'list addition types')
          const limit=maxItems(a)+maxItems(right)
          const minimum=minItems(a)+minItems(right)
          check(minimum<=arrayLimit,'list size')
          return {...listUnion(a,right),minimum,limit:limit>arrayLimit?arrayLimit:limit}
        }
        const b=x.op==='and'||x.op==='or'
          ?infer(x.right,guarded(guards,x.left,x.op==='and')):visit(x.right)
        check(a.type===b.type&&scalar.includes(a.type),'operand types')
        if(x.op==='and'||x.op==='or') {
          check(a.type==='bool','boolean operands')
          return {type:'bool'}
        }
        check(a.type==='int','integer operands')
        if(['>=','>','<=','<'].includes(x.op)) return {type:'bool'}
        // Both children have already passed type, overflow and divisor checks.
        const left=affine(x.left),right=affine(x.right)
        const division=x.op==='/'||x.op==='%'
        const divisor=division?divisorRange(b,right,x.right,inferred):b
        const equalRange=division&&parts(divisor).every(x=>x.min>0n||x.max<0n)?divisor:a
        if(left.base===right.base) {
          if(x.op==='-'&&left.scale===right.scale) return interval(left.offset-right.offset)
          if(x.op==='+'&&left.scale===-right.scale) return interval(left.offset+right.offset)
          if(['*','/','%'].includes(x.op)&&left.scale===right.scale&&left.offset===right.offset)
            return repeatedBounds(x.op,equalRange)
          if((x.op==='*'||x.op==='/')&&left.scale!==0n&&right.scale!==0n)
            return dependentBounds(x.op,left,right,a,b)
        }
        const constant=linearConstant(x.left,x.right,x.op==='+')??quadraticConstant(x.left,x.right,x.op==='+')
        if(constant!==null) {
          if(x.op==='+'||x.op==='-') return interval(constant)
          if(constant===0n) return repeatedBounds(x.op,equalRange)
        }
        return bounds(x.op,a,divisor)
      }
      default: check(false,'summary expression')
    }
  }
  for(const f of schema.fields) {
    keys(f,'name type')
    const expr=value.fields[f.name]
    if(sequence(f.type)) {
      output(expr,[],f.type)
      continue
    }
    if(f.type.startsWith('?')||f.type.startsWith('[]?')) {
      check(/^(?:[?](?:\[\]|[?])?|\[\][?]{1,2})(?:bool|int|str)$/.test(f.type),'optional field type')
      output(expr,[],f.type)
    } else check(infer(expr).type===f.type,'summary field type')
  }
  return collections.filter(c=>used.has(c)).map(c=>c.name)
}

function group(t,child,{output,increment}) {
  const {party,error}=common(t,'group',child.machine,output)
  const [input]=tuple(t.input.fields,1)
  const name=id(input.name)
  same(input,{name,type:'[]str'},'group input')
  const record=id(t.types.records[0].name)
  const reserved=[output.name,'PauseReason','FailCode','State','int','bool','str',legacy.name]
  check(!reserved.includes(record),'group record')
  const summary=t.ends.rows[0].answer.value.op==='record'?t.types.records[1]:null
  if(summary) check(!reserved.includes(summary.name)&&summary.name!==record,'summary name')
  same(t.types.records,[{name:record,fields:[{name:'name',type:'str'},{name:'attempt',type:'int>=0'}]},...(summary?[summary]:[]),...(output.fields?[output]:[])],'member schema')
  const [,,map,answered,lost]=tuple(t.data.slice(4),5)
  const [,key,value]=tuple(map.initial.expr.args,3)
  const lambda=(expr,body)=>{
    const x=id(expr.params[0])
    return {op:'lambda',params:[x],body:body(ref(x))}
  }
  const dict=call('dict',field(ref('input'),name),lambda(key,x=>x),
    lambda(value,x=>({op:'record',type:record,fields:{name:x,attempt:lit(0)}})))
  const yes=answered.name,no=lost.name
  const whole=!!output.fields&&answered.type==='[]'+output.name
  check(whole||['[]str','[]bool','[]int'].includes(answered.type),'collection type')
  const itemType=answered.type.slice(2)
  same(t.data.slice(4),[from(input),init('to_send','[]str',empty),init(map.name,'{str: '+record+'}',dict),
    init(yes,answered.type,empty),init(no,'[]str',empty)],'group data')
  check(party.counter===map.name+'[*].attempt','attempt field')
  const [limit]=tuple(t.params??t.constants,1)
  keys(limit,t.params?'name type default project_key':'name type value')
  if(t.params) id(limit.project_key)
  literal(t.params?limit.default:limit.value,positive)
  check(limit.type==='int>=1','limit type')
  same(t.request_limit,ref(id(limit.name)),'limit binding')
  const split=t.states.length===8
  const [prepare]=tuple(t.states,split?8:7)
  const [appeal,join,done]=t.states.slice(-6)
  const event={kind:'now'}
  same(prepare,{name:prepare.name,kind:'operation',reads:[name],rows:[
    {n:1,event,actions:[assign('to_send',ref(name))],to:t.states[1].name}]},'prepare queue')
  function fork(state,reads,cond) {
    same(state,{name:state.name,kind:'fork',reads,rows:[
      {n:1,event,cond,to:done.name},{n:2,event,else:true,to:appeal.name}]},'fork')
  }
  if(split) fork(t.states[1],[name],binary('==',length(name),lit(0)))
  keys(appeal,'name kind reads party set inputs rows')
  same(appeal.set,ref(name),'group set')
  request(appeal,party,name,true,increment)
  const [ok,loss]=tuple(appeal.rows,2)
  const push=target=>()=>({do:'push',target,value:ref('party')})
  const logs=(suffix,key,value)=>{
    const params=[['party',ref('party')],[key,value]]
    return {['job_'+suffix]:params,['lens_'+suffix]:params}
  }
  const collected=ok.actions.find(a=>a.do==='push').value
  const byParty=collected.op==='name'&&collected.name==='party'
  response(ok,1,join.name,'answer',()=>({do:'push',target:yes,value:collected}),x=>{
    let textValue
    if(byParty||whole) {
      check(output.fields&&(!byParty||itemType==='str'),'member list')
      same(collected,byParty?ref('party'):x,'collection binding')
      textValue=ok.actions.find(a=>a.do==='journal').params[1].value
      projection(output,x,textValue,'str')
    } else {
      projection(output,x,collected,itemType)
      textValue=itemType==='str'?collected:call('text',collected)
    }
    return logs('answered','answer',textValue)
  })
  response(loss,2,join.name,'failure',push(no),x=>logs('lost','code',call('text',x)))
  fork(join,[name,yes,no],binary('>=',binary('+',length(yes),length(no)),length(name)))
  if(summary) {
    const type=id(summary.name)
    const value=t.ends.rows[0].answer.value
    const reads=summaryReads(summary,value,[answered,lost],t)
    same(done,{name:done.name,kind:'end',reads},'summary reads')
    ends(t,done,type,value,[[error.name,1,lit(true)]])
    return
  }
  same(done,{name:done.name,kind:'end',reads:[yes]},'group answer reads')
  const count=t.ends.result==='int'
  ends(t,done,count?'int':answered.type,count?length(yes):ref(yes),[[error.name,1,lit(true)]])
}

export function validate(pair) {
  keys(pair,'parent child')
  const {parent,child}=pair
  unique([parent.machine,child.machine])
  const contract=childContract(child)
  if(parent.parties[0].id==='') group(parent,child,contract)
  else single(parent,child,contract)
}
