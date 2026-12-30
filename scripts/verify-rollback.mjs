// Install the previous and candidate archives as separate offline consumers
// and run the Move session across them. The archives share a version string,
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
const session='alula/session/1'
const exports={alula:'index','alula/session':'session','alula/contract':'contract'}
const refused=fn=>{
  try {fn()} catch (error) {return error instanceof TypeError ? error.message : 'not a TypeError: '+error}
  return null
}
const save=run=>JSON.parse(JSON.stringify(run.checkpoint()))
const why=message=>({status:'failed',detail:message})

// The host side of the convention: an effect is sent once per operation ID and
// only for a transition that really selected a row and produced an answer.
function host(run,ledger=new Set(),effects=[]) {
  const dispatch=result=>{
    if (result.status==='applied' && result.row!==null && result.snapshot.answer!==null)
      effects.push(result.snapshot.answer)
    return result
  }
    return {effects,run,
    confirm:id=>ledger.has(id) ? {status:'ignored',ledger:true} :
      dispatch(run.transition('confirm')),dispatch}
}

export async function verifyRollback({candidate,previous}) {
  const checks=[]
  const check=(name,run)=>{
    try {const detail=run(); checks.push({name,status:'passed',...(detail===undefined ? {} : {detail})})}
    catch (error) {checks.push({name,...why(error.message)})}
  }
  const report={ok:false,checks,
    counts:{passed:0,failed:0,skipped:0},
    archive:{candidate:basename(candidate),previous:basename(previous)}}
  const finish=()=>{
    for (const {status} of checks) report.counts[status]++
    report.ok=checks.length>0 && report.counts.failed===0
    return report
  }
  for (const [role,file] of Object.entries({candidate,previous}))
    report.archive[role]+=' sha256 '+createHash('sha256').update(readFileSync(file)).digest('hex')
  // Under npm run use the same npm; a direct run falls back to the one on PATH.
  const npm=process.env.npm_execpath
  const [command,npmArgs]=npm ? [process.execPath,[npm]] : ['npm',[]]
  const space=mkdtempSync(join(tmpdir(),'alula rollback '))
  try {
    // Separate consumers: neither installation can resolve into the other.
    const installs={}
    for (const [role,file] of [['previous',previous],['candidate',candidate]]) {
      const dir=join(space,role)
      mkdirSync(dir)
      writeFileSync(join(dir,'package.json'),JSON.stringify({private:true,type:'module'}))
      const result=spawnSync(command,[...npmArgs,'install','--offline','--ignore-scripts','--no-audit',
        '--no-fund','--no-save','--package-lock=false',realpathSync(file)],
        {cwd:dir,encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024})
      if (result.status!==0) {
        checks.push({name:role+' installs offline without scripts',
          ...why(result.error?.message ?? (result.stderr+result.stdout).slice(-2000))})
        return finish()
      }
      const req=createRequire(join(dir,'package.json'))
      const paths={}
      for (const [name,file] of Object.entries(exports)) {
        const url=pathToFileURL(req.resolve(name))
        paths[name]=realpathSync(fileURLToPath(url))
        assert.equal(paths[name],join(dir,'node_modules','alula','src',file+'.mjs'),name+' escapes its install')
        Object.assign(installs[role] ??= {},await import(url))
      }
      installs[role].paths=paths
    }
    const prior=installs.previous,next=installs.candidate
    const trees={}
    for (const version of rollbackVersions)
      trees[version]=JSON.parse(readFileSync(join(root,'test','native-session','fixtures',version,'move.json'),'utf8'))
    report.supported={}
    for (const [role,sdk] of [['previous',prior],['candidate',next]]) {
      report.supported[role]=rollbackVersions.filter(v=>!refused(()=>sdk.loadSession(trees[v])))
      check(role+' exposes distinct public imports of alula, alula/session and alula/contract',()=>{
        for (const name of Object.keys(exports)) {
          assert.notEqual(sdk.paths[name],(role==='previous' ? next : prior).paths[name],name)
          assert.equal(realpathSync(sdk.paths[name]),join(space,role,'node_modules','alula','src',exports[name]+'.mjs'))
        }
        for (const v of report.supported[role])
          assert.equal(sdk.loadSession(trees[v]).describe().profile,session)
        return report.supported[role].join(' ')
      })
    }
    const shared=rollbackVersions.filter(v=>report.supported.previous.includes(v) && report.supported.candidate.includes(v))
    check('previous and candidate share a Move tree',()=>{
      assert.ok(shared.length,'no common session tree: '+JSON.stringify(report.supported))
      return shared.join(' ')
    })
    if (!shared.length) return finish()

    // Pending records written by each SDK on every tree it reads.
    const pending=[]
    const start=(sdk,v,card)=>{
      const run=sdk.loadSession(trees[v]).create()
      assert.equal(run.transition('drop',card).status,'applied')
      return save(run)
    }
    for (const [role,sdk] of [['previous',prior],['candidate',next]])
      for (const v of report.supported[role]) pending.push({by:role,version:v,record:start(sdk,v,'card-'+v)})
    // The same machine name and revision do not join histories: the tree text differs.
    const changed={...trees[shared[0]],revision:trees[shared[0]].revision+1}
    for (const {by,version,record} of pending) {
      for (const [role,sdk] of [['previous',prior],['candidate',next]]) {
        const others=[...rollbackVersions.filter(v=>v!==version),'changed'].filter(t=>t==='changed' || report.supported[role].includes(t))
        if (!others.length) continue
        check(`${version} record from ${by} is refused by ${role} on other trees`,()=>
          assert.deepEqual(others.map(t=>refused(()=>sdk.loadSession(t==='changed' ? changed : trees[t]).resume(record))).map(Boolean),
            others.map(()=>true)))
      }
      check(`${version} record from ${by} is refused on an invalid state`,()=>assert.ok(
        refused(()=>(by==='previous' ? next : prior).loadSession(trees[version]).resume({...record,state:'Absent'}))))
    }

    // Pending with old, confirmed with new, completed record restored with old; both
    // hosts share one ledger. Returns every dispatched effect and the repeated confirms.
    // The replay at the end shows that only the ledger stops a replay of the pending record.
    const roundTrip=(oldSdk,newSdk,v)=>{
      const record=pending.find(p=>p.by==='previous' && p.version===v).record
      const effects=[]
      const sent=host(newSdk.loadSession(trees[v]).resume(record),new Set(),effects)
      const done=sent.confirm('op-1')
      assert.equal(done.status,'applied'); assert.equal(done.snapshot.answer,'card-'+v)
      const completed=save(sent.run)
      const back=host(oldSdk.loadSession(trees[v]).resume(completed),new Set(['op-1']),effects)
      // Terminal answer stays visible; a repeated confirm selects no row and sends nothing.
      const again=host(newSdk.loadSession(trees[v]).resume(completed),new Set(),effects)
      const retries=[back.confirm('op-1'),back.dispatch(back.run.transition('confirm')),
        again.dispatch(again.run.transition('confirm'))]
      assert.deepEqual(back.run.snapshot(),done.snapshot)
      assert.equal(host(oldSdk.loadSession(trees[v]).resume(record)).confirm('op-1').status,'applied')
      return {effects,retries}
    }
    for (const v of shared)
      check(`Move ${v}: pending with previous, confirmed with candidate, completed record restored with previous`,()=>{
        const {effects,retries}=roundTrip(prior,next,v)
        assert.deepEqual(retries.map(r=>r.status),['ignored','ignored','ignored'])
        assert.deepEqual(effects,['card-'+v])
        return {effects:effects.length,ignoredRetries:retries.length}
      })
    // Negative control: a disposable copy of the candidate applies confirm on the end
    // state. The same flow must then dispatch the effect a second time.
    const broken=join(space,'mutant')
    cpSync(join(space,'candidate','node_modules'),join(broken,'node_modules'),{recursive:true})
    const file=join(broken,'node_modules','alula','src','session.mjs')
    const source=readFileSync(file,'utf8')
    const needle="status: row ? 'applied' : 'ignored', from, row: row?.n ?? null,"
    if (source.split(needle).length!==2) {
      checks.push({name:'control: the confirm mutation applies exactly once',
        ...why('transition status expression not found once in candidate')})
      return finish()
    }
    writeFileSync(file,source.replace(needle,"status: 'applied', from, row: 1,"))
    const mutant={}
    for (const name of Object.keys(exports))
      Object.assign(mutant,await import(pathToFileURL(createRequire(join(broken,'package.json')).resolve(name))))
    for (const v of shared)
      check(`control Move ${v}: a copy that applies confirm on the end state dispatches a duplicate effect`,()=>{
        const {effects,retries}=roundTrip(prior,mutant,v)
        assert.deepEqual(effects,['card-'+v,'card-'+v],JSON.stringify(retries))
        return {effects:effects.length,repeated:retries.map(r=>r.status)}
      })
    // A tree only the candidate reads: the previous SDK refuses the tree and the record.
    for (const v of report.supported.candidate.filter(v=>!report.supported.previous.includes(v))) {
      const point=pending.find(p=>p.version===v).record
      check(`Move ${v}: previous refuses the tree and record, candidate continues`,()=>{
        assert.ok(refused(()=>prior.loadSession(trees[v])))
        for (const w of report.supported.previous) assert.ok(refused(()=>prior.loadSession(trees[w]).resume(point)))
        const fresh=next.loadSession(trees[v]).create()
        fresh.transition('drop','new')
        assert.equal(next.loadSession(trees[v]).resume(save(fresh)).transition('confirm').snapshot.answer,'new')
        assert.equal(next.loadSession(trees[v]).resume(point).transition('confirm').snapshot.answer,'card-'+v)
      })
    }
    for (const v of report.supported.previous.filter(v=>!report.supported.candidate.includes(v)))
      check(`Move ${v}: candidate refuses the tree and record`,()=>{
        assert.ok(refused(()=>next.loadSession(trees[v])))
        const record=pending.find(p=>p.version===v).record
        for (const w of report.supported.candidate) assert.ok(refused(()=>next.loadSession(trees[w]).resume(record)))
      })
    return finish()
  } catch (error) {
    checks.push({name:'rollback verification crashed',...why(error.stack ?? error.message)})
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
