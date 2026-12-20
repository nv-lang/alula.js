// A contract describes the host's expectations of a trusted loader result.
// Each collection is a named set inside its parent. Only the consumer's
// requirements are closed to extensions. New descriptive metadata is harmless.
import {dataOnlyCopy} from './shape.mjs'

const fields = [{name:null,type:null}]
const parties = [{name:null,id:null,kind:null,signals:[{name:null,fields}]}]
const input = {fields}
const types = {variants:[{name:null,cases:[{name:null}]}]}
const states = [{name:null,kind:null}]
const common = {profile:null,machine:null,revision:null,alula_version:null,ends:{result:null}}
const decision = 'alula/decision/1'
const session = 'alula/session/1'
const own = Object.hasOwn
const record = obj => obj !== null && typeof obj === 'object' && !Array.isArray(obj)
const at = (path,key) => /^[a-zA-Z_$][a-zA-Z_$0-9]*$/.test(key)
  ? path+'.'+key : path+'['+JSON.stringify(key)+']'

function fail(path,reason) {
  throw TypeError('Alula contract at '+path+': '+reason)
}

function named(items,path) {
  if (!Array.isArray(items)) fail(path,'expected a named array')
  const index = new Map()
  for (let i=0;i<items.length;i++) {
    const item = items[i]
    const location = path+'['+i+']'
    if (!record(item) || !own(item,'name') || typeof item.name !== 'string' || !item.name)
      fail(location+'.name','expected a nonempty name')
    if (index.has(item.name)) fail(location+'.name','duplicate name')
    index.set(item.name,{item,location})
  }
  return index
}

function compare(expected,actual,schema,path) {
  if (schema === null) {
    if (expected !== actual) fail(path,'value does not match the loaded machine')
  } else if (Array.isArray(schema)) {
    const wanted = named(expected,path)
    const found = named(actual,path)
    for (const [name,{item,location}] of wanted) {
      if (!found.has(name)) fail(location+'.name','name is absent from this scope')
      compare(item,found.get(name).item,schema[0],location)
    }
    for (const name of found.keys()) {
      if (!wanted.has(name)) fail(path,'missing requirement for '+JSON.stringify(name))
    }
  } else {
    if (!record(expected) || !record(actual)) fail(path,'expected a record')
    for (const key of Object.keys(expected)) {
      if (!own(schema,key)) fail(at(path,key),'unknown requirement')
    }
    for (const key of Object.keys(schema)) {
      if (!own(expected,key)) fail(at(path,key),'missing requirement')
      if (!own(actual,key)) fail(at(path,key),'missing field on the loaded machine')
      compare(expected[key],actual[key],schema[key],at(path,key))
    }
  }
}

// The caller supplies the output of loadDecision or loadSession, which may
// come from another installed copy. Do not pass an untrusted implementation.
export function assertContract(loaded,expected) {
  const wanted = dataOnlyCopy(expected)
  if (!record(wanted)) fail('$','expected a record')
  const describe = loaded && Object.getOwnPropertyDescriptor(loaded,'describe')?.value
  if (typeof describe !== 'function') fail('$','expected a decision or a session factory')
  const actual = describe.call(loaded)
  if (!record(actual) || ![decision,session].includes(actual.profile) || actual.profile !== wanted.profile)
    fail('$.profile','unsupported or mismatched profile')
  const schema = {...common,input,types,parties}
  if (actual.profile === decision) {
    if (typeof loaded !== 'function') fail('$','expected a decision')
    if (!own(wanted,'parties')) wanted.parties = []
    if (own(wanted,'states') || own(wanted,'initial')) Object.assign(schema,{initial:null,states})
  } else {
    if (typeof loaded.create !== 'function' || typeof loaded.resume !== 'function')
      fail('$','expected a session factory')
    Object.assign(schema,{initial:null,states})
    // Hosts reading snapshot().data can name the whole data surface.
    // Older hosts may intentionally depend only on signals and states.
    if (own(wanted,'data')) schema.data = fields
    if (!own(wanted,'input')) wanted.input = {fields:[]}
    if (!own(wanted,'types')) wanted.types = {variants:[]}
  }
  compare(wanted,actual,schema,'$')
  return loaded
}
