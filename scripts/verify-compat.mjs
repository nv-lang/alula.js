// Standalone compiler review. A new upstream tag may already block release.
import {checkInstallation} from './check-installation.mjs'
// Never install a downloaded compiler or write a release success marker.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {verifyCompiler} from './compiler-checks.mjs'

const [input,destination,...extra] = process.argv.slice(2)
assert.ok(input && destination && !extra.length, 'npm run verify:compat -- CLI NEW_REPORT_DIR')
const npm = process.env.npm_execpath
assert.ok(npm && basename(npm)==='npm-cli.js', 'Run through npm')
assert.equal(process.versions.node.split('.')[0],'24')
const root = fileURLToPath(new URL('../',import.meta.url))
const output = resolve(destination)
const cli = realpathSync(input)
const sha256 = file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const save = (name,data)=>writeFileSync(join(output,name+'.json'),JSON.stringify(data,null,2)+'\n')

function run(cwd,command,args,{input,stage}={}) {
  const result = spawnSync(command,args,{cwd,input,timeout:240000,maxBuffer:16*1024**2})
  if (stage && result.stdout?.length) writeFileSync(join(output,stage+'.json'),result.stdout)
  if (result.stderr?.length) process.stderr.write(result.stderr)
  if (result.error) throw result.error
  if (result.status!==0) throw new Error((stage ?? command)+' failed with '+(result.signal ?? result.status))
  return result.stdout
}
const git = (...args)=>run(root,'git',args).toString().trim()
assert.equal(git('status','--porcelain'),'','Run from a clean checkout')
const commit = git('rev-parse','HEAD')
mkdirSync(output)
const temp = mkdtempSync(join(tmpdir(),'Alula compatibility '))
const source = join(temp,'source')
const app = join(temp,'consumer')
const report = {ok:false,commit,node:process.version,cli:{path:cli,sha256:sha256(cli)},passed:[]}
try {
  mkdirSync(source)
  run(source,'tar',['-xf','-'],{input:run(root,'git',['archive','--format=tar',commit])})
  const [pkg] = JSON.parse(run(source,process.execPath,[npm,'pack','--json','--offline','--ignore-scripts',
    '--pack-destination',output]))
  const archive = join(output,basename(pkg.filename))
  report.sdk = {filename:basename(archive),sha256:sha256(archive)}
  mkdirSync(app)
  writeFileSync(join(app,'package.json'),'{"private":true}')
  run(app,process.execPath,[npm,'install','--offline','--ignore-scripts','--no-audit','--no-fund',
    '--package-lock=false','--no-save',archive])
  report.sdk.verifiedFiles = checkInstallation(app, archive)
  function check(stage,...args) {
    report.stage = stage
    const data = JSON.parse(run(source,process.execPath,args,{stage}))
    assert.equal(data.ok,true)
    report.passed.push(stage)
    return data
  }
  report.cases = verifyCompiler(check,app,cli,report.cli)
  assert.equal(sha256(archive),report.sdk.sha256)
  report.ok = true
  delete report.stage
} catch (error) {
  report.error = error.message
  process.exitCode = 1
} finally {
  rmSync(temp,{recursive:true,force:true})
  save('compatibility',report)
  console.log(JSON.stringify(report))
}
