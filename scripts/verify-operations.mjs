// Operations profile of the installed package against the pinned native CLI.
// The copies under test/operations are byte-identical to the 0.38 examples.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {dirname,join,sep} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

// SHA-256 of the pinned files.
const pins={
  'calc.alula.json':'3d636667cdbde553847dbe27890e991e117a54cd59dd8c93d740afde919fded3',
  'calc-before-start.alula.test.json':'d797d96eff883e69032138cf4c88897260dc13440fed93a4e186142449b901aa',
  'calc-count-up.alula.test.json':'055c0807d683ac01071090236a4059a7081d31ea8ce6de5ce8f937c84ca14e05',
  'calc-missing-input.alula.test.json':'5b8d5af7f83df0e8b328353f8b36740a8141aef33f04e75ad0abf575691f5eaa',
  'calc-over-limit.alula.test.json':'fcc590f77862b6c13a82a2329a0f135cf23a40c67db53c2fad718d4aae0e2e48',
  // The host journal table: the CLI refuses the Calc codes without it.
  'journal.md':'728700484c6fc8396dc3de60406a488eb505c26e69f702b80929a15fe5a82bcd'
}
const official=['calc-before-start','calc-count-up','calc-missing-input','calc-over-limit']
const stepsOf=start=>start<3?1:0

// Replay through the operations profile. Every expected key is checked:
// the journal of each step fully, the listed data keys one by one.
export function replay(loadOperation,tree,scenario) {
  let last=null
  const run=loadOperation(tree).create({startAt:scenario.start_at})
  for(const step of scenario.steps) {
    assert.equal(step.do,'feed','unsupported step '+step.do)
    const expected=step.expect
    assert.ok(expected && typeof expected==='object','step without expect')
    for(const key of Object.keys(expected))
      assert.ok(['state','outcome','journal','data'].includes(key),'unknown expected key '+key)
    const actual=run.feed(step.event)
    last=actual
    for(const key of ['state','outcome','journal'])
      if(Object.hasOwn(expected,key)) assert.deepEqual(actual[key],expected[key],key)
    for(const [name,value] of Object.entries(expected.data??{}))
      assert.deepEqual(actual.data[name],value,'data.'+name)
  }
  return last
}

const report={ok:false,official:0,generated:0,wrongRefused:false}
const dir=mkdtempSync(join(tmpdir(),'Alula operations ')),fault=mkdtempSync(join(tmpdir(),'Alula operations wrong '))
try {
  const [app,cli,...rest]=process.argv.slice(2)
  assert.equal(rest.length,0,'usage: verify-operations.mjs ABS_APP ABS_CLI')
  const here=join(dirname(fileURLToPath(import.meta.url)),'..','test','operations')
  const bytes={}
  for(const [name,digest] of Object.entries(pins)) {
    bytes[name]=readFileSync(join(here,name))
    assert.equal(createHash('sha256').update(bytes[name]).digest('hex'),digest,'changed copy '+name)
  }
  const tree=JSON.parse(bytes['calc.alula.json'])
  const scenarios=official.map(name=>JSON.parse(bytes[name+'.alula.test.json']))
  assert.deepEqual(scenarios.map(s=>s.steps.length),[2,1,1,1])

  // start 0..100 by an independent formula: LIMIT is 3, a step adds twice STEP.
  const label='gen'
  const generated=[]
  for(let start=0;start<=100;start++) {
    const n=stepsOf(start)
    const count=start+n*4
    const counts=Array.from({length:n},(_,i)=>start+(i+1)*4)
    generated.push({kind:'test',machine:'Calc',name:'generated start '+start,start_at:1000,steps:[{do:'feed',
      event:{kind:'start',input:{start,label}},
      expect:{state:'Finish',outcome:'answer:'+count,
        journal:[{code:'started',params:{label}},
          ...counts.map(c=>({code:'stepped',params:{count:String(c)}})),
          {code:'reached_limit',params:{count:String(count)}}],
        data:{count,label,began:1000,log:counts.map(()=>'up'),table:n?{k:count}:{},stop:'done'}}}]})
  }
  assert.equal(generated[0].steps[0].expect.outcome,'answer:4')
  assert.deepEqual(generated[0].steps[0].expect.data.log,['up'])
  assert.equal(generated[2].steps[0].expect.outcome,'answer:6')
  assert.equal(generated[3].steps[0].expect.outcome,'answer:3')
  assert.deepEqual(generated[100].steps[0].expect.data.log,[])
  // A deliberately wrong expectation must be refused.
  const wrong=structuredClone(scenarios[1])
  wrong.steps[0].expect.outcome='answer:5'
  const files={}
  generated.forEach((s,i)=>{files['gen-'+String(i).padStart(3,'0')+'.alula.test.json']=s})
  for(const [name,value] of Object.entries(files)) writeFileSync(join(dir,name),JSON.stringify(value))
  writeFileSync(join(dir,'calc.alula.json'),bytes['calc.alula.json'])
  writeFileSync(join(dir,'journal.md'),bytes['journal.md'])
  const names=Object.keys(files).sort()
  writeFileSync(join(fault,'wrong.alula.test.json'),JSON.stringify(wrong))
  copyFileSync(join(dir,'calc.alula.json'),join(fault,'calc.alula.json'))
  copyFileSync(join(dir,'journal.md'),join(fault,'journal.md'))

  const native=(args,status=0)=>{
    const run=spawnSync(cli,args,{encoding:'utf8',timeout:120000})
    if(run.error) throw run.error
    assert.equal(run.status,status,run.stdout+run.stderr)
    return run.stdout.trim()
  }
  assert.equal(native(['version']),'alula 0.38.0 (Алула 0.38)')
  const machine=join(here,'calc.alula.json'),journal=join(here,'journal.md')
  for(const name of official) {
    assert.equal(native(['run',machine,join(here,name+'.alula.test.json'),'--journal',journal]),'ok')
    report.official++
  }
  const lines=native(['test',dir,'-v']).split(/\r?\n/)
  assert.equal(lines.pop(),'101 of 101 tests passed')
  assert.deepEqual(lines.sort(),names.map(n=>'ok '+join(dir,n)).sort())
  report.generated=generated.length
  report.wrongRefused=true

  // The JavaScript profile is optional until the package ships it.
  report.js='absent'
  const root=realpathSync(app)
  let entry
  try {
    entry=realpathSync(createRequire(join(root,'package.json')).resolve('alula/operation'))
  } catch {entry=null}
  if(entry) {
    assert.ok(entry.startsWith(join(root,'node_modules','alula')+sep),'alula/operation resolved outside the installed SDK')
    const {loadOperation}=await import(pathToFileURL(entry).href)
    const replayAll=()=>{
      for(const scenario of scenarios) replay(loadOperation,tree,scenario)
      for(const scenario of generated) replay(loadOperation,tree,scenario)
    }
    report.js='present'
    replayAll()
    assert.throws(()=>replay(loadOperation,tree,wrong))
    report.js='replayed'
  }
  report.ok=true
} catch(error) {report.error=error.stack;process.exitCode=1}
for(const path of [dir,fault]) rmSync(path,{recursive:true,force:true})
console.log(JSON.stringify(report))
