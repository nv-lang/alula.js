import {exact, requireShape as check} from './shape.mjs'
import {checkValue, variant} from './types.mjs'

// Compiled values are primitives. Enum names are always paired with a
// static type, never compared across types or exposed as untagged strings.
export function values(types) {
  const primitive = new Map([['bool','boolean'],['str','string']])
  for (const name of types.keys()) check(!primitive.has(name), 'reserved type')
  function declared(type) {
    check(primitive.has(type) || types.has(type), 'local type')
    return type
  }
  function decode(type, value) {
    if (types.has(type)) {
      checkValue(value,type,types,'enum value')
      return value.name
    }
    check(typeof value === primitive.get(type), 'local value')
    return value
  }
  function encode(type, value) {
    return types.has(type) ? {$variant:type,name:value} : value
  }

  function expression(node, scope, reads) {
    switch (node?.op) {
      case 'lit': {
        exact(node,['op','value'],'literal')
        const type = typeof node.value === 'boolean' ? 'bool' : 'str'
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
          return {type:'bool', get:env => (left.get(env) === right(env)) === (node.op === '==')}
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
    const expr = expression(node,scope,reads)
    check(expr.type === type, 'expression type')
    return expr.get
  }
  return {declared, decode, encode, compile}
}
