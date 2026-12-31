// Run a real offline consumer of the tarball. Keep the test inputs separate
// from the install so package self-resolution cannot conceal a missing export.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const npm=process.env.npm_execpath
assert.ok(npm && basename(npm)==='npm-cli.js','Run npm run verify:package')
const env={...process.env}
for (const key of ['ALULA_CLI','ALULA_CLI_035','ALULA_CLI_036','ALULA_CLI_037','ALULA_CLI_038']) {
  assert.ok(env[key],key+' is required for package verification')
  env[key]=realpathSync(resolve(env[key]))
}
const installedTests=495
const space=mkdtempSync(join(tmpdir(),'alula installed '))
const app=join(space,'consumer')
function node(cwd,args,timeout=120000) {
  const result=spawnSync(process.execPath,args,{env,cwd,encoding:'utf8',timeout,maxBuffer:4*1024*1024})
  assert.equal(result.status,0,result.error?.message??(result.stderr+result.stdout).slice(-3800))
  return result.stdout
}
function pack(destination) {
  mkdirSync(destination)
  const [entry]=JSON.parse(node(root,[npm,'pack','--json','--offline','--ignore-scripts',
    '--pack-destination',destination]))
  assert.equal(entry.name,'alula')
  assert.equal(entry.filename,basename(entry.filename))
  assert.ok(entry.files.every(f=>!/^(?:scripts|test|fixtures)\//.test(f.path)))
  return join(destination,entry.filename)
}
try {
  const first=pack(join(space,'first')),second=pack(join(space,'second'))
  const bytes=readFileSync(first)
  assert.deepEqual(bytes,readFileSync(second),'archive differs between identical builds')
  mkdirSync(app)
  writeFileSync(join(app,'package.json'),JSON.stringify({name:'consumer',private:true,type:'module'}))
  node(app,[npm,'install','--offline','--ignore-scripts','--no-audit','--no-fund',
    '--no-save','--package-lock=false',first])
  node(app,['--input-type=module','-e',`
    import assert from 'node:assert/strict'
    import {realpathSync} from 'node:fs'
    import {fileURLToPath} from 'node:url'
    import {resolve} from 'node:path'
    for(const [name,file] of Object.entries({alula:'index','alula/session':'session','alula/chat':'chat','alula/echo':'echo','alula/variants':'variants','alula/nested':'nested','alula/pausable':'pausable','alula/gate':'gate','alula/lenses':'lenses','alula/verdict':'verdict','alula/keeper':'keeper','alula/retry':'retry','alula/admission':'admission','alula/operation':'operation','alula/local':'local','alula/contract':'contract'})){
      const expected=resolve('node_modules/alula/src/'+file+'.mjs')
      assert.equal(realpathSync(fileURLToPath(import.meta.resolve(name))),expected)
      await import(name)
    }
    for (const name of ['alula/src/machine.mjs','alula/package.json','alula/src/session.mjs'])
      assert.throws(()=>import.meta.resolve(name),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'})
  `])
  cpSync(join(root,'fixtures'),join(app,'fixtures'),{recursive:true})
  for (const helper of ['local-ranges.mjs','local-callbacks.mjs','local-vectors.mjs','local-integers.mjs','nested-cases.mjs','pausable-cases.mjs','gate-cases.mjs','lenses-cases.mjs','verdict-cases.mjs','keeper-cases.mjs','retry-cases.mjs','variant-cases.mjs','echo-cases.mjs','chat-trace.mjs','admission-cases.mjs','admission-interface.mjs','kanban-profile.mjs'])
    cpSync(join(root,'scripts',helper),join(app,'scripts',helper))
  // The data-only unit suite imports private shape helpers. All public
  // suites must run from the isolated installation, including legacy tests.
  cpSync(join(root,'test'),join(app,'test'),{
    recursive:true,filter:path=>path!==join(root,'test','data-only.test.mjs')
  })
  // Leave 30 seconds for packaging and installation inside the 240 s release budget.
  const report=node(app,['--test','--test-reporter=tap'],420000).split(/\r?\n/)
  for (const line of ['tests '+installedTests,'pass '+installedTests,'fail 0','cancelled 0','skipped 0','todo 0'])
    assert.ok(report.includes('# '+line),'Incomplete installed suite: '+line+'\n'+report.slice(-9).join('\n'))
  console.log(JSON.stringify({archive:basename(first),sha256:createHash('sha256').update(bytes).digest('hex'),
    identicalBuilds:2,tests:installedTests,skipped:0}))
} finally {
  rmSync(space,{recursive:true,force:true})
}
