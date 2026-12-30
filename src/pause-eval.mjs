import {canonical,requireShape as check} from './shape.mjs'
import {FAIL_VALUES} from './chat-engine.mjs'

// Evaluate only the expression forms admitted by compile().
export function evaluate(x,ctx) {
  const run=y=>evaluate(y,ctx)
  switch(x.op) {
    case 'lit':return x.value
    case 'name':return ctx[x.name]
    case 'variant':return {$variant:x.type,name:x.name}
    case 'field': {
      const obj=run(x.of)
      return (obj.$record?obj.fields:obj)[x.name]
    }
    case 'record':return {$record:x.type,fields:Object.fromEntries(
      Object.entries(x.fields).map(([k,v])=>[k,run(v)]))}
    case 'not':return !run(x.operand)
    case 'and':return run(x.left)&&run(x.right)
    case '==':return canonical(run(x.left))===canonical(run(x.right))
    case '!=':return canonical(run(x.left))!==canonical(run(x.right))
    case 'call': {
      const arg=run(x.args[0])
      switch(x.fn) {
        case 'end':return ctx.ends.has(arg)
        case 'has':return arg!==null
        case 'require':return arg.$some
        case 'text':return typeof arg==='object'?FAIL_VALUES.get(arg.name):String(arg)
      }
    }
  }
  check(false,'expression')
}
