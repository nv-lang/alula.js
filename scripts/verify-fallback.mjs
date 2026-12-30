// Isolated canary. Only a temporary selector changes, never release pins.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {isAbsolute,join} from 'node:path'
import {tmpdir} from 'node:os'
import {installedSDK} from './installed-sdk.mjs'

const [previous,current]=process.argv.slice(2)
const dir=mkdtempSync(join(tmpdir(),'Alula canary '))
const file=join(dir,'active.json')
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
const report={ok:false,attempts:[]}
function select(target) {
  writeFileSync(file+'.new',JSON.stringify(target))
  renameSync(file+'.new',file)
}
function reopen() {
  const target=JSON.parse(readFileSync(file))
  assert.equal(sha(target.cli),target.digest)
  return target
}
const route=(app,path)=>({app,cli:realpathSync(path),digest:sha(path)})
function probe(expectSuccess=true) {
  const {app,cli,digest}=reopen()
  const run=spawnSync(process.execPath,['--expose-gc','scripts/verify-probe.mjs',app,cli],
    {encoding:'utf8',timeout:45000})
  if(run.error) throw run.error
  const result=JSON.parse(run.stdout)
  assert.equal(run.status,result.ok?0:1,run.stderr)
  if ((!result.cli || (expectSuccess && !result.ok)) && result.reason) throw new Error(result.reason.code + ': ' + result.reason.detail)
  assert.equal(result.cli.sha256,digest)
  if(result.ok) assert.equal(result.checks,291)
  return result
}

// Run the real compiler, but corrupt one successful behavioral response.
function faultyCLI(mode) {
  const path=join(dir,mode)
  writeFileSync(path,`#!/usr/bin/env node
const args=process.argv.slice(2)
const r=require('node:child_process').spawnSync(process.env.ALULA_CLI_038,args)
if ('${mode}'==='tree' && args[0]==='compile' && r.status===0) {
  const fs=require('node:fs'), path=args[args.indexOf('-o')+1]
  const tree=JSON.parse(fs.readFileSync(path))
  tree.alula_version='0.39'
  fs.writeFileSync(path,JSON.stringify(tree))
}
process.stderr.write(r.stderr)
process.stdout.write('${mode}'==='answer' && args[0]==='run' && r.status===0 ? 'wrong\\n' : r.stdout)
process.exitCode=r.status??1
`,{mode:0o700})
  return path
}

try {
  for (const [role,path] of [['previous',previous],['current',current]]) {
    if (!path || !isAbsolute(path)) throw new Error('absolute_path: '+role+' SDK')
  }
  const stable=route(previous,process.env.ALULA_CLI_038)
  select(stable)
  assert.equal(probe().ok,true)
  const tree=JSON.parse(readFileSync('test/native-session/fixtures/038/move.json'))
  const session=(await installedSDK(previous)).loadSession(tree).create()
  assert.equal(session.transition('drop','order-123').status,'applied')
  const history=join(dir,'order.json')
  writeFileSync(history,JSON.stringify({checkpoint:session.checkpoint(),effects:[]}))
  const initial=sha(history)
  async function resume() {
    const {app}=reopen()
    const {checkpoint}=JSON.parse(readFileSync(history))
    return (await installedSDK(app)).loadSession(tree).resume(checkpoint)
  }
  async function stage(candidate) {
    const before=reopen()
    let accepted=false
    try {
      select(candidate)
      const result=probe(false)
      if(!result.ok) return result.reason.code
      const dry=await resume()
      assert.equal(dry.transition('confirm').snapshot.answer,'order-123')
      accepted=true
      return 'accepted'
    } finally {
      if(!accepted) select(before)
    }
  }
  for(const [cli,reason] of [[process.env.ALULA_CLI_037,'cli_format'],[faultyCLI('tree'),'compile_format'],[faultyCLI('answer'),'native_decision_differs']]) {
    const candidate=route(current,cli)
    const actual=await stage(candidate)
    assert.equal(actual,reason)
    assert.deepEqual(reopen(),stable)
    assert.equal(sha(history),initial)
    assert.deepEqual((await resume()).checkpoint(),session.checkpoint())
    assert.equal(probe().ok,true)
    report.attempts.push({digest:candidate.digest,reason:actual,restored:stable.digest})
  }
  const upgraded=route(current,stable.cli)
  assert.equal(await stage(upgraded),'accepted')
  assert.deepEqual(reopen(),upgraded)
  assert.equal(sha(history),initial)
  const live=await resume()
  const result=live.transition('confirm')
  assert.equal(result.status,'applied')
  assert.equal(result.snapshot.answer,'order-123')
  writeFileSync(history,JSON.stringify({checkpoint:live.checkpoint(),effects:[result.snapshot.answer]}))
  select(stable)
  assert.equal((await resume()).transition('confirm').status,'ignored')
  assert.deepEqual(JSON.parse(readFileSync(history)).effects,['order-123'])
  report.effects=1
  report.ok=true
} catch(error) {report.error=error.stack;process.exitCode=1}
finally {rmSync(dir,{recursive:true,force:true})}
console.log(JSON.stringify(report))
