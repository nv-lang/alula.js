// Compare a retained and an emitted machine tree by JSON path, then name
// the kind of change. Paths are reported whatever the version labels say,
// so a format change is diagnosed before anyone decides what it means.
import {isDeepStrictEqual} from 'node:util'

export const CLASSES=['identical','serialization_drift','version_label','semantic_change','not_a_tree']
const LABEL='/alula_version'
const isRecord=value => value!==null&&typeof value==='object'&&!Array.isArray(value)
const typeOf=value => Array.isArray(value) ? 'array' : value===null ? 'null' : typeof value
const preview=(value,keep=160) => {
  const text=JSON.stringify(value)??String(value)
  return text.length>keep ? text.slice(0,keep)+'…' : text
}

// Canonical JSON: sorted object keys, preserved array order.
export const canonical=value => Array.isArray(value) ? value.map(canonical)
  : isRecord(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key,canonical(value[key])])) : value

// Every differing path with a short preview of both sides. `ignore` names a
// path that is counted separately and never takes room in `paths`.
export function jsonPaths(retained,emitted,{limit=64,ignore=LABEL}={}) {
  const report={total:0,ignored:0,truncated:false,paths:[]}
  const add=(kind,path,a,b) => {
    if (path===ignore) { report.ignored++; return }
    if (report.paths.length<limit) report.paths.push({kind,path,retained:preview(a),emitted:preview(b)})
    else report.truncated=true
    report.total++
  }
  const walk=(a,b,path) => {
    if (typeOf(a)!==typeOf(b)) return add('type',path,a,b)
    if (typeOf(a)==='array') {
      for (let i=0;i<Math.max(a.length,b.length);i++) {
        const at=path+'/'+i
        if (i>=a.length) add('added',at,undefined,b[i])
        else if (i>=b.length) add('removed',at,a[i],undefined)
        else walk(a[i],b[i],at)
      }
    } else if (typeOf(a)==='object') {
      for (const key of new Set([...Object.keys(a),...Object.keys(b)])) {
        const at=path+'/'+key.replace(/~/g,'~0').replace(/\//g,'~1')
        if (!Object.hasOwn(a,key)) add('added',at,undefined,b[key])
        else if (!Object.hasOwn(b,key)) add('removed',at,a[key],undefined)
        else walk(a[key],b[key],at)
      }
    } else if (a!==b) add('changed',path,a,b)
  }
  walk(retained,emitted,'')
  return report
}

// Objects whose keys are the same but ordered differently, counted by path.
export function keyOrderPaths(a,b,path='',out=[]) {
  if (isRecord(a)&&isRecord(b)) {
    const ka=Object.keys(a),kb=Object.keys(b)
    if (ka.length===kb.length&&isDeepStrictEqual([...ka].sort(),[...kb].sort())&&!isDeepStrictEqual(ka,kb)) out.push(path||'/')
    for (const key of ka) if (Object.hasOwn(b,key)) keyOrderPaths(a[key],b[key],path+'/'+key.replace(/~/g,'~0').replace(/\//g,'~1'),out)
  } else if (Array.isArray(a)&&Array.isArray(b)) a.forEach((item,i) => { if (i<b.length) keyOrderPaths(item,b[i],path+'/'+i,out) })
  return out
}

// Name the change. `bytes` are what the compiler wrote; equal bytes mean an
// identical tree even when its label is unsupported by the SDK.
export function classifyTree({retained,emitted,bytes,limit=64}) {
  const bytesEqual=Buffer.isBuffer(bytes)&&bytes.equals(retained.bytes)
  if (!isRecord(emitted)) return {class:'not_a_tree',bytesEqual,canonicalEqual:false,label:undefined,differences:jsonPaths(retained.tree,emitted,{limit}),keyOrder:[]}
  const differences=jsonPaths(retained.tree,emitted,limit)
  const canonicalEqual=isDeepStrictEqual(canonical(retained.tree),canonical(emitted))
  const keyOrder=canonicalEqual?keyOrderPaths(retained.tree,emitted):[]
  const rest=value => { const copy=canonical(value); delete copy.alula_version; return copy }
  const restEqual=isDeepStrictEqual(rest(retained.tree),rest(emitted))
  // Identical bytes; or only serialization; or only the version label; or content.
  const kind=bytesEqual?'identical'
    :differences.total===0&&canonicalEqual?'serialization_drift'
    :differences.total===0&&restEqual?'version_label'
    :'semantic_change'
  return {class:kind,bytesEqual,canonicalEqual,label:emitted.alula_version,retainedLabel:retained.tree.alula_version,
    differences,keyOrder,formatChange:!bytesEqual&&differences.ignored>0}
}
