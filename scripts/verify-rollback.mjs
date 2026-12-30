// Install the previous and candidate archives as separate offline consumers
// and run the Move session across them. Both archives share a version string,
// so each is reported by file name and SHA-256. Returns a JSON-compatible
// report; nothing is published and no lifecycle script runs.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {basename,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
export const rollbackVersions=['036','037','038']
const publicImports={alula:'index','alula/session':'session','alula/contract':'contract'}
const card=v=>'card-'+v
const save=run=>JSON.parse(JSON.stringify(run.checkpoint()))
// Only a TypeError is a refusal. Anything else is a defect and propagates.
function refused(fn) {
  try {fn()} catch (error) {
    if (error instanceof TypeError) return true
    throw error
  }
  return false
}

// The host side of the convention. The ledger is filled by dispatch itself, so
// an operation ID sends its effect at most once.
function host(run,ledger,effects) {
  const confirm=id=>{
    if (ledger.has(id)) return {status:'ignored',by:'ledger'}
    const result=run.transition('confirm')
    if (result.status==='applied' && result.row!==null && result.snapshot.answer!==null) {
      ledger.add(id)
      effects.push({id,answer:result.snapshot.answer})
    }
    return result
  }
  return {run,confirm,retry:()=>run.transition('confirm')}
}

export async function verifyRollback({candidate,previous}) {
  const npm=process.env.npm_execpath
  assert.ok(npm && basename(npm)==='npm-cli.js','Run npm run verify:rollback')
  const checks=[]
  const check=(name,run)=>{
    try {
      const detail=run()
      checks.push({name,status:'passed',...(detail===undefined ? {} : {detail})})
    } catch (error) {checks.push({name,status:'failed',detail:error.message})}
  }
  const report={ok:false,checks,
    archive:Object.fromEntries([['candidate',candidate],['previous',previous]].map(([role,file])=>
      [role,{file:basename(file),sha256:createHash('sha256').update(readFileSync(file)).digest('hex')}]))}
  const finish=()=>{
    report.counts={passed:checks.filter(c=>c.status==='passed').length,failed:checks.filter(c=>c.status==='failed').length}
    report.ok=checks.length>0 && report.counts.failed===0
    return report
  }
  const space=mkdtempSync(join(tmpdir(),'alula rollback '))
  try {
    // Separate consumers: neither installation can resolve into the other.
    const install=async(role,file)=>{
      const dir=join(space,role)
      mkdirSync(dir)
      writeFileSync(join(dir,'package.json'),JSON.stringify({private:true,type:'module'}))
      const result=spawnSync(process.execPath,[npm,'install','--offline','--ignore-scripts','--no-audit',
        '--no-fund','--no-save','--package-lock=false',realpathSync(file)],
        {cwd:dir,encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024})
      assert.equal(result.status,0,role+' install: '+(result.error?.message ?? result.stderr+result.stdout).slice(-2000))
      const req=createRequire(join(dir,'package.json'))
      const sdk={dir,paths:{}}
      for (const [name,entry] of Object.entries(publicImports)) {
        sdk.paths[name]=realpathSync(req.resolve(name))
        assert.equal(sdk.paths[name],join(dir,'node_modules','alula','src',entry+'.mjs'),name+' escapes its install')
        Object.assign(sdk,await import(pathToFileURL(sdk.paths[name])))
      }
      return sdk
    }
    const prior=await install('previous',previous),next=await install('candidate',candidate)
    const trees={}
    for (const version of rollbackVersions)
      trees[version]=JSON.parse(readFileSync(join(root,'test','native-session','fixtures',version,'move.json'),'utf8'))
    const supports=sdk=>rollbackVersions.filter(v=>!refused(()=>sdk.loadSession(trees[v])))
    report.supported={previous:supports(prior),candidate:supports(next)}

    check('previous and candidate expose distinct public imports',()=>{
      for (const [name,entry] of Object.entries(publicImports)) {
        assert.notEqual(prior.paths[name],next.paths[name])
        for (const sdk of [prior,next]) assert.equal(sdk.paths[name],join(sdk.dir,'node_modules','alula','src',entry+'.mjs'))
      }
      for (const [role,sdk] of [['previous',prior],['candidate',next]])
        for (const v of report.supported[role]) assert.equal(sdk.loadSession(trees[v]).describe().profile,'alula/session/1')
      return [...Object.keys(publicImports)].join(' ')
    })
    check('candidate keeps every tree that previous supports',()=>{
      for (const v of report.supported.previous) assert.ok(report.supported.candidate.includes(v),v)
      return JSON.stringify(report.supported)
    })
    const shared=report.supported.previous.filter(v=>report.supported.candidate.includes(v))
    check('previous and candidate share a Move tree',()=>assert.ok(shared.length,JSON.stringify(report.supported)))
    if (!shared.length) return finish()

    // Pending records written by each SDK on every tree it reads.
    const pending=[]
    for (const [by,sdk] of [['previous',prior],['candidate',next]])
      for (const v of report.supported[by]) {
        const run=sdk.loadSession(trees[v]).create()
        assert.equal(run.transition('drop',card(v)).status,'applied')
        pending.push({by,version:v,record:save(run)})
      }
    // The same machine name does not join histories: only the exact tree text does.
    const changed={...trees[shared[0]],revision:trees[shared[0]].revision+1}
    for (const {by,version,record} of pending) {
      for (const [role,sdk] of [['previous',prior],['candidate',next]]) {
        const others=[...report.supported[role].filter(v=>v!==version).map(v=>[v,trees[v]]),
          ...(report.supported[role].includes(version) ? [['changed',changed]] : [])]
        if (others.length) check(`${version} record from ${by} is refused by ${role} on other trees`,()=>{
          for (const [name,tree] of others) assert.ok(refused(()=>sdk.loadSession(tree).resume(record)),name)
          return others.map(([name])=>name).join(' ')
        })
      }
      check(`${version} record from ${by} is refused on an invalid state`,()=>
        assert.ok(refused(()=>(by==='previous' ? next : prior).loadSession(trees[version]).resume({...record,state:'Absent'}))))
    }

    // Pending with old, confirmed with new, completed record saved from the run that
    // confirmed and restored with old. Both hosts share one ledger. Returns the
    // dispatched effects and the repeated confirms for separate assertions.
    const roundTrip=(oldSdk,newSdk,v)=>{
      const record=pending.find(p=>p.by==='previous' && p.version===v).record
      const ledger=new Set(),effects=[],retries=[]
      const sent=host(newSdk.loadSession(trees[v]).resume(record),ledger,effects)
      const done=sent.confirm('op-1')
      assert.equal(done.status,'applied'); assert.equal(done.snapshot.answer,card(v))
      const back=host(oldSdk.loadSession(trees[v]).resume(save(sent.run)),ledger,effects)
      retries.push(back.confirm('op-1'),back.retry())
      // A host without its ledger relies on the SDK status alone.
      retries.push(host(newSdk.loadSession(trees[v]).resume(save(sent.run)),new Set(),effects).confirm('op-1'))
      assert.deepEqual(back.run.snapshot(),done.snapshot)
      // A replay of the pending record is applied again: only the ledger stops it.
      assert.equal(host(oldSdk.loadSession(trees[v]).resume(record),new Set(),[]).confirm('op-1').status,'applied')
      return {effects,retries}
    }
    for (const v of shared) {
      check(`Move ${v}: repeated confirms are ignored after the completed record returns to previous`,()=>{
        const {retries}=roundTrip(prior,next,v)
        assert.deepEqual(retries.map(r=>r.status),['ignored','ignored','ignored'])
        return {ignoredRetries:retries.length}
      })
      check(`Move ${v}: one effect is dispatched across previous and candidate`,()=>{
        const {effects}=roundTrip(prior,next,v)
        assert.deepEqual(effects,[{id:'op-1',answer:card(v)}])
        return {effects:effects.length}
      })
    }
    // Negative control: a disposable copy of the candidate applies confirm on the
    // end state. The same flow must then dispatch the effect a second time.
    const broken=join(space,'mutant')
    cpSync(join(next.dir,'node_modules'),join(broken,'node_modules'),{recursive:true})
    const target=join(broken,'node_modules','alula','src','session.mjs')
    const source=readFileSync(target,'utf8')
    const needle="status: row ? 'applied' : 'ignored', from, row: row?.n ?? null,"
    check('control: the confirm mutation applies exactly once',()=>{
      assert.equal(source.split(needle).length,2)
      writeFileSync(target,source.replace(needle,"status: 'applied', from, row: 1,"))
    })
    const mutant={}
    for (const name of Object.keys(publicImports))
      Object.assign(mutant,await import(pathToFileURL(createRequire(join(broken,'package.json')).resolve(name))))
    for (const v of shared)
      check(`control Move ${v}: a copy that applies confirm on the end state dispatches a duplicate effect`,()=>{
        const {effects,retries}=roundTrip(prior,mutant,v)
        assert.deepEqual(retries.map(r=>r.status),['ignored','ignored','applied'])
        assert.deepEqual(effects,[{id:'op-1',answer:card(v)},{id:'op-1',answer:card(v)}])
        return {effects:effects.length,repeated:retries[2].status}
      })
    // A tree only the candidate reads: the previous SDK refuses the tree and the record.
    for (const v of report.supported.candidate.filter(v=>!report.supported.previous.includes(v))) {
      const point=pending.find(p=>p.by==='candidate' && p.version===v).record
      check(`Move ${v}: previous refuses the tree and record, candidate continues`,()=>{
        assert.ok(refused(()=>prior.loadSession(trees[v])))
        for (const w of report.supported.previous) assert.ok(refused(()=>prior.loadSession(trees[w]).resume(point)),w)
        assert.equal(next.loadSession(trees[v]).resume(point).transition('confirm').snapshot.answer,card(v))
        const fresh=next.loadSession(trees[v]).create()
        assert.equal(fresh.transition('drop','new').status,'applied')
        assert.equal(next.loadSession(trees[v]).resume(save(fresh)).transition('confirm').snapshot.answer,'new')
      })
    }
    return finish()
  } catch (error) {
    checks.push({name:'rollback verification crashed',status:'failed',detail:error.stack ?? error.message})
    return finish()
  } finally {
    rmSync(space,{recursive:true,force:true})
  }
}

if (process.argv[1] && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [candidate,previous]=process.argv.slice(2)
  const report=await verifyRollback({candidate,previous})
  console.log(JSON.stringify(report,null,2))
  process.exit(report.ok ? 0 : 1)
}
