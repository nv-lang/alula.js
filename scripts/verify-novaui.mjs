// Run only the reviewed consumer archive, in a fresh directory per layout.
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const [previous,current,output]=process.argv.slice(2)
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const digest='ecece502b0b67d3931135071e9a84fc6ecf0e2932a55add2b8b31b9240ca7c30'
const commit='497db13d4bf55339a32208f7799cbc856e31950e'
const report={ok:false,commit,digest,layouts:[],transfers:[]}
const pkg=app=>realpathSync(join(app,'node_modules/alula'))
const layouts={checkout:realpathSync('.'),npm:pkg(current)}
const archive=readFileSync(process.env.ALULA_NOVA_UI_ARCHIVE)

async function consumer(dir,sdk) {
  const folder=join(dir,'examples/kanban')
  const module=name=>import(pathToFileURL(join(folder,name+'.mjs')))
  const {alulaExport}=await module('sdk')
  const {approvals}=await module('approvals')
  const {session}=await import(alulaExport(sdk,'alula/session'))
  const tree=JSON.parse(readFileSync(join(folder,'native-move/expiry.json')))
  return approvals(()=>session(tree))
}

async function transfer(dir,from,to) {
  const source=await consumer(dir,from)
  const target=await consumer(dir,to)
  for(const card of [0,1,2]) source.propose(1,card,'Start')
  assert.equal(source.resolve(1,'confirm').status,'approved')
  const saved=JSON.parse(JSON.stringify(source.snapshot()))
  target.restore(saved)
  assert.deepEqual(target.snapshot(),saved)
  assert.equal(target.resolve(1,'confirm'),null)
  assert.equal(target.resolve(2,'cancel').status,'cancelled')
  assert.equal(target.resolve(3,'expiry').status,'expired')
  const final=target.snapshot()
  const wrong=structuredClone(final)
  wrong.entries[1].id=1
  assert.throws(()=>target.restore(wrong),/Invalid proposal ID/)
  assert.deepEqual(target.snapshot(),final)
  source.restore(final)
  for (const id of [1,2,3]) assert.equal(source.resolve(id,'confirm'),null)
  assert.deepEqual(source.snapshot(),final)
  return final.entries.map(e=>e.status)
}

try {
  assert.equal(sha(archive),digest,'Unreviewed NovaUI archive')
  assert.equal(execFileSync('git',['get-tar-commit-id'],{input:archive.subarray(0,1024),encoding:'utf8'}).trim(),commit)
  for(const [layout,root] of Object.entries(layouts)) {
    const dir=mkdtempSync(join(tmpdir(),'Alula UI '))
    try {
      execFileSync('tar',['xf','-','-C',dir],{input:archive})
      const files=['examples','tests'].flatMap(base=>readdirSync(join(dir,base),{recursive:true})
        .filter(f=>f.endsWith('.test.mjs')).map(f=>join(base,f))).sort()
      assert.equal(files.length,90)
      const env={...process.env,ALULA_JS:root,ALULA_CLI:process.env.ALULA_CLI_036}
      const run=spawnSync(process.execPath,['--test','--test-reporter=tap',...files],
        {cwd:dir,env,timeout:105000,encoding:'utf8',maxBuffer:16*1024**2})
      writeFileSync(join(output,'novaui-'+layout+'.tap'),run.stdout??'')
      if(run.error) throw run.error
      assert.equal(run.status,0,run.stderr || 'See NovaUI TAP for '+layout)
      const counts={}
      for(const [key,expected] of Object.entries({tests:895,pass:895,fail:0,cancelled:0,skipped:0,todo:0})) {
        const summary=run.stdout.split('\n').filter(line=>line.startsWith('# '+key+' '))
        assert.deepEqual(summary,['# '+key+' '+expected])
        counts[key]=expected
      }
      assert.match(run.stdout,/^ok \d+ - Kanban uses the public module paths/m)
      report.layouts.push({layout,files:files.length,...counts})
      const old=pkg(previous)
      for(const [direction,a,b] of [['upgrade',old,root],['rollback',root,old]])
        report.transfers.push({layout,direction,statuses:await transfer(dir,a,b)})
    } finally {rmSync(dir,{recursive:true,force:true})}
  }
  report.ok=true
} catch(error) {report.error=error.stack;process.exitCode=1}
console.log(JSON.stringify(report))
