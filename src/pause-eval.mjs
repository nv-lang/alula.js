import {canonical,requireShape as check} from './shape.mjs'
import {FAIL_VALUES} from './chat-engine.mjs'

// Evaluate only the expression forms admitted by compile().
export function evaluate(x,ctx) {
  const run=y=>evaluate(y,ctx)
  switch(x.op) {
    case 'lit':return x.value
    case 'list':return x.items.map(run)
    case 'some':return {$some:run(x.operand)}
    case 'let':return evaluate(x.body,{...ctx,[x.name]:run(x.value)})
    case '??': {
      const value=run(x.left)
      return value===null?run(x.right):value.$some
    }
    case 'if':return run(x.cond)?run(x.then):run(x.else)
    case 'name':return ctx[x.name]
    case 'variant':return {$variant:x.type,name:x.name}
    case 'field': {
      const obj=run(x.of)
      return (obj.$record?obj.fields:obj)[x.name]
    }
    case 'record':return {$record:x.type,fields:Object.fromEntries(
      Object.entries(x.fields).map(([k,v])=>[k,run(v)]))}
    case 'neg':return Number(-BigInt(run(x.operand)))
    case '-':return Number(BigInt(run(x.left))-BigInt(run(x.right)))
    case '*':return Number(BigInt(run(x.left))*BigInt(run(x.right)))
    case '/':return Number(BigInt(run(x.left))/BigInt(run(x.right)))
    case '%':return Number(BigInt(run(x.left))%BigInt(run(x.right)))
    case '+': {
      const left=run(x.left),right=run(x.right)
      if(!Array.isArray(left)&&!Array.isArray(right)) return left+right
      check(Array.isArray(left)&&Array.isArray(right)&&left.length+right.length<=0xffffffff,'list addition')
      return left.concat(right)
    }
    case '<':return run(x.left)<run(x.right)
    case '<=':return run(x.left)<=run(x.right)
    case '>':return run(x.left)>run(x.right)
    case 'or':return run(x.left)||run(x.right)
    case '>=':return run(x.left)>=run(x.right)
    case 'not':return !run(x.operand)
    case 'and':return run(x.left)&&run(x.right)
    case '==':return canonical(run(x.left))===canonical(run(x.right))
    case '!=':return canonical(run(x.left))!==canonical(run(x.right))
    case 'call': {
      const arg=run(x.args[0])
      switch(x.fn) {
        case 'min':return Math.min(arg,run(x.args[1]))
        case 'max':return Math.max(arg,run(x.args[1]))
        case 'fold': {
          const [,initial,fn]=x.args
          const [acc,item]=fn.params
          return arg.reduce((value,x)=>evaluate(fn.body,
            item==='_'?{...ctx,[acc]:value}:{...ctx,[acc]:value,[item]:x}),run(initial))
        }
        case 'first_where':case 'map':case 'filter':case 'count':case 'any':case 'all': {
          const fn=x.args[1]
          const apply=item=>evaluate(fn.body,fn.params[0]==='_'?ctx:{...ctx,[fn.params[0]]:item})
          if(x.fn==='first_where') {
            const index=arg.findIndex(apply)
            return index<0?null:{$some:arg[index]}
          }
          if(x.fn==='map') return arg.map(apply)
          if(x.fn==='filter') return arg.filter(apply)
          if(x.fn==='any') return arg.some(apply)
          if(x.fn==='all') return arg.every(apply)
          return arg.reduce((n,item)=>apply(item)?n+1:n,0)
        }
        case 'length':return arg.length
        case 'dict': {
          const [,key,value]=x.args
          const at=(fn,item)=>evaluate(fn.body,{...ctx,[fn.params[0]]:item})
          return Object.fromEntries(arg.map(item=>[at(key,item),at(value,item)]))
        }
        case 'end':return ctx.ends.has(arg)
        case 'has':return arg!==null
        case 'require':return arg.$some
        case 'concat':return arg+run(x.args[1])
        case 'text':return typeof arg==='object'?FAIL_VALUES.get(arg.name):String(arg)
      }
    }
  }
  check(false,'expression')
}
