import assert from 'node:assert/strict'
import {classifyTree} from './assess-diff.mjs'

export function controls(retained) {
  const tests=[]
  const drift=(name,expected,mutate,path)=>{
    const emitted=structuredClone(retained.tree)
    mutate(emitted)
    const bytes=Buffer.from(JSON.stringify(emitted,null,2))
    const result=classifyTree({retained,emitted,bytes})
    assert.equal(result.class,expected,name)
    if(path) assert.equal(result.differences.paths[0].path,path,name)
    if(name==='order') assert.ok(result.keyOrder.length>0)
    if(name==='format-and-field') assert.equal(result.formatChange,true)
    tests.push({name,expected,detected:true})
  }
  drift('whitespace','serialization_drift',()=>{})
  drift('order','serialization_drift',t=>{const kind=t.kind;delete t.kind;t.kind=kind})
  drift('format','version_label',t=>{t.alula_version='0.39'})
  drift('reorder-states','semantic_change',t=>t.states.reverse())
  drift('type','semantic_change',t=>{t.revision=String(t.revision)},'/revision')
  drift('missing','semantic_change',t=>{delete t.title},'/title')
  drift('format-and-field','semantic_change',t=>{t.alula_version='0.39';t['a/b~c']=true},'/a~1b~0c')
  drift('inherited-name','semantic_change',t=>{t.constructor=1},'/constructor')
  return tests
}
