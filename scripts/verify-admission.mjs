// Strict cross-project gate. Write a single JSON value only after a full
// native and JS pass. No implicit fixture, version negotiation or skips.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {loadDecision} from 'alula'
import {assertContract} from 'alula/contract'
import {admissionInterface} from './admission-interface.mjs'

const versions = new Map([
  ['0.35',{key:'ALULA_CLI_035',fixtures:'fixtures',pin:'10448ef533798c9f032c3516d6ba8dbf9ab13748'}],
  ['0.36',{key:'ALULA_CLI_036',fixtures:'fixtures-036',pin:'8e3c2db7be6a3fd42d910b3fb34fb4b696707548'}],
  ['0.37',{key:'ALULA_CLI_037',fixtures:'fixtures-037',pin:'082874013c7cb29de1cc1d4688cbd86c455d0065'}],
  ['0.38',{key:'ALULA_CLI_038',fixtures:'fixtures-038',pin:'0261e48beb5b87afe04dc3f2f96348b4c718c6bc'}]
])
const [version='0.36',...extraArgs] = process.argv.slice(2)
assert.ok(!extraArgs.length && versions.has(version), 'Expected an optional version: 0.35, 0.36, 0.37 or 0.38')
const {key,fixtures,pin} = versions.get(version)
const source = process.env.ALULA_SRC
const cli = process.env[key]
assert.ok(source && cli, 'ALULA_SRC and '+key+' are required')
const here = fileURLToPath(new URL('../test/admission/',import.meta.url))
const example = join(resolve(source),'examples','admission')
const data = join(here,fixtures)
const inputs = dir=>readdirSync(dir).filter(n=>/\.alula\.(md|test\.json)$/.test(n)).sort()
const files = inputs(data)
assert.equal(files.length,8)
assert.deepEqual(inputs(example),files,'Unexpected admission corpus')
for (const name of files) {
  const lf = path=>readFileSync(path,'utf8').replaceAll('\r\n','\n')
  assert.equal(lf(join(example,name)),lf(join(data,name)),'Admission source mismatch at '+name)
}

const run = spawnSync(process.execPath,['--test','--test-reporter=tap',join(here,'admission.test.mjs')],{
  env:{...process.env,ALULA_CLI_035:'',ALULA_CLI_036:'',ALULA_CLI_037:'',ALULA_CLI_038:'',[key]:resolve(cli)},encoding:'utf8',timeout:90000,maxBuffer:2**20
})
assert.equal(run.status,0,run.error?.message ?? (run.stderr+run.stdout).slice(-2500))
const report = run.stdout.replaceAll('\r','')
for (const expected of ['tests 6','pass 6','skipped 0','fail 0','cancelled 0','todo 0'])
  assert.ok(report.split('\n').includes('# '+expected),'Incomplete Admission check: '+expected)
const decide = assertContract(loadDecision(JSON.parse(readFileSync(join(data,'choose.json')))),admissionInterface(version))
const {profile,machine,revision,alula_version} = decide.describe()
const decisions = ['Empty','Waiting'].flatMap(backlog=>['Available','Full'].map(capacity=>{
  const {row,end,result} = decide.explain({backlog,capacity})
  return {backlog,capacity,row,end,result}
}))
const refusals = {}
for (const [name,input,native] of [
  ['missingCapacity',{backlog:'Waiting'},'refusal:NoResult'],
  ['extra',{backlog:'Waiting',capacity:'Full',allowed:true},'Defer']
]) {
  assert.throws(()=>decide(input),TypeError)
  refusals[name]={js:'TypeError',native}
}
console.log(JSON.stringify({profile,machine,revision,alula_version,corpus:pin,decisions,refusals,
  splitAdmission:{js:'unsupported',native:'Reserve'},native:{passed:6,total:6}}))
