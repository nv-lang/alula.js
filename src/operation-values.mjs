import {exact, list, requireShape as check, text} from './shape.mjs'
import {checkValue, variant} from './types.mjs'

const min = -(1n << 63n), max = (1n << 63n)-1n
export class MachineFault extends Error {
  constructor(reason, params) {
    super(reason)
    this.entry = params ? {code:reason, params} : {code:'machine_error', params:{reason}}
  }
}
function integer(value) {
  check(typeof value === 'bigint' || Number.isSafeInteger(value),'exact integer')
  const n = BigInt(value)
  check(n >= min && n <= max,'signed 64-bit integer')
  return n
}
export function arithmetic(op,a,b) {
  if (op === '/' || op === '%') {
    if (b === 0n) throw new MachineFault('division_by_zero')
    if (a === min && b === -1n) throw new MachineFault('overflow')
  }
  const value = op === '+' ? a+b : op === '-' ? a-b : op === '*' ? a*b : op === '/' ? a/b : a%b
  if (value < min || value > max) throw new MachineFault('overflow')
  return value
}
export function expose(value) {
  if (typeof value === 'bigint') return Number.isSafeInteger(Number(value)) ? Number(value) : value
  if (Array.isArray(value)) return value.map(expose)
  if (value instanceof Map) return Object.fromEntries([...value].map(([key,v])=>[key,expose(v)]))
  if (typeof value === 'object' && value !== null) return {...value}
  return value
}
export function display(value) {
  if (typeof value === 'boolean') return value?'yes':'no'
  if (Array.isArray(value)) return '['+value.map(json).join(',')+']'
  if (value instanceof Map) return '{'+[...value].map(([k,v])=>JSON.stringify(k)+':'+json(v)).join(',')+'}'
  return String(value?.name ?? value)
}
const json = v => typeof v === 'bigint' ? String(v) : JSON.stringify(v)

export function compiler(types) {
  const functions = new Map()
  let defining=false
  const builtin = new Set(['text','concat','length'])
  const scalar = new Set(['str','int','bool'])
  for (const name of types.keys()) check(!scalar.has(name) && !name.startsWith('int>='),'enum name')

  function schema(name,collections=false) {
    text(name,'declared type')
    if (scalar.has(name) || types.has(name)) return {kind:name}
    const bound = /^int>=(-?(?:0|[1-9]\d*))$/.exec(name)
    if (bound) return {kind:'int',min:integer(BigInt(bound[1]))}
    if (/^"[^"\\]*"(?: \| "[^"\\]*")+$/.test(name)) {
      const literals = name.slice(1,-1).split('" | "')
      check(new Set(literals).size===literals.length,'duplicate literal')
      return {kind:'str',literals}
    }
    const collection = /^(?:\[\](str|int|bool)|\{str: (str|int|bool)\})$/.exec(name)
    check(collection && collections,'operation type')
    return {kind:name,element:collection[1]??collection[2],list:!!collection[1]}
  }
  function fits(type,value) {
    if (type.min!==undefined && value<type.min) return false
    return !type.literals || type.literals.includes(value)
  }
  function decode(type,value) {
    const {kind}=type
    if (kind==='int') value=integer(value)
    else if (types.has(kind)) {
      checkValue(value,kind,types,'enum input')
      value={$variant:kind,name:value.name}
    } else check(typeof value===(kind==='str'?'string':'boolean'),'scalar input')
    check(fits(type,value),'input bound')
    return value
  }
  function expr(node,scope,reads,expected) {
    const result = build(node,scope,reads)
    check(!expected || result.kind===expected,'expression type')
    return result
  }
  function build(node,scope,reads) {
    const child=(item,kind)=>expr(item,scope,reads,kind)
    const unary=(kind,get)=>({kind,get})
    switch(node?.op) {
      case 'lit': {
        exact(node,['op','value'],'literal')
        const kind=typeof node.value==='string'?'str':typeof node.value==='boolean'?'bool':'int'
        const value=decode({kind},node.value)
        return unary(kind,()=>value)
      }
      case 'variant': {
        check(types.has(node.type),'enum literal')
        const name=variant(node,node.type,types,'enum case')
        return unary(node.type,()=>({$variant:node.type,name}))
      }
      case 'name': {
        exact(node,['op','name'],'name')
        const field=scope.get(node.name)
        check(field,'unknown name')
        if(field.datum) reads.add(node.name)
        return unary(field.kind,env=>env.get(node.name))
      }
      case 'field': {
        exact(node,['op','of','name'],'event field')
        exact(node.of,['op','name'],'event')
        check(node.of.op==='name' && node.of.name==='event' && node.name==='at' && scope.has(eventTime),'event.at')
        return unary('int',env=>env.get(eventTime))
      }
      case 'not': {
        exact(node,['op','operand'],'not')
        const arg=child(node.operand,'bool')
        return unary('bool',env=>!arg.get(env))
      }
      case 'call': {
        exact(node,['op','fn','args'],'call')
        const args=list(node.args,'arguments').map(arg=>child(arg))
        if(node.fn==='concat') {
          check(args.length>=2 && args.every(a=>a.kind==='str'),'concat arguments')
          return unary('str',env=>{
            let value=''
            for(const arg of args) {
              const next=arg.get(env)
              check(value.length+next.length<=1048576,'concat size')
              value+=next
            }
            return value
          })
        }
        if(node.fn==='text') {
          check(args.length===1 && ['str','int'].includes(args[0].kind),'text argument')
          return unary('str',env=>String(args[0].get(env)))
        }
        if(node.fn==='length') {
          check(args.length===1 && schema(args[0].kind,true).element,'length argument')
          return unary('int',env=>{
            const value=args[0].get(env)
            return BigInt(value instanceof Map?value.size:value.length)
          })
        }
        check(!defining,'nested user functions')
        const fn=functions.get(node.fn)
        check(fn && args.length===fn.args.length && args.every((a,i)=>a.kind===fn.args[i].type.kind),'function arguments')
        return unary(fn.result.kind,env=>{
          const locals=new Map()
          for (const [i,{name,type}] of fn.args.entries()) {
            const value=args[i].get(env)
            if(!fits(type,value)) throw new MachineFault('bound_violation')
            locals.set(name,value)
          }
          const result=fn.body.get(locals)
          if(!fits(fn.result,result)) throw new MachineFault('bound_violation')
          return result
        })
      }
    }
    exact(node,['op','left','right'],'binary expression')
    const left=child(node.left), right=child(node.right,left.kind)
    const op=node.op
    if (op==='and'||op==='or') {
      check(left.kind==='bool','logical operands')
      return unary('bool',env=>op==='and'?left.get(env)&&right.get(env):left.get(env)||right.get(env))
    }
    if (op==='=='||op==='!=') {
      check(scalar.has(left.kind)||types.has(left.kind),'comparison')
      const key=v=>types.has(left.kind)?v.name:v
      return unary('bool',env=>(key(left.get(env))===key(right.get(env)))===(op==='=='))
    }
    check(left.kind==='int','integer operands')
    if(['<','<=','>','>='].includes(op)) return unary('bool',env=>{
      const a=left.get(env), b=right.get(env)
      return op==='<'?a<b:op==='<='?a<=b:op==='>'?a>b:a>=b
    })
    check(['+','-','*','/','%'].includes(op),'integer operator')
    return unary('int',env=>arithmetic(op,left.get(env),right.get(env)))
  }

  function define(def) {
    exact(def,['name','params','result','body'],'definition')
    check(!functions.has(text(def.name,'function')) && !builtin.has(def.name),'function name')
    const scope=new Map()
    const args=list(def.params,'parameters').map(p=>{
      exact(p,['name','type'],'parameter')
      check(!scope.has(text(p.name,'parameter')),'duplicate parameter')
      const type=schema(p.type)
      scope.set(p.name,type)
      return {name:p.name,type}
    })
    const result=schema(def.result)
    defining=true
    const body=expr(def.body,scope,new Set(),result.kind)
    defining=false
    functions.set(def.name,{args,result,body})
  }
  return {schema,decode,expr,define,fits}
}
export const eventTime=Symbol('event.at')
