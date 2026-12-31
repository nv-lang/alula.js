import {exact, list, requireShape as check} from './shape.mjs'
import {checkValue, variant} from './types.mjs'

// Lists hold immutable primitives internally. Enum names are paired with a
// static type, never compared across types or exposed as untagged strings.
export function values(types) {
  const primitive = new Map([['bool','boolean'],['str','string'],['int','number']])
  const vector = type => typeof type === 'string' && type.startsWith('[]') && primitive.has(type.slice(2))
  const limit = 65536
  for (const name of types.keys()) check(!primitive.has(name) && !name.startsWith('[]'), 'reserved type')
  function declared(type) {
    check(primitive.has(type) || types.has(type) || vector(type), 'local type')
    return type
  }
  function decode(type, value) {
    if (vector(type)) {
      check(list(value,'local list').length <= limit,'list size')
      return value.map(item=>decode(type.slice(2),item))
    }
    if (types.has(type)) {
      checkValue(value,type,types,'enum value')
      return value.name
    }
    check(typeof value === primitive.get(type), 'local value')
    if (type === 'int') {
      check(Number.isSafeInteger(value),'local integer')
      return value === 0 ? 0 : value
    }
    return value
  }
  function encode(type, value) {
    if (vector(type)) return value.slice()
    return types.has(type) ? {$variant:type,name:value} : value
  }

  const callback = Symbol('callback')
  function collection(fn,args,scope,reads) {
    check(!scope.has(callback),'nested callback')
    const fold = fn === 'fold'
    check(args.length === (fold ? 3 : 2),'collection arity')
    const source = expression(args[0],scope,reads)
    check(vector(source.type),'collection input')
    const initial = fold ? expression(args[1],scope,reads) : null
    if (fold) check(primitive.has(initial.type),'fold seed')
    const lambda = args.at(-1)
    exact(lambda,['op','params','body'],'callback')
    const params = list(lambda.params,'parameters')
    check(lambda.op === 'lambda' && params.length === (fold ? 2 : 1),'callback arity')
    const inner = new Map(scope)
    inner.set(callback,true)
    for (const [i,key] of params.entries()) {
      if (key === '_') continue
      check(typeof key === 'string' && key.length && !inner.has(key),'callback binding')
      inner.set(key,{type:fold && i === 0 ? initial.type : source.type.slice(2),bound:true})
    }
    const body = expression(lambda.body,inner,reads)
    if (fn === 'map') check(primitive.has(body.type),'map result')
    else check(body.type === (fold ? initial.type : 'bool'),'callback result')
    const type = fold ? initial.type : fn === 'map' ? '[]'+body.type :
      fn === 'filter' ? source.type : fn === 'count' ? 'int' : 'bool'
    return {type,get(env) {
      const items = source.get(env)
      const frame = new Map(env)
      const item = params.at(-1)
      function apply(value) {
        if (item !== '_') frame.set(item,value)
        return body.get(frame)
      }
      switch (fn) {
        case 'map': return items.map(apply)
        case 'filter': return items.filter(apply)
        case 'any': return items.some(apply)
        case 'all': return items.every(apply)
        case 'count': return items.reduce((n,v)=>apply(v) ? n+1 : n,0)
        case 'fold': return items.reduce((acc,v)=>{
          if (params[0] !== '_') frame.set(params[0],acc)
          return apply(v)
        },initial.get(env))
      }
    }}
  }

  function expression(node, scope, reads, expected) {
    switch (node?.op) {
      case 'lit': {
        exact(node,['op','value'],'literal')
        const type = typeof node.value === 'boolean' ? 'bool' : typeof node.value === 'number' ? 'int' : 'str'
        const value = decode(type,node.value)
        return {type, get:() => value}
      }
      case 'variant': {
        check(types.has(node.type),'enum type')
        const value = variant(node,node.type,types,'enum literal')
        return {type:node.type, get:() => value}
      }
      case 'name': {
        exact(node,['op','name'],'name')
        const field = scope.get(node.name)
        check(field,'unknown name')
        if (!field.bound) reads.add(node.name)
        return {type:field.type, get:env => env.get(node.name)}
      }
      case 'list': {
        check(!scope.has(callback),'callback list literal')
        exact(node,['op','items'],'list literal')
        check(list(node.items,'list items').length <= limit,'list size')
        const items = node.items.map(item=>expression(item,scope,reads))
        const type = items.length ? '[]'+items[0].type : expected
        check(vector(type) && items.every(item=>item.type === type.slice(2)),'list type')
        return {type,get:env=>items.map(item=>item.get(env))}
      }
      case 'call': {
        exact(node,['op','fn','args'],'local call')
        const args = list(node.args,'arguments')
        if (['map','filter','count','any','all','fold'].includes(node.fn))
          return collection(node.fn,args,scope,reads)
        if (node.fn === 'range') {
          check(!scope.has(callback),'callback range')
          check(args.length === 2,'range arity')
          const [start,end] = args.map(arg=>compile(arg,'int',scope,reads))
          return {type:'[]int',get(env) {
            // The compiler lowers an inclusive end to checked addition.
            const lo = start(env), hi = end(env)
            if (hi <= lo) return []
            const size = BigInt(hi)-BigInt(lo)
            check(size <= 10000n,'range size')
            return Array.from({length:Number(size)},(_,i)=>lo+i)
          }}
        }
        if (node.fn === 'length') {
          check(args.length === 1,'length arity')
          const arg = expression(args[0],scope,reads)
          check(vector(arg.type),'length input')
          return {type:'int',get:env=>arg.get(env).length}
        }
        check((node.fn === 'min' || node.fn === 'max') && args.length === 2,'integer function')
        const [a,b] = args.map(arg=>compile(arg,'int',scope,reads))
        const fn = node.fn === 'min' ? Math.min : Math.max
        return {type:'int',get:env=>fn(a(env),b(env))}
      }
      case 'neg': {
        exact(node,['op','operand'],'negation')
        const get = compile(node.operand,'int',scope,reads)
        return {type:'int',get:env => decode('int',-get(env))}
      }
      case '+': case '-': case '*': case '/': case '%':
      case '<': case '>': case '<=': case '>=': {
        exact(node,['op','left','right'],'integer expression')
        const lhs = expression(node.left,scope,reads)
        if (node.op === '+' && vector(lhs.type)) {
          check(!scope.has(callback),'callback concatenation')
          const rhs = compile(node.right,lhs.type,scope,reads)
          return {type:lhs.type,get(env) {
            const a = lhs.get(env), b = rhs(env)
            check(a.length+b.length <= limit,'list size')
            return a.concat(b)
          }}
        }
        check(lhs.type === 'int','integer operand')
        const left = lhs.get
        const right = compile(node.right,'int',scope,reads)
        const compare = ['<','>','<=','>='].includes(node.op)
        return {type:compare?'bool':'int',get(env) {
          const a = BigInt(left(env)), b = BigInt(right(env))
          switch (node.op) {
            case '<': return a < b
            case '>': return a > b
            case '<=': return a <= b
            case '>=': return a >= b
          }
          if (node.op === '/' || node.op === '%') check(b !== 0n,'zero divisor')
          const value = node.op === '+' ? a+b : node.op === '-' ? a-b :
            node.op === '*' ? a*b : node.op === '/' ? a/b : a%b
          return decode('int',Number(value))
        }}
      }
      case 'not': {
        exact(node,['op','operand'],'not')
        const arg = compile(node.operand,'bool',scope,reads)
        return {type:'bool', get:env => !arg(env)}
      }
      case 'and': case 'or': case '==': case '!=': {
        exact(node,['op','left','right'],'binary')
        const left = expression(node.left,scope,reads)
        const right = compile(node.right,left.type,scope,reads)
        if (node.op === '==' || node.op === '!=') {
          check(!scope.has(callback) || !vector(left.type),'callback list equality')
          return {type:'bool',get(env) {
            const a = left.get(env), b = right(env)
            const same = vector(left.type) ? a.length === b.length && a.every((v,i)=>v === b[i]) : a === b
            return same === (node.op === '==')
          }}
        }
        check(left.type === 'bool','logical operand')
        return {type:'bool', get:node.op === 'and'
          ? env => left.get(env) && right(env)
          : env => left.get(env) || right(env)}
      }
      default: check(false,'local expression')
    }
  }
  function compile(node, type, scope, reads) {
    const expr = expression(node,scope,reads,type)
    check(expr.type === type, 'expression type')
    return expr.get
  }
  return {declared, decode, encode, compile}
}
