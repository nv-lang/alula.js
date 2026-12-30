// Report all changed inputs before strict behavior and generated scenario checks.
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {cpSync,mkdtempSync,readFileSync,realpathSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {corpus} from './compiler-corpus.mjs'
import {installedSDK,installedLocal} from './installed-sdk.mjs'
import {classifyTree} from './assess-diff.mjs'
import {controls} from './assess-control.mjs'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const report={ok:false,trees:[],actions:[]}
const actions=new Set()
const dir=mkdtempSync(join(tmpdir(),'Alula compiler review '))
try {
  const sdk=await installedSDK(process.argv[2])
  sdk.loadLocal=(await installedLocal(process.argv[2])).loadLocal
  const cli=realpathSync(process.argv[3])
  function run(args) {
    const r=spawnSync(cli,args,{cwd:dir,timeout:15000,encoding:'utf8'})
    if(r.error) throw r.error
    if(r.status!==0) throw new Error('CLI '+(r.signal??r.status)+' '+(r.stderr+r.stdout).slice(0,512))
    return r.stdout.trim()
  }
  report.cli={sha256:sha(readFileSync(cli))}
  try {
    report.cli.version=run(['version'])
    const match=/^alula\s+(\S+)\s+\((?:Алула|Alula)\s+([^)]+)\)$/.exec(report.cli.version)
    report.cli.release=match?.[1]
    report.cli.language=match?.[2]
    if(report.cli.language!=='0.38') actions.add('Review the reported language against the 0.38 reference.')
  } catch(error) {
    report.cli.error=error.message
    actions.add('Check the supplied executable and version command.')
  }
  function acceptance(tree) {
    return Object.fromEntries(['load','loadDecision','loadSession','loadLocal'].map(key=>{
      try {sdk[key](tree);return [key,true]}
      catch(error){if(!(error instanceof TypeError)) throw error;return [key,false]}
    }))
  }
  for(const {name,src,ref} of corpus) {
    const bytes=readFileSync(ref)
    const retained={bytes,tree:JSON.parse(bytes)}
    if(name==='task') report.controls=controls(retained)
    const allowed=name==='flags'?['loadLocal']:['move','note'].includes(name)?['loadSession','loadLocal']:['load','loadDecision']
    const row={name,ref,reference:sha(bytes),allowed}
    report.trees.push(row)
    const file=name+'.alula.md',out=name+'.json'
    cpSync(src,join(dir,file))
    let generated
    try {
      run(['compile',file,'-o',out,'--force'])
      generated=readFileSync(join(dir,out))
    } catch(error) {
      Object.assign(row,{class:'compile_failed',error:error.message})
      actions.add('Check source syntax and compile diagnostics.')
      continue
    }
    row.sha256=sha(generated)
    let emitted
    try {emitted=JSON.parse(generated)}
    catch(error) {
      Object.assign(row,{class:'invalid_json',error:error.message})
      actions.add('Require valid JSON from the compiler.')
      continue
    }
    Object.assign(row,classifyTree({retained,emitted,bytes:generated}))
    row.loaders=acceptance(emitted)
    row.mismatch=Object.keys(row.loaders).filter(key=>row.loaders[key]!==allowed.includes(key))
    if(row.formatChange) actions.add('Review the emitted format, version gates and saved contracts before accepting a new label.')
    if(row.class==='serialization_drift') actions.add('Compare key order and whitespace before refreshing byte fixtures.')
    if(row.class==='semantic_change') actions.add('Inspect changed paths and check transitions, contracts and checkpoint replay.')
    if(row.class==='not_a_tree') actions.add('Require a machine object.')
    if(row.mismatch.length) actions.add('Review the listed loader boundaries, including intentional refusals.')
  }
  report.actions=[...actions]
  report.ok=actions.size===0 && report.trees.every(row=>row.class==='identical')
} catch(error) {report.error=error.stack}
finally {rmSync(dir,{recursive:true,force:true})}
console.log(JSON.stringify(report))
if(!report.ok) process.exitCode=1
