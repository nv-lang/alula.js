import {callbackCases} from './local-callbacks.mjs'
import {rangeCases} from './local-ranges.mjs'
import {vectorCases,replayVectors} from './local-vectors.mjs'
import {integerCases,replayIntegers} from './local-integers.mjs'
import {truncNames,truncCases,truncInvalid,productNames,productCases,productInvalid,finiteNames,finiteCases,finiteInvalid,domainNames,domainCases,domainInvalid,discNames,discCases,discInvalid,residueNames,residueCases,residueInvalid,divisorNames,divisorCases,divisorInvalid,rootNames,rootCases,rootInvalid,dependentNames,dependentCases,dependentInvalid,quadNames,quadCases,quadInvalid,linearNames,linearCases,linearInvalid,affineNames,affineCases,affineInvalid,offsetNames,offsetCases,offsetInvalid,repeatedNames,repeatedCases,repeatedInvalid,gapBoundNames,gapBoundCases,gapBoundInvalid,signedBoundNames,signedBoundCases,signedBoundInvalid,dashboardMismatch,arithmeticInvalid,arithmeticRefusals,conditionalInvalid,blockInvalid,boundInvalid,listInvalid,foldInvalid,searchInvalid,optionalInvalid,presenceInvalid,layerInvalid,coalesceInvalid,equalityInvalid,sequenceInvalid,rowInvalid,rowOpInvalid,rowSearchInvalid,rowFoldInvalid,rowCompareInvalid,emptyListInvalid,optionalItemInvalid,optionalOpInvalid,optionalReduceInvalid,layerGuardInvalid,optionalMapInvalid,optionalEqualityInvalid,listJoinInvalid,typedJoinInvalid,intFoldInvalid,listBoundInvalid,rowBoundInvalid,foldResultInvalid,matchBoundInvalid,predicateBoundInvalid,choiceBoundInvalid,choiceBoundCases,choiceBoundNames,predicateBoundCases,predicateBoundNames,matchBoundCases,matchBoundNames,foldResultCases,foldResultNames,rowBoundCases,rowBoundNames,listBoundCases,listBoundNames,intFoldCases,intFoldNames,typedJoinCases,typedJoinNames,listJoinCases,listJoinNames,optionalEqualityCases,optionalEqualityNames,optionalMapCases,optionalMapNames,layerGuardCases,layerGuardNames,optionalReduceCases,optionalReduceNames,optionalOpCases,optionalOpNames,optionalItemCases,optionalItemNames,emptyListCases,emptyListNames,rowCompareCases,rowCompareNames,rowFoldCases,rowFoldNames,rowSearchCases,rowSearchNames,rowOpCases,rowOpNames,rowCases,rowNames,sequenceCases,sequenceNames,equalityCases,equalityNames,coalesceCases,coalesceNames,layerCases,layerNames,presenceCases,presenceNames,optionalCases,optionalNames,searchCases,searchNames,foldCases,foldNames,listCases,listNames,boundCases,boundNames,blockCases,blockNames,conditionalCases,conditionalNames,arithmeticCases,arithmeticNames,logicCases,logicNames,schemaCases,schemaNames,compositeCases,compositeNames,panelCases,panelNames,recordCases,recordChecks,childCases,childNames,resultCases,independentCases,groupCases,nestedCases,nestedTrace,checkNested} from './nested-cases.mjs'
import {pausableCases} from './pausable-cases.mjs'
import {gateCases} from './gate-cases.mjs'
import {lensesCases} from './lenses-cases.mjs'
import {verdictCases} from './verdict-cases.mjs'
import {keeperCases} from './keeper-cases.mjs'
import {retryCases,boundedRetry} from './retry-cases.mjs'
import {variantSuites} from './variant-cases.mjs'
import {doubleEcho,echoCases,echoTree} from './echo-cases.mjs'
import {admissionCases,admissionTree} from './admission-cases.mjs'
import {extraCases} from './chat-extra.mjs'
// Run the public SDK in Playwright chromium, firefox and webkit against the
// exact installed package. Nothing is skipped: a missing browser or root fails.
import {chatTrace,checkChat} from './chat-trace.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readdirSync,readFileSync,realpathSync,statSync} from 'node:fs'
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'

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
const versions=['034','036','037','038']
for (const version of versions) for (const name of ['move','note']) {
  const legacy=name==='move'?'fixtures/move/move.json':'test/native-session/fixtures/note/note.alula.json'
  sessions[version+name]=read(version==='034'?legacy:'test/native-session/fixtures/'+version+'/'+name+'.json')
}
const admission=read('test/admission/fixtures/choose.json')

// Serve only the installed src/ at its installed paths, as the README does.
const modules=readdirSync(join(packageRoot,'src')).sort()
const served=new Map(modules.map(name=>['/node_modules/alula/src/'+name,join(packageRoot,'src',name)]))
for (const target of Object.values(pkg.exports))
  assert.ok(served.has('/node_modules/alula'+target.slice(1)),'exports outside src/: '+target)
const report={node:process.versions.node,playwright:JSON.parse(readFileSync(
  join(playwrightRoot,'node_modules','playwright','package.json'),'utf8')).version,
  package:{version:pkg.version,sha256:Object.fromEntries(modules.map(name=>['src/'+name,
    sha256(readFileSync(join(packageRoot,'src',name)))]))},
  // The installed copy must be the sources of this checkout.
  sameSource:modules.every(name=>sha256(readFileSync(join(packageRoot,'src',name)))===
    sha256(readFileSync(join(root,'src',name)))),
  entryPoints:Object.values(pkg.exports).map(target=>'/node_modules/alula'+target.slice(1)),
  browsers:{}}
const imports=Object.fromEntries(Object.entries(pkg.exports).map(([name,target])=>
  ['alula'+name.slice(1),'/node_modules/alula'+target.slice(1)]))
const page=`<!doctype html><meta charset="utf-8"><title>alula</title>
  <script type="importmap">${JSON.stringify({imports})}</script>`
const types={'.mjs':'text/javascript; charset=utf-8','.json':'application/json'}
const server=createServer((request,response)=>{
  const path=request.url
  const file=served.get(path)
  response.setHeader('Cache-Control','no-store')
  if (path==='/') return response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page)
  if (!file) return response.writeHead(404).end()
  response.writeHead(200,{'Content-Type':types[file.slice(file.lastIndexOf('.'))]}).end(readFileSync(file))
})
await new Promise(done=>server.listen(0,'127.0.0.1',done))
const origin='http://127.0.0.1:'+server.address().port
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
const sessionContracts=Object.fromEntries(versions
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
        if (a.$variant!=='Decision'||a.name!==decision||b.$variant!=='Decision'||b.name!==decision) throw Error(file+' '+phase+' '+event)
        decisions[phase+' '+event]=decision
      }
      results[file]=decisions
    }
    return results
  },
  async kanbanNegatives({tree,admission}) {
    const {load,loadDecision,start}=await import('alula')
    const refuse=run=>{try {run()} catch (error) {if (error instanceof TypeError) return}throw Error('accepted')}
    refuse(()=>load({...tree,alula_version:'0.39'}))
    refuse(()=>loadDecision({...tree,alula_version:'0.39'}))
    refuse(()=>loadDecision(tree)({phase:'Todo'}))
    refuse(()=>load(tree)(start('Nowhere','Start')))
    if (typeof load(tree).describe==='function') throw Error('load() exposes describe()')
    const decide=loadDecision(admission)
    if (decide.describe().alula_version!=='0.35' ||
        decide({backlog:'Waiting',capacity:'Available'}).name!=='Reserve') throw Error('Admission 0.35')
    refuse(()=>load(admission))
    return 5
  },
  // Save a pending session of each version and its foreign twin, then reload.
  async save({trees,versions}) {
    const {loadSession}=await import('alula/session')
    // Signals before the checkpoint and the one that completes the session after it.
    const pending={move:[['drop','карточка 🪁']],note:[['edit','карточка 🪁'],['send']]}
    const saved={}
    for (const version of versions) for (const name of ['move','note']) {
      const run=loadSession(trees[version+name]).create()
      for (const args of pending[name]) run.feed(...args)
      saved[version+name]=run.checkpoint()
    }
    localStorage.setItem('alula',JSON.stringify(saved))
    return Object.keys(saved)
  },
  // After the reload only localStorage carries the checkpoints across.
  async resume({trees,contracts,versions}) {
    const {loadSession}=await import('alula/session')
    const {assertContract}=await import('alula/contract')
    const saved=JSON.parse(localStorage.getItem('alula')),confirm='confirm'
    const refuse=run=>{try {run()} catch (error) {if (error instanceof TypeError) return}throw Error('accepted')}
    const result={}
    for (const version of versions) for (const name of ['move','note']) {
      const tree=trees[version+name],other=version==='037'?'038':'037',contract=contracts[version+name]
      const final=contract.states.at(-1).name,factory=loadSession(tree)
      if (assertContract(factory,contract)!==factory) throw Error('contract '+version+name)
      refuse(()=>assertContract(factory,{...contract,alula_version:'0.'+other.slice(1)}))
      refuse(()=>assertContract(factory,{...contract,initial:'Missing'}))
      refuse(()=>loadSession({...tree,title:'Edited'}).resume(saved[version+name]))
      const restored=factory.resume(saved[version+name])
      const signal=confirm
      const completion=restored.transition(signal)
      if (completion.status!=='applied'||completion.snapshot.state!==final) throw Error('resume '+version+name)
      // A repeated confirm is ignored and the terminal answer stays visible.
      const answer=restored.snapshot().answer
      if (answer!=='карточка 🪁') throw Error('lost data '+version+name)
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
    for (const version of versions) for (const name of ['move','note']) {
      const mine=loadSession(trees[version+name])
      for (const other of versions) if (other!==version)
        refuse(()=>mine.resume(saved[other+name]))
    }
    const factory=loadSession(trees['038move'])
    for (const mutate of [point=>{point.state='Missing'},point=>{point.data.pending=7},point=>{point.profile='alula/decision/1'}]) {
      const bad=structuredClone(saved['038move'])
      mutate(bad)
      refuse(()=>factory.resume(bad))
    }
    // Only src/ is reachable: the package manifest stays on the host.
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
        browser.checks.kanbanNegatives=await tab.evaluate(runs.kanbanNegatives,{tree:trees['fixtures/kanban/task.json'],admission})
        const flags=read('test/admission/fixtures-038/flags.json')
        await tab.evaluate(async tree=>{
          const {loadLocal}=await import('alula/local')
          const run=loadLocal(tree).create()
          run.transition('work_waiting')
          sessionStorage.setItem('local',JSON.stringify(run.checkpoint()))
        },flags)
        progress(name+': session save')
        browser.checks.saved=await tab.evaluate(runs.save,{trees:sessions,versions})
        await tab.reload()
        browser.checks.local=await tab.evaluate(async ({flags,access})=>{
          const {loadLocal}=await import('alula/local')
          const {assertContract}=await import('alula/contract')
          const saved=JSON.parse(sessionStorage.getItem('local'))
          const factory=loadLocal(flags)
          assertContract(factory,factory.describe())
          const run=factory.resume(saved)
          run.transition('slot_available')
          const result=run.transition('decide')
          if(result.snapshot.answer.name!=='Reserve'||result.path[1].row!==3) throw Error('local restart')
          const other=loadLocal(access)
          let refused=false
          try {other.resume(saved)} catch(error){refused=error instanceof TypeError}
          if(!refused) throw Error('foreign local checkpoint accepted')
          const test=other.create()
          test.transition('set',{valid:false,mode:{$variant:'Role',name:'Guest'},note:'review'})
          const end=test.transition('submit')
          if(end.snapshot.answer.name!=='Review'||end.path.length!==3) throw Error('fork chain')
          return {restart:result.snapshot.answer.name,foreignRefused:refused,path:end.path}
        },{flags,access:read('test/local/access.alula.json')})
        browser.checks.integers=await tab.evaluate(replayIntegers,{cases:integerCases(),trees:{ledger:read('test/local/ledger.alula.json'),balance:read('test/local/balance.alula.json')}})
        assert.deepEqual(browser.checks.integers,{cases:170,steps:1020,restarts:340,terminal:170,refused:5})
        browser.checks.vectors=await tab.evaluate(replayVectors,{cases:vectorCases(),trees:{scores:read('test/local/scores.alula.json'),labels:read('test/local/labels.alula.json'),switches:read('test/local/switches.alula.json')}})
        assert.deepEqual(browser.checks.vectors,{cases:108,steps:648,restarts:216,terminal:108,refused:15})
        browser.checks.callbacks=await tab.evaluate(replayVectors,{cases:callbackCases(),trees:{totals:read('test/local/totals.alula.json'),tokens:read('test/local/tokens.alula.json'),poll:read('test/local/poll.alula.json')}})
        browser.checks.ranges=await tab.evaluate(replayVectors,{cases:rangeCases(),trees:{window:read('test/local/window.alula.json'),fence:read('test/local/fence.alula.json'),offsets:read('test/local/offsets.alula.json')}})
        assert.deepEqual(browser.checks.callbacks,{cases:108,steps:648,restarts:216,terminal:108,refused:15})
        assert.deepEqual(browser.checks.ranges,{cases:108,steps:648,restarts:216,terminal:108,refused:15})
        const {loadVariants}=await import(pathToFileURL(join(packageRoot,'src/variants.mjs')))
        const {loadNested}=await import(pathToFileURL(join(packageRoot,'src/nested.mjs')))
        const independent=independentCases()
        const proof=await tab.evaluate(nestedTrace,independent)
        assert.deepEqual(proof,await nestedTrace(independent,loadNested))
        checkNested(independent,proof)
        browser.checks.independent={histories:proof.length,steps:proof.flat().length}
        browser.checks.records=await tab.evaluate(recordChecks,recordCases())
        assert.deepEqual(browser.checks.records,{atomic:18,replay:18,valid:4})
        browser.checks.dashboardRefused=await tab.evaluate(async pair=>{
          const {loadNested}=await import('alula/nested')
          try {await loadNested(pair)} catch(error) {
            if(error instanceof TypeError) return true
            throw error
          }
          return false
        },dashboardMismatch().pair)
        assert.equal(browser.checks.dashboardRefused,true)
        browser.checks.arithmeticRefused=await tab.evaluate(arithmeticRefusals,arithmeticInvalid())
        assert.equal(browser.checks.arithmeticRefused,18)
        browser.checks.conditionalRefused=await tab.evaluate(arithmeticRefusals,conditionalInvalid())
        assert.equal(browser.checks.conditionalRefused,16)
        browser.checks.truncRefused=await tab.evaluate(arithmeticRefusals,truncInvalid())
        assert.equal(browser.checks.truncRefused,16)
        browser.checks.trunc=[]
        for(const name of truncNames) {
          const suite=truncCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.trunc.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.productRefused=await tab.evaluate(arithmeticRefusals,productInvalid())
        assert.equal(browser.checks.productRefused,16)
        browser.checks.product=[]
        for(const name of productNames) {
          const suite=productCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.product.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.finiteRefused=await tab.evaluate(arithmeticRefusals,finiteInvalid())
        assert.equal(browser.checks.finiteRefused,16)
        browser.checks.finite=[]
        for(const name of finiteNames) {
          const suite=finiteCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.finite.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.domainRefused=await tab.evaluate(arithmeticRefusals,domainInvalid())
        assert.equal(browser.checks.domainRefused,16)
        browser.checks.domain=[]
        for(const name of domainNames) {
          const suite=domainCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.domain.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.discRefused=await tab.evaluate(arithmeticRefusals,discInvalid())
        assert.equal(browser.checks.discRefused,16)
        browser.checks.disc=[]
        for(const name of discNames) {
          const suite=discCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.disc.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.residueRefused=await tab.evaluate(arithmeticRefusals,residueInvalid())
        assert.equal(browser.checks.residueRefused,16)
        browser.checks.residue=[]
        for(const name of residueNames) {
          const suite=residueCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.residue.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.divisorRefused=await tab.evaluate(arithmeticRefusals,divisorInvalid())
        assert.equal(browser.checks.divisorRefused,16)
        browser.checks.divisor=[]
        for(const name of divisorNames) {
          const suite=divisorCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.divisor.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.rootRefused=await tab.evaluate(arithmeticRefusals,rootInvalid())
        assert.equal(browser.checks.rootRefused,16)
        browser.checks.root=[]
        for(const name of rootNames) {
          const suite=rootCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.root.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.dependentRefused=await tab.evaluate(arithmeticRefusals,dependentInvalid())
        assert.equal(browser.checks.dependentRefused,16)
        browser.checks.dependent=[]
        for(const name of dependentNames) {
          const suite=dependentCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.dependent.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.quadRefused=await tab.evaluate(arithmeticRefusals,quadInvalid())
        assert.equal(browser.checks.quadRefused,16)
        browser.checks.quad=[]
        for(const name of quadNames) {
          const suite=quadCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.quad.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.linearRefused=await tab.evaluate(arithmeticRefusals,linearInvalid())
        assert.equal(browser.checks.linearRefused,16)
        browser.checks.linear=[]
        for(const name of linearNames) {
          const suite=linearCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.linear.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.affineRefused=await tab.evaluate(arithmeticRefusals,affineInvalid())
        assert.equal(browser.checks.affineRefused,16)
        browser.checks.affine=[]
        for(const name of affineNames) {
          const suite=affineCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.affine.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.offsetRefused=await tab.evaluate(arithmeticRefusals,offsetInvalid())
        assert.equal(browser.checks.offsetRefused,16)
        browser.checks.offset=[]
        for(const name of offsetNames) {
          const suite=offsetCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.offset.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.repeatedRefused=await tab.evaluate(arithmeticRefusals,repeatedInvalid())
        assert.equal(browser.checks.repeatedRefused,16)
        browser.checks.repeated=[]
        for(const name of repeatedNames) {
          const suite=repeatedCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.repeated.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.gapBoundRefused=await tab.evaluate(arithmeticRefusals,gapBoundInvalid())
        assert.equal(browser.checks.gapBoundRefused,16)
        browser.checks.gapBound=[]
        for(const name of gapBoundNames) {
          const suite=gapBoundCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.gapBound.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.signedBoundRefused=await tab.evaluate(arithmeticRefusals,signedBoundInvalid())
        assert.equal(browser.checks.signedBoundRefused,16)
        browser.checks.signedBound=[]
        for(const name of signedBoundNames) {
          const suite=signedBoundCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.signedBound.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.choiceBoundRefused=await tab.evaluate(arithmeticRefusals,choiceBoundInvalid())
        assert.equal(browser.checks.choiceBoundRefused,16)
        browser.checks.choiceBound=[]
        for(const name of choiceBoundNames) {
          const suite=choiceBoundCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.choiceBound.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.predicateBoundRefused=await tab.evaluate(arithmeticRefusals,predicateBoundInvalid())
        assert.equal(browser.checks.predicateBoundRefused,16)
        browser.checks.predicateBound=[]
        for(const name of predicateBoundNames) {
          const suite=predicateBoundCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.predicateBound.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.matchBoundRefused=await tab.evaluate(arithmeticRefusals,matchBoundInvalid())
        assert.equal(browser.checks.matchBoundRefused,16)
        browser.checks.matchBound=[]
        for(const name of matchBoundNames) {
          const suite=matchBoundCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.matchBound.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.foldResultRefused=await tab.evaluate(arithmeticRefusals,foldResultInvalid())
        assert.equal(browser.checks.foldResultRefused,16)
        browser.checks.foldResult=[]
        for(const name of foldResultNames) {
          const suite=foldResultCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.foldResult.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.rowBoundRefused=await tab.evaluate(arithmeticRefusals,rowBoundInvalid())
        assert.equal(browser.checks.rowBoundRefused,16)
        browser.checks.rowBound=[]
        for(const name of rowBoundNames) {
          const suite=rowBoundCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.rowBound.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.listBoundRefused=await tab.evaluate(arithmeticRefusals,listBoundInvalid())
        assert.equal(browser.checks.listBoundRefused,16)
        browser.checks.listBound=[]
        for(const name of listBoundNames) {
          const suite=listBoundCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.listBound.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.intFoldRefused=await tab.evaluate(arithmeticRefusals,intFoldInvalid())
        assert.equal(browser.checks.intFoldRefused,16)
        browser.checks.intFold=[]
        for(const name of intFoldNames) {
          const suite=intFoldCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.intFold.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.typedJoinRefused=await tab.evaluate(arithmeticRefusals,typedJoinInvalid())
        assert.equal(browser.checks.typedJoinRefused,16)
        browser.checks.typedJoin=[]
        for(const name of typedJoinNames) {
          const suite=typedJoinCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.typedJoin.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.listJoinRefused=await tab.evaluate(arithmeticRefusals,listJoinInvalid())
        assert.equal(browser.checks.listJoinRefused,16)
        browser.checks.listJoin=[]
        for(const name of listJoinNames) {
          const suite=listJoinCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.listJoin.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.optionalEqualityRefused=await tab.evaluate(arithmeticRefusals,optionalEqualityInvalid())
        assert.equal(browser.checks.optionalEqualityRefused,16)
        browser.checks.optionalEquality=[]
        for(const name of optionalEqualityNames) {
          const suite=optionalEqualityCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.optionalEquality.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.optionalMapRefused=await tab.evaluate(arithmeticRefusals,optionalMapInvalid())
        assert.equal(browser.checks.optionalMapRefused,16)
        browser.checks.optionalMap=[]
        for(const name of optionalMapNames) {
          const suite=optionalMapCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.optionalMap.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.layerGuardRefused=await tab.evaluate(arithmeticRefusals,layerGuardInvalid())
        assert.equal(browser.checks.layerGuardRefused,16)
        browser.checks.layerGuard=[]
        for(const name of layerGuardNames) {
          const suite=layerGuardCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.layerGuard.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.optionalReduceRefused=await tab.evaluate(arithmeticRefusals,optionalReduceInvalid())
        assert.equal(browser.checks.optionalReduceRefused,16)
        browser.checks.optionalReduce=[]
        for(const name of optionalReduceNames) {
          const suite=optionalReduceCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.optionalReduce.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.optionalOpRefused=await tab.evaluate(arithmeticRefusals,optionalOpInvalid())
        assert.equal(browser.checks.optionalOpRefused,16)
        browser.checks.optionalOp=[]
        for(const name of optionalOpNames) {
          const suite=optionalOpCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.optionalOp.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.optionalItemRefused=await tab.evaluate(arithmeticRefusals,optionalItemInvalid())
        assert.equal(browser.checks.optionalItemRefused,16)
        browser.checks.optionalItem=[]
        for(const name of optionalItemNames) {
          const suite=optionalItemCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.optionalItem.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.emptyListRefused=await tab.evaluate(arithmeticRefusals,emptyListInvalid())
        assert.equal(browser.checks.emptyListRefused,16)
        browser.checks.emptyList=[]
        for(const name of emptyListNames) {
          const suite=emptyListCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.emptyList.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.rowCompareRefused=await tab.evaluate(arithmeticRefusals,rowCompareInvalid())
        assert.equal(browser.checks.rowCompareRefused,16)
        browser.checks.rowCompare=[]
        for(const name of rowCompareNames) {
          const suite=rowCompareCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.rowCompare.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.rowFoldRefused=await tab.evaluate(arithmeticRefusals,rowFoldInvalid())
        assert.equal(browser.checks.rowFoldRefused,16)
        browser.checks.rowFold=[]
        for(const name of rowFoldNames) {
          const suite=rowFoldCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.rowFold.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.rowSearchRefused=await tab.evaluate(arithmeticRefusals,rowSearchInvalid())
        assert.equal(browser.checks.rowSearchRefused,16)
        browser.checks.rowSearch=[]
        for(const name of rowSearchNames) {
          const suite=rowSearchCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.rowSearch.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.rowOpRefused=await tab.evaluate(arithmeticRefusals,rowOpInvalid())
        assert.equal(browser.checks.rowOpRefused,16)
        browser.checks.rowOps=[]
        for(const name of rowOpNames) {
          const suite=rowOpCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.rowOps.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.rowRefused=await tab.evaluate(arithmeticRefusals,rowInvalid())
        assert.equal(browser.checks.rowRefused,16)
        browser.checks.rows=[]
        for(const name of rowNames) {
          const suite=rowCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.rows.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.sequenceRefused=await tab.evaluate(arithmeticRefusals,sequenceInvalid())
        assert.equal(browser.checks.sequenceRefused,16)
        browser.checks.sequence=[]
        for(const name of sequenceNames) {
          const suite=sequenceCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.sequence.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.equalityRefused=await tab.evaluate(arithmeticRefusals,equalityInvalid())
        assert.equal(browser.checks.equalityRefused,16)
        browser.checks.equality=[]
        for(const name of equalityNames) {
          const suite=equalityCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.equality.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.coalesceRefused=await tab.evaluate(arithmeticRefusals,coalesceInvalid())
        assert.equal(browser.checks.coalesceRefused,16)
        browser.checks.coalesce=[]
        for(const name of coalesceNames) {
          const suite=coalesceCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.coalesce.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.layerRefused=await tab.evaluate(arithmeticRefusals,layerInvalid())
        assert.equal(browser.checks.layerRefused,16)
        browser.checks.layers=[]
        for(const name of layerNames) {
          const suite=layerCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.layers.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.presenceRefused=await tab.evaluate(arithmeticRefusals,presenceInvalid())
        assert.equal(browser.checks.presenceRefused,16)
        browser.checks.presence=[]
        for(const name of presenceNames) {
          const suite=presenceCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.presence.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.optionalRefused=await tab.evaluate(arithmeticRefusals,optionalInvalid())
        assert.equal(browser.checks.optionalRefused,16)
        browser.checks.optionals=[]
        for(const name of optionalNames) {
          const suite=optionalCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.optionals.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.searchRefused=await tab.evaluate(arithmeticRefusals,searchInvalid())
        assert.equal(browser.checks.searchRefused,16)
        browser.checks.searches=[]
        for(const name of searchNames) {
          const suite=searchCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.searches.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.foldRefused=await tab.evaluate(arithmeticRefusals,foldInvalid())
        assert.equal(browser.checks.foldRefused,16)
        browser.checks.folds=[]
        for(const name of foldNames) {
          const suite=foldCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.folds.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.listRefused=await tab.evaluate(arithmeticRefusals,listInvalid())
        assert.equal(browser.checks.listRefused,16)
        browser.checks.lists=[]
        for(const name of listNames) {
          const suite=listCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.lists.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.boundRefused=await tab.evaluate(arithmeticRefusals,boundInvalid())
        assert.equal(browser.checks.boundRefused,16)
        browser.checks.bounds=[]
        for(const name of boundNames) {
          const suite=boundCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.bounds.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.blockRefused=await tab.evaluate(arithmeticRefusals,blockInvalid())
        assert.equal(browser.checks.blockRefused,16)
        browser.checks.blocks=[]
        for(const name of blockNames) {
          const suite=blockCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.blocks.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.conditional=[]
        for(const name of conditionalNames) {
          const suite=conditionalCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.conditional.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.arithmetic=[]
        for(const name of arithmeticNames) {
          const suite=arithmeticCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.arithmetic.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.logic=[]
        for(const name of logicNames) {
          const suite=logicCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.logic.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.schemas=[]
        for(const name of schemaNames) {
          const suite=schemaCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.schemas.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.composites=[]
        for(const name of compositeNames) {
          const suite=compositeCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.composites.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.panels=[]
        for(const name of panelNames) {
          const suite=panelCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.panels.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.children=[]
        for(const name of childNames) {
          const suite=childCases(name)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.children.push({name,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.results=[]
        for(const name of ['Rating','Consent']) for(const changed of [false,true]) {
          const suite=resultCases(name,changed)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.results.push({name,changed,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.groups=[]
        for(const name of ['fan','batch']) for(const changed of [false,true]) {
          const suite=groupCases(name,changed)
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.groups.push({name,changed,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.nested=[]
        for(const suite of [nestedCases(),nestedCases(true)]) {
          const runs=await tab.evaluate(nestedTrace,suite)
          assert.deepEqual(runs,await nestedTrace(suite,loadNested))
          checkNested(suite,runs)
          browser.checks.nested.push({histories:runs.length,steps:runs.flat().length})
        }
        const {loadPausable}=await import(pathToFileURL(join(packageRoot,'src/pausable.mjs')))
        browser.checks.pausable=[]
        for(const suite of [pausableCases(),pausableCases(true)]) {
          const runs=await tab.evaluate(chatTrace,suite)
          assert.deepEqual(runs,await chatTrace(suite,loadPausable))
          suite.cases.forEach((s,i)=>checkChat(s,runs[i]))
          browser.checks.pausable.push({machine:suite.tree.machine,histories:runs.length,steps:runs.flat().length})
        }
        const {loadGate}=await import(pathToFileURL(join(packageRoot,'src/gate.mjs')))
        browser.checks.gate=[]
        for(const suite of [gateCases(),gateCases(true)]) {
          const runs=await tab.evaluate(chatTrace,suite)
          assert.deepEqual(runs,await chatTrace(suite,loadGate))
          suite.cases.forEach((s,i)=>checkChat(s,runs[i]))
          browser.checks.gate.push({machine:suite.tree.machine,histories:runs.length,steps:runs.flat().length})
        }
        const {loadLenses}=await import(pathToFileURL(join(packageRoot,'src/lenses.mjs')))
        browser.checks.lenses=[]
        for(const suite of [lensesCases(),lensesCases(true)]) {
          const runs=await tab.evaluate(chatTrace,suite)
          assert.deepEqual(runs,await chatTrace(suite,loadLenses))
          suite.cases.forEach((s,i)=>checkChat(s,runs[i]))
          browser.checks.lenses.push({machine:suite.tree.machine,histories:runs.length,steps:runs.flat().length})
        }
        const {loadVerdict}=await import(pathToFileURL(join(packageRoot,'src/verdict.mjs')))
        browser.checks.verdict=[]
        for(const suite of [verdictCases(),verdictCases(true)]) {
          const runs=await tab.evaluate(chatTrace,suite)
          assert.deepEqual(runs,await chatTrace(suite,loadVerdict))
          suite.cases.forEach((s,i)=>checkChat(s,runs[i]))
          browser.checks.verdict.push({machine:suite.tree.machine,histories:runs.length,steps:runs.flat().length})
        }
        const {loadKeeper}=await import(pathToFileURL(join(packageRoot,'src/keeper.mjs')))
        browser.checks.keeper=[]
        for(const suite of [keeperCases(),keeperCases(true)]) {
          const runs=await tab.evaluate(chatTrace,suite)
          assert.deepEqual(runs,await chatTrace(suite,loadKeeper))
          suite.cases.forEach((s,i)=>checkChat(s,runs[i]))
          browser.checks.keeper.push({machine:suite.tree.machine,histories:runs.length,steps:runs.flat().length})
        }
        const {loadRetry}=await import(pathToFileURL(join(packageRoot,'src/retry.mjs')))
        browser.checks.retry=[]
        for(const suite of [retryCases(),boundedRetry(),boundedRetry(2),boundedRetry(5)]) {
          const runs=await tab.evaluate(chatTrace,suite)
          assert.deepEqual(runs,await chatTrace(suite,loadRetry))
          suite.cases.forEach((s,i)=>checkChat(s,runs[i]))
          browser.checks.retry.push({machine:suite.tree.machine,histories:runs.length,steps:runs.flat().length})
        }
        browser.checks.variants=[]
        for(const suite of variantSuites()) {
          const runs=await tab.evaluate(chatTrace,suite)
          assert.deepEqual(runs,await chatTrace(suite,loadVariants))
          suite.cases.forEach((s,i)=>checkChat(s,runs[i]))
          browser.checks.variants.push({kind:suite.kind,machine:suite.tree.machine,histories:runs.length,steps:runs.flat().length})
        }
        const echo={tree:echoTree,cases:echoCases()}
        const histories=await tab.evaluate(chatTrace,echo)
        const {loadEcho}=await import(pathToFileURL(join(packageRoot,'src/echo.mjs')))
        assert.deepEqual(histories,await chatTrace(echo,loadEcho))
        echo.cases.forEach((scenario,i)=>checkChat(scenario,histories[i]))
        const variant=doubleEcho()
        const [other]=await tab.evaluate(chatTrace,variant)
        checkChat(variant.cases[0],other)
        assert.deepEqual([other],await chatTrace(variant,loadEcho))
        browser.checks.echo={histories:histories.length,steps:histories.flat().length,variantSteps:other.length}
        const examples=admissionCases()
        const observations=await tab.evaluate(async ({tree,inputs})=>{
          const {loadAdmission}=await import('alula/admission')
          return inputs.map(loadAdmission(tree))
        },{tree:admissionTree,inputs:examples.map(item=>item.input)})
        assert.deepEqual(observations,examples.map(item=>item.expect))
        for(const result of observations)
          for(const row of result.journal) assert.deepEqual(Object.keys(row.params),['reason','field'])
        browser.checks.admission=observations.length
        const cases=readdirSync(join(root,'test/chat/tests')).sort().map(f=>read('test/chat/tests/'+f))
        assert.equal(cases.length,39)
        cases.push(...extraCases())
        assert.equal(cases.length,75)
        const traces=await tab.evaluate(chatTrace,{tree:read('test/chat/chat.alula.json'),cases})
        const {loadChat}=await import(pathToFileURL(join(packageRoot,'src/chat.mjs')))
        const expected=await chatTrace({tree:read('test/chat/chat.alula.json'),cases},loadChat)
        assert.deepEqual(traces,expected,'browser and installed Node chat snapshots')
        assert.equal(traces.length,cases.length)
        cases.forEach((scenario,i)=>checkChat(scenario,traces[i]))
        browser.checks.chat=traces.length
        browser.checks.operation=await tab.evaluate(async ({calc,router})=>{
          const {loadOperation}=await import('alula/operation')
          const factory=loadOperation(calc)
          for(const start of [0,5]) {
            const step=factory.create().feed({kind:'start',input:{start,label:'browser'}})
            if(step.data.count!==(start||4) || step.data.log.length!==(start?0:1)) throw Error('operation')
          }
          const error=factory.create({params:{'calc.step':1n<<62n}}).feed({kind:'start',input:{start:0,label:''}})
          if(error.journal[1]?.params.reason!=='overflow') throw Error('overflow')
          const mode={$variant:'Mode',name:'A'}
          const step=loadOperation(router).create().feed({kind:'start',input:{mode,size:500}})
          if(step.state!=='Errored'||step.journal.length!==3) throw Error('router')
          return true
        },{calc:read('test/operations/calc.alula.json'),router:read('test/router/router.alula.json')})
        progress(name+': session restore')
        browser.checks.session=await tab.evaluate(runs.resume,{trees:sessions,contracts:sessionContracts,versions})
        browser.ok=Object.keys(browser.checks.kanban).length===10 &&
          Object.values(browser.checks.kanban).every(set=>Object.keys(set).length===12) &&
          Object.keys(browser.checks.session).length===versions.length*2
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
process.exitCode=report.ok?0:1
