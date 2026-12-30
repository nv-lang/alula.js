import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const script=fileURLToPath(new URL('./verify-fallback.mjs',import.meta.url))
for (const [role,paths] of [['previous',['./previous',process.cwd()]],['current',[process.cwd(),'./current']]]) {
  const run=spawnSync(process.execPath,[script,...paths],{encoding:'utf8',timeout:5000})
  assert.equal(run.status,1,run.stderr)
  const report=JSON.parse(run.stdout)
  assert.equal(report.ok,false)
  assert.deepEqual(report.attempts,[])
  assert.equal(report.error.split('\n')[0],'Error: absolute_path: '+role+' SDK')
}
console.log(JSON.stringify({ok:true,refusals:2}))
