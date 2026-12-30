import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {load,loadDecision} from 'alula'
import {loadAdmission} from 'alula/admission'
import {admissionCases,admissionTree} from '../scripts/admission-cases.mjs'

test('Admission compares full observations and retains strict legacy errors',()=>{
  const run=loadAdmission(admissionTree)
  const typed=load(admissionTree)
  const named=loadDecision(admissionTree)
  for(const {input,expect} of admissionCases()) {
    const result=run(input)
    assert.deepEqual(result,expect)
    if(expect.journal.length) {
      assert.deepEqual(Object.keys(result.journal[0].params),['reason','field'])
      assert.throws(()=>typed(input),TypeError)
      const names=Object.fromEntries(Object.entries(input).map(([k,v])=>[k,v?.name]))
      const {field,reason}=expect.journal[0].params
      if(reason==='type') names[field]='Wrong'
      assert.throws(()=>named(names),TypeError)
    }
  }
})

test('Admission limits tree and input, isolates returned data and evaluates the supplied fork',()=>{
  for(const change of [t=>t.alula_version='0.39',t=>t.machine='Other',t=>t.revision++,
    t=>t.input.fields.reverse(),t=>t.types.variants[2].cases.push({name:'Other'})]) {
    const tree=structuredClone(admissionTree)
    change(tree)
    assert.throws(()=>loadAdmission(tree),TypeError)
  }
  const tree=structuredClone(admissionTree)
  const run=loadAdmission(tree)
  tree.states[0].rows[0].cond.right.name='Waiting'
  const {input,expect}=admissionCases()[2]
  assert.equal(loadAdmission(tree)(input).state,'NoWork')
  assert.deepEqual(run(input),expect)
  const bad=run({})
  bad.journal[0].params.reason='changed'
  assert.equal(run({}).journal[0].params.reason,'missing')
  let reads=0
  for(const invalid of [null,[],{...input,extra:true},{get backlog(){reads++}},{capacity:undefined}])
    assert.throws(()=>run(invalid),TypeError)
  assert.equal(reads,0)
})

const cli=process.env.ALULA_CLI_038
test('Admission observations replay on CLI 0.38 including ordered refusal controls',{skip:!cli},t=>{
  const dir=mkdtempSync(join(tmpdir(),'admission-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'case.alula.test.json')
  const tree=fileURLToPath(new URL('./admission/fixtures-038/choose.json',import.meta.url))
  const run=loadAdmission(admissionTree)
  function check(input,expect,status) {
    writeFileSync(file,JSON.stringify({kind:'test',machine:'Admission',name:'Admission observation',
      start_at:1000,steps:[{do:'feed',event:{kind:'start',input},expect}]}))
    const result=spawnSync(cli,['run',tree,file],{encoding:'utf8',timeout:10000})
    assert.equal(result.status,status,JSON.stringify({input,expect,out:result.stdout,err:result.stderr}))
    if(status) assert.match(result.stdout+result.stderr,/journal/i)
  }
  for(const {input} of admissionCases()) check(input,run(input),0)
  const input=admissionCases()[4].input
  for(const params of [{field:'capacity',reason:'missing'},{reason:'type',field:'capacity'}]) {
    const wrong=run(input)
    wrong.journal[0].params=params
    check(input,wrong,1)
  }
})
