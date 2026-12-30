// Run the public SDK in Playwright chromium, firefox and webkit against the
// exact installed package. Nothing is skipped: a missing browser or root fails.
// Stdout carries one JSON report with a result per engine, stderr the progress.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readdirSync,readFileSync,realpathSync,statSync} from 'node:fs'
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex')
assert.equal(process.versions.node.split('.')[0],'24','Node 24 is required')
for (const key of ['PLAYWRIGHT_ROOT','ALULA_PACKAGE_ROOT']) assert.ok(process.env[key],key+' is required')
const [playwrightRoot,packageRoot]=['PLAYWRIGHT_ROOT','ALULA_PACKAGE_ROOT'].map(key=>realpathSync(process.env[key]))
assert.ok(statSync(join(playwrightRoot,'node_modules','playwright')).isDirectory(),'PLAYWRIGHT_ROOT/node_modules/playwright')
const {chromium,firefox,webkit}=createRequire(import.meta.url)(join(playwrightRoot,'node_modules','playwright'))
const pkg=JSON.parse(readFileSync(join(packageRoot,'package.json'),'utf8'))
assert.equal(pkg.name,'alula','ALULA_PACKAGE_ROOT is not the alula package')

const read=file=>JSON.parse(readFileSync(join(root,file),'utf8'))
const kanban={
  '0.34':['fixtures/kanban/task.json'],
  '0.36':['test/kanban036/task.alula.json','test/kanban036/mirror.json','test/kanban036/mixed.alula.json'],
  '0.37':['test/kanban037/task.alula.json','test/kanban037/mirror.json','test/kanban037/mixed.alula.json'],
  '0.38':['test/kanban038/task.alula.json','test/kanban038/mirror.json','test/kanban038/mixed.alula.json']
}
const trees={},sessions={}
for (const files of Object.values(kanban)) for (const file of files) trees[file]=read(file)
const pairs=read('test/data/kanban-matrix.json').pairs
assert.equal(pairs.length,12)
for (const version of ['037','038']) for (const name of ['move','note'])
  sessions[version+name]=read('test/native-session/fixtures/'+version+'/'+name+'.json')

// Serve only the installed src/ at its exact URLs, as the README does. The
// relative imports inside it resolve to the same whitelist.
const modules=readdirSync(join(packageRoot,'src')).sort()
assert.ok(modules.every(name=>/^[a-z]+\.mjs$/.test(name)),'unexpected file in the installed src/')
const served=new Map(modules.map(name=>['/node_modules/alula/src/'+name,join(packageRoot,'src',name)]))
// An import map gives the page the package names under their exports map only.
const imports={}
for (const [subpath,target] of Object.entries(pkg.exports)) {
  const url='/node_modules/alula'+target.slice(1)
  assert.ok(served.has(url),'exports outside src/: '+target)
  imports['alula'+subpath.slice(1)]=url
}
const report={node:process.versions.node,playwright:JSON.parse(readFileSync(
  join(playwrightRoot,'node_modules','playwright','package.json'),'utf8')).version,
  package:{version:pkg.version,sha256:Object.fromEntries(modules.map(name=>['src/'+name,
    sha256(readFileSync(join(packageRoot,'src',name)))]))},
  // The installed copy must be the sources of this checkout.
  sameSource:modules.every(name=>sha256(readFileSync(join(packageRoot,'src',name)))===
    sha256(readFileSync(join(root,'src',name)))),
  entryPoints:imports,
  browsers:{}}
const page='<!doctype html><meta charset="utf-8"><title>alula</title><script type="importmap">'+
  JSON.stringify({imports})+'</script>'
const types={'.mjs':'text/javascript; charset=utf-8','.json':'application/json'}
const server=createServer((request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname
  const file=served.get(path)
  response.setHeader('Cache-Control','no-store')
  if (path==='/') return response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page)
  if (!file) return response.writeHead(404).end()
  response.writeHead(200,{'Content-Type':types[file.slice(file.lastIndexOf('.'))]}).end(readFileSync(file))
})
await new Promise(done=>server.listen(0,'localhost',done))
const origin='http://localhost:'+server.address().port
const contracts={
  move:{machine:'Move',initial:'Ready',data:[{name:'pending',type:'str'}],states:['Ready','Waiting','Applied'],
    parties:[{name:'ui',id:'ui',kind:'free_input',signals:[{name:'drop',fields:[{name:'card',type:'str'}]}]},
      {name:'reviewer',id:'reviewer',kind:'human',signals:[{name:'confirm',fields:[]},{name:'cancel',fields:[]}]}]},
  note:{machine:'Note',initial:'Draft',data:[{name:'note',type:'str'}],states:['Draft','Review','Done'],
    parties:[{name:'ui',id:'ui',kind:'free_input',signals:[{name:'edit',fields:[{name:'text',type:'str'}]},
      {name:'send',fields:[]}]},
      {name:'reviewer',id:'reviewer',kind:'human',signals:[{name:'confirm',fields:[]},{name:'cancel',fields:[]}]}]}
}
const contract=(version,name)=>({profile:'alula/session/1',machine:name[0].toUpperCase()+name.slice(1),revision:1,alula_version:'0.'+version.slice(1),
  initial:contracts[name].initial,data:contracts[name].data,
  states:contracts[name].states.map(state=>({name:state,kind:state==='Applied'||state==='Done'?'end':'appeal'})),
  parties:contracts[name].parties,ends:{result:'str'}})
const sessionContracts=Object.fromEntries(['037','038']
  .flatMap(version=>['move','note'].map(name=>[version+name,contract(version,name)])))

const runs={
  // Twelve typed/named pairs agree with the matrix on every supported tree.
  async kanban({trees,pairs}) {
    const {load,loadDecision,start}=await import('alula')
    const results={}
    for (const [file,tree] of Object.entries(trees)) {
      const typed=load(tree),named=loadDecision(tree)
      const decisions={}
      for (const {phase,event,decision} of pairs) {
        const a=typed(start(phase,event)),b=named({phase,input_event:event})
        if (a.$variant!=='Decision'||a.name!==decision||b.name!==decision) throw Error(file+' '+phase+' '+event)
        decisions[phase+' '+event]=decision
      }
      results[file]=decisions
    }
    return results
  },
  async kanbanNegatives({tree}) {
    const {load,loadDecision,start}=await import('alula')
    const refuse=run=>{try {run()} catch (error) {if (error instanceof TypeError) return}throw Error('accepted')}
    refuse(()=>load({...tree,alula_version:'0.39'}))
    refuse(()=>loadDecision({...tree,alula_version:'0.39'}))
    refuse(()=>loadDecision(tree)({phase:'Todo'}))
    refuse(()=>load(tree)(start('Nowhere','Start')))
    if (typeof load(tree).describe==='function') throw Error('load() exposes describe()')
    return 4
  },
  // Save a pending session of each version and its foreign twin, then reload.
  async save({trees}) {
    const {loadSession}=await import('alula/session')
    // Signals before the checkpoint and the one that completes the session after it.
    const pending={move:[['drop','карточка 🪁']],note:[['edit','карточка 🪁'],['send']]}
    const saved={}
    for (const version of ['037','038']) for (const name of ['move','note']) {
      const run=loadSession(trees[version+name]).create()
      for (const args of pending[name]) run.feed(...args)
      saved[version+name]=run.checkpoint()
    }
    localStorage.setItem('alula',JSON.stringify(saved))
    return Object.keys(saved)
  },
  // After the reload only localStorage carries the checkpoints across.
  async resume({trees,contracts}) {
    const {loadSession}=await import('alula/session')
    const {assertContract}=await import('alula/contract')
    const saved=JSON.parse(localStorage.getItem('alula')),confirm='confirm'
    const refuse=run=>{try {run()} catch (error) {if (error instanceof TypeError) return}throw Error('accepted')}
    const result={}
    for (const version of ['037','038']) for (const name of ['move','note']) {
      const tree=trees[version+name],other=version==='037'?'038':'037',contract=contracts[version+name]
      const final=contract.states.at(-1).name,factory=loadSession(tree)
      if (assertContract(factory,contract)!==factory) throw Error('contract '+version+name)
      refuse(()=>assertContract(factory,{...contract,alula_version:'0.'+other.slice(1)}))
      refuse(()=>assertContract(factory,{...contract,initial:'Missing'}))
      refuse(()=>loadSession({...tree,title:'Edited'}).resume(saved[version+name]))
      const restored=factory.resume(saved[version+name])
      const signal=confirm
      if (restored.feed(signal).state!==final) throw Error('resume '+version+name)
      // A repeated confirm is ignored and the terminal answer stays visible.
      const answer=restored.snapshot().answer
      // Unknown signals leave the finished session unchanged.
      const before=restored.snapshot()
      for (const args of [['unknown'],[name==='move'?'drop':'edit'],[signal,'x']]) {
        refuse(()=>restored.feed(...args))
        refuse(()=>restored.transition(...args))
      }
      if (JSON.stringify(restored.snapshot())!==JSON.stringify(before)) throw Error('changed '+version+name)
      if (restored.transition(signal).status!=='ignored'||restored.snapshot().answer!==answer) throw Error('repeat '+version+name)
      result[version+name]={state:restored.snapshot().state,answer,repeat:'ignored'}
    }
    // Each checkpoint resumes against its own tree only.
    for (const version of ['037','038']) for (const name of ['move','note']) {
      const mine=loadSession(trees[version+name]),other=version==='037'?'038':'037'
      refuse(()=>mine.resume(saved[other+name]))
      refuse(()=>loadSession(trees[other+name]).resume(saved[version+name]))
    }
    // Each refusal must come from the changed record, so apply it before resuming.
    for (const mutate of [point=>{point.state='Missing'},point=>{point.data.pending=7},point=>{point.profile='alula/decision/1'}]) {
      const changed=structuredClone(saved['038move'])
      mutate(changed)
      refuse(()=>loadSession(trees['038move']).resume(changed))
    }
    // Only the three exported names resolve and only src/ is reachable.
    await import('alula/src/machine.mjs').then(() => {throw Error('private name resolves')},() => {})
    if ((await fetch('/node_modules/alula/package.json')).status!==404) throw Error('package.json is served')
    return result
  }
}

// Progress goes to stderr; stdout carries the single JSON report.
const progress=message=>process.stderr.write('[verify-browsers] '+message+'\n')
progress('node '+report.node+', playwright '+report.playwright+', alula '+report.package.version+
  ', sameSource '+report.sameSource)
try {
  for (const [name,type] of Object.entries({chromium,firefox,webkit})) {
    // One result per engine; a failed step leaves the earlier ones in place.
    const browser={browser:name,checks:{}}
    report.browsers[name]=browser
    progress(name+': launch')
    try {
      const instance=await type.launch({headless:true})
      try {
        const context=await instance.newContext()
        const tab=await context.newPage()
        await tab.goto(origin)
        browser.version=instance.version()
        progress(name+' '+browser.version+': kanban')
        browser.checks.kanban=await tab.evaluate(runs.kanban,{trees,pairs})
        browser.checks.kanbanNegatives=await tab.evaluate(runs.kanbanNegatives,{tree:trees['fixtures/kanban/task.json']})
        progress(name+': session save')
        browser.checks.saved=await tab.evaluate(runs.save,{trees:sessions})
        await tab.reload()
        progress(name+': session restore')
        browser.checks.session=await tab.evaluate(runs.resume,{trees:sessions,contracts:sessionContracts})
        browser.ok=Object.keys(browser.checks.kanban).length===10&&Object.keys(browser.checks.session).length===4
      } finally {
        await instance.close()
      }
    } catch (error) {
      browser.ok=false
      browser.error=String(error.message??error).split('\n')[0].slice(0,300)
    }
    progress(name+': '+(browser.ok?'ok':'FAIL '+browser.error))
  }
} finally {
  server.close()
}
report.ok=report.sameSource&&Object.values(report.browsers).every(browser=>browser.ok)
progress(report.ok?'ok':'FAIL')
console.log(JSON.stringify(report,null,2))
process.exit(report.ok?0:1)
