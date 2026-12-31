import {truncNames,truncCases,truncInvalid,productNames,productCases,productInvalid,finiteNames,finiteCases,finiteInvalid,domainNames,domainCases,domainInvalid,discNames,discCases,discInvalid,residueNames,residueCases,residueInvalid,divisorNames,divisorCases,divisorInvalid,rootNames,rootCases,rootInvalid,dependentNames,dependentCases,dependentInvalid,quadNames,quadCases,quadInvalid,linearNames,linearCases,linearInvalid,affineNames,affineCases,affineInvalid,offsetNames,offsetCases,offsetInvalid,repeatedNames,repeatedCases,repeatedInvalid,gapBoundNames,gapBoundCases,gapBoundInvalid,signedBoundNames,signedBoundCases,signedBoundInvalid,dashboardControl,arithmeticInvalid,arithmeticRefusals,conditionalInvalid,blockInvalid,boundInvalid,listInvalid,foldInvalid,searchInvalid,optionalInvalid,presenceInvalid,layerInvalid,coalesceInvalid,equalityInvalid,sequenceInvalid,rowInvalid,rowOpInvalid,rowSearchInvalid,rowFoldInvalid,rowCompareInvalid,emptyListInvalid,optionalItemInvalid,optionalOpInvalid,optionalReduceInvalid,layerGuardInvalid,optionalMapInvalid,optionalEqualityInvalid,listJoinInvalid,typedJoinInvalid,intFoldInvalid,listBoundInvalid,rowBoundInvalid,foldResultInvalid,matchBoundInvalid,predicateBoundInvalid,choiceBoundInvalid,choiceBoundCases,choiceBoundNames,predicateBoundCases,predicateBoundNames,matchBoundCases,matchBoundNames,foldResultCases,foldResultNames,rowBoundCases,rowBoundNames,listBoundCases,listBoundNames,intFoldCases,intFoldNames,typedJoinCases,typedJoinNames,listJoinCases,listJoinNames,optionalEqualityCases,optionalEqualityNames,optionalMapCases,optionalMapNames,layerGuardCases,layerGuardNames,optionalReduceCases,optionalReduceNames,optionalOpCases,optionalOpNames,optionalItemCases,optionalItemNames,emptyListCases,emptyListNames,rowCompareCases,rowCompareNames,rowFoldCases,rowFoldNames,rowSearchCases,rowSearchNames,rowOpCases,rowOpNames,rowCases,rowNames,sequenceCases,sequenceNames,equalityCases,equalityNames,coalesceCases,coalesceNames,layerCases,layerNames,presenceCases,presenceNames,optionalCases,optionalNames,searchCases,searchNames,foldCases,foldNames,listCases,listNames,boundCases,boundNames,blockCases,blockNames,conditionalCases,conditionalNames,arithmeticCases,arithmeticNames,logicCases,logicNames,schemaCases,schemaNames,compositeCases,compositeNames,panelCases,panelNames,recordCases,recordChecks,childCases,childNames,resultCases,independentCases,groupCases,nestedCases,nestedTrace,checkNested,nativeNested} from './nested-cases.mjs'
import {timerEffects} from './variant-cases.mjs'
import {extraCases} from './chat-extra.mjs'
import {chatTrace,checkChat} from './chat-trace.mjs'
import {replay} from './verify-operations.mjs'
// Audit a supplied reference checkout without installing or fetching code.
// A passing native test alone gives no credit to a JavaScript loader.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {tmpdir} from 'node:os'
import {mkdtempSync,writeFileSync,rmSync,readdirSync,readFileSync,realpathSync} from 'node:fs'
import {join,relative,sep} from 'node:path'
import {installedSDK,installedLocal,installedOperation,installedChat,installedAdmission,installedEcho,installedVariants,installedNested,installedPausable,installedGate,installedLenses,installedVerdict,installedKeeper,installedRetry} from './installed-sdk.mjs'
import pin from './canon-038.json' with {type:'json'}
import tags from './alula-tags.json' with {type:'json'}

const report={ok:false,commit:pin.commit,changes:[],machines:{},traces:{}}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
// Native test outcomes render strings directly, other local values as JSON.
function outcome(answer) {
  return answer !== null ? 'answer:'+(typeof answer==='string'?answer:JSON.stringify(answer)) : 'none'
}
const [app,cli,directory]=process.argv.slice(2)
try {
  assert.equal(pin.commit,tags['v0.38.0'])
  const root=realpathSync(directory)
  const read=file=>readFileSync(join(root,file))
  const files=['spec','examples'].flatMap(folder=>
    readdirSync(join(root,folder),{recursive:true,withFileTypes:true}).flatMap(entry=>{
      assert.ok(entry.isDirectory()||entry.isFile(),'unexpected symlink '+entry.name)
      return entry.isFile()?[relative(root,join(entry.parentPath,entry.name)).split(sep).join('/')]:[]
    })).sort()
  const entries=files.map(file=>[file,hash(read(file))])
  const digests=new Map(entries)
  for(const [doc,expected] of Object.entries(pin.documents)) {
    if(digests.get(doc)!==expected) report.changes.push(doc)
  }
  report.digest=hash(JSON.stringify(entries))
  assert.equal(report.digest,pin.sha256,'Review changed spec or examples before execution')
  assert.equal(files.length,pin.files)
  assert.deepEqual(report.changes,[])
  const native=args=>execFileSync(cli,args,{encoding:'utf8',timeout:60000}).trim()
  assert.equal(native(['version']),'alula 0.38.0 (Алула 0.38)')
  const tests=files.filter(p=>p.startsWith('examples/') && p.endsWith('.alula.test.json'))
  const results=native(['test',join(root,'examples'),'-v']).split(/\r?\n/)
  assert.equal(results.pop(),'113 of 113 tests passed')
  assert.equal(tests.length,113)
  assert.deepEqual(results.sort(),tests.map(file=>'ok '+join(root,file)).sort())
  report.native=tests.length

  const {load,loadDecision,loadSession}=await installedSDK(app)
  const {loadOperation}=await installedOperation(app)
  const {loadAdmission}=await installedAdmission(app)
  const {loadPausable}=await installedPausable(app)
  const {loadGate}=await installedGate(app)
  const {loadLenses}=await installedLenses(app)
  const {loadVerdict}=await installedVerdict(app)
  const {loadKeeper}=await installedKeeper(app)
  const {loadRetry}=await installedRetry(app)
  const {loadVariants}=await installedVariants(app)
  // Generated traces stay separate from the upstream example count.
  report.timerEffects=[]
  const scratch=mkdtempSync(join(tmpdir(),'timer-traces-'))
  try {
    writeFileSync(join(scratch,'journal.md'),readFileSync(new URL('../test/variants/journal.md',import.meta.url)))
    const program=join(scratch,'timer.alula.json')
    const file=join(scratch,'timer.alula.test.json')
    for(const alternate of [false,true]) {
      const suite=timerEffects(alternate)
      writeFileSync(program,JSON.stringify(suite.tree))
      const traces=await chatTrace(suite,loadVariants)
      for(const [i,scenario] of suite.cases.entries()) {
        checkChat(scenario,traces[i])
        scenario.steps.forEach((step,j)=>step.expect=traces[i][j][0])
        writeFileSync(file,JSON.stringify(scenario))
        assert.equal(native(['run',program,file]),'ok')
      }
      assert.deepEqual([traces.length,traces.flat().length],[17,287])
      report.timerEffects.push({machine:suite.tree.machine,histories:traces.length,steps:traces.flat().length})
    }
  } finally { rmSync(scratch,{recursive:true,force:true}) }
  const {loadEcho}=await installedEcho(app)
  const {loadChat}=await installedChat(app)
  const {loadLocal}=await installedLocal(app)
  const trees=new Map()
  function register(tree,path) {
    const name=tree.machine
    assert.ok(!trees.has(name),name)
    trees.set(name,tree)
    const accepted=[],refused={}
    for(const [key,fn] of Object.entries({load,loadDecision,loadSession,loadLocal,loadOperation,loadChat,loadAdmission,loadEcho,loadVariants,loadPausable,loadGate,loadLenses,loadVerdict,loadKeeper,loadRetry})) {
      try {fn(tree);accepted.push(key)}
      catch(error) {
        assert.ok(error instanceof TypeError && error.message.startsWith('Unsupported Alula'),error.message)
        refused[key]=error.message
      }
    }
    report.machines[name]={path,accepted,refused}
    const expected=name==='Admission'?['load','loadDecision','loadAdmission']:name==='SplitAdmission'?['loadLocal']:['Calc','Router'].includes(name)?['loadOperation']:name==='ChatSession'?['loadChat']:name==='Echo'?['loadEcho']:name==='Variants'?['loadVariants']:name==='Retry'?['loadRetry']:name==='Pausable'?['loadPausable']:name==='Gate'?['loadGate']:name==='Lenses'?['loadLenses']:name==='Verdict'?['loadVerdict']:name==='Keeper'?['loadKeeper']:[]
    assert.deepEqual(accepted,expected,'Review changed coverage for '+name)
  }
  for(const file of files.filter(p=>p.startsWith('examples/')&&p.endsWith('.alula.json')))
    register(JSON.parse(read(file)),file)
  for(const key of ['choose','flags']) {
    const src='examples/admission/'+key+'.alula.md'
    assert.deepEqual(read(src),readFileSync('test/admission/fixtures-038/'+key+'.alula.md'))
    register(JSON.parse(readFileSync('test/admission/fixtures-038/'+key+'.json')),src)
  }
  const {loadNested}=await installedNested(app)
  const independent=independentCases()
  const extraRuns=await nestedTrace(independent,loadNested)
  nativeNested(cli,independent,checkNested(independent,extraRuns))
  report.independent={histories:extraRuns.length,steps:extraRuns.flat().length}
  report.records=await recordChecks(recordCases(),loadNested)
  assert.deepEqual(report.records,{atomic:18,replay:18,valid:4})
  for(const suite of recordCases()) {
    const valid=checkNested(suite,await nestedTrace(suite,loadNested))
    nativeNested(cli,suite,[...suite.malformed,...valid])
  }
  report.dashboardMismatch=await dashboardControl(cli,loadNested)
  report.arithmeticRefused=await arithmeticRefusals(arithmeticInvalid(),loadNested)
  assert.equal(report.arithmeticRefused,18)
  report.conditionalRefused=await arithmeticRefusals(conditionalInvalid(),loadNested)
  assert.equal(report.conditionalRefused,16)
  report.truncRefused=await arithmeticRefusals(truncInvalid(),loadNested)
  assert.equal(report.truncRefused,16)
  report.trunc=[]
  for(const name of truncNames) {
    const suite=truncCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.trunc.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.productRefused=await arithmeticRefusals(productInvalid(),loadNested)
  assert.equal(report.productRefused,16)
  report.product=[]
  for(const name of productNames) {
    const suite=productCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.product.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.finiteRefused=await arithmeticRefusals(finiteInvalid(),loadNested)
  assert.equal(report.finiteRefused,16)
  report.finite=[]
  for(const name of finiteNames) {
    const suite=finiteCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.finite.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.domainRefused=await arithmeticRefusals(domainInvalid(),loadNested)
  assert.equal(report.domainRefused,16)
  report.domain=[]
  for(const name of domainNames) {
    const suite=domainCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.domain.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.discRefused=await arithmeticRefusals(discInvalid(),loadNested)
  assert.equal(report.discRefused,16)
  report.disc=[]
  for(const name of discNames) {
    const suite=discCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.disc.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.residueRefused=await arithmeticRefusals(residueInvalid(),loadNested)
  assert.equal(report.residueRefused,16)
  report.residue=[]
  for(const name of residueNames) {
    const suite=residueCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.residue.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.divisorRefused=await arithmeticRefusals(divisorInvalid(),loadNested)
  assert.equal(report.divisorRefused,16)
  report.divisor=[]
  for(const name of divisorNames) {
    const suite=divisorCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.divisor.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.rootRefused=await arithmeticRefusals(rootInvalid(),loadNested)
  assert.equal(report.rootRefused,16)
  report.root=[]
  for(const name of rootNames) {
    const suite=rootCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.root.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.dependentRefused=await arithmeticRefusals(dependentInvalid(),loadNested)
  assert.equal(report.dependentRefused,16)
  report.dependent=[]
  for(const name of dependentNames) {
    const suite=dependentCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.dependent.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.quadRefused=await arithmeticRefusals(quadInvalid(),loadNested)
  assert.equal(report.quadRefused,16)
  report.quad=[]
  for(const name of quadNames) {
    const suite=quadCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.quad.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.linearRefused=await arithmeticRefusals(linearInvalid(),loadNested)
  assert.equal(report.linearRefused,16)
  report.linear=[]
  for(const name of linearNames) {
    const suite=linearCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.linear.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.affineRefused=await arithmeticRefusals(affineInvalid(),loadNested)
  assert.equal(report.affineRefused,16)
  report.affine=[]
  for(const name of affineNames) {
    const suite=affineCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.affine.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.offsetRefused=await arithmeticRefusals(offsetInvalid(),loadNested)
  assert.equal(report.offsetRefused,16)
  report.offset=[]
  for(const name of offsetNames) {
    const suite=offsetCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.offset.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.repeatedRefused=await arithmeticRefusals(repeatedInvalid(),loadNested)
  assert.equal(report.repeatedRefused,16)
  report.repeated=[]
  for(const name of repeatedNames) {
    const suite=repeatedCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.repeated.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.gapBoundRefused=await arithmeticRefusals(gapBoundInvalid(),loadNested)
  assert.equal(report.gapBoundRefused,16)
  report.gapBound=[]
  for(const name of gapBoundNames) {
    const suite=gapBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.gapBound.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.signedBoundRefused=await arithmeticRefusals(signedBoundInvalid(),loadNested)
  assert.equal(report.signedBoundRefused,16)
  report.signedBound=[]
  for(const name of signedBoundNames) {
    const suite=signedBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.signedBound.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.choiceBoundRefused=await arithmeticRefusals(choiceBoundInvalid(),loadNested)
  assert.equal(report.choiceBoundRefused,16)
  report.choiceBound=[]
  for(const name of choiceBoundNames) {
    const suite=choiceBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.choiceBound.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.predicateBoundRefused=await arithmeticRefusals(predicateBoundInvalid(),loadNested)
  assert.equal(report.predicateBoundRefused,16)
  report.predicateBound=[]
  for(const name of predicateBoundNames) {
    const suite=predicateBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.predicateBound.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.matchBoundRefused=await arithmeticRefusals(matchBoundInvalid(),loadNested)
  assert.equal(report.matchBoundRefused,16)
  report.matchBound=[]
  for(const name of matchBoundNames) {
    const suite=matchBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.matchBound.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.foldResultRefused=await arithmeticRefusals(foldResultInvalid(),loadNested)
  assert.equal(report.foldResultRefused,16)
  report.foldResult=[]
  for(const name of foldResultNames) {
    const suite=foldResultCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.foldResult.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.rowBoundRefused=await arithmeticRefusals(rowBoundInvalid(),loadNested)
  assert.equal(report.rowBoundRefused,16)
  report.rowBound=[]
  for(const name of rowBoundNames) {
    const suite=rowBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.rowBound.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.listBoundRefused=await arithmeticRefusals(listBoundInvalid(),loadNested)
  assert.equal(report.listBoundRefused,16)
  report.listBound=[]
  for(const name of listBoundNames) {
    const suite=listBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.listBound.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.intFoldRefused=await arithmeticRefusals(intFoldInvalid(),loadNested)
  assert.equal(report.intFoldRefused,16)
  report.intFold=[]
  for(const name of intFoldNames) {
    const suite=intFoldCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.intFold.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.typedJoinRefused=await arithmeticRefusals(typedJoinInvalid(),loadNested)
  assert.equal(report.typedJoinRefused,16)
  report.typedJoin=[]
  for(const name of typedJoinNames) {
    const suite=typedJoinCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.typedJoin.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.listJoinRefused=await arithmeticRefusals(listJoinInvalid(),loadNested)
  assert.equal(report.listJoinRefused,16)
  report.listJoin=[]
  for(const name of listJoinNames) {
    const suite=listJoinCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.listJoin.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.optionalEqualityRefused=await arithmeticRefusals(optionalEqualityInvalid(),loadNested)
  assert.equal(report.optionalEqualityRefused,16)
  report.optionalEquality=[]
  for(const name of optionalEqualityNames) {
    const suite=optionalEqualityCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.optionalEquality.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.optionalMapRefused=await arithmeticRefusals(optionalMapInvalid(),loadNested)
  assert.equal(report.optionalMapRefused,16)
  report.optionalMap=[]
  for(const name of optionalMapNames) {
    const suite=optionalMapCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.optionalMap.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.layerGuardRefused=await arithmeticRefusals(layerGuardInvalid(),loadNested)
  assert.equal(report.layerGuardRefused,16)
  report.layerGuard=[]
  for(const name of layerGuardNames) {
    const suite=layerGuardCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.layerGuard.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.optionalReduceRefused=await arithmeticRefusals(optionalReduceInvalid(),loadNested)
  assert.equal(report.optionalReduceRefused,16)
  report.optionalReduce=[]
  for(const name of optionalReduceNames) {
    const suite=optionalReduceCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.optionalReduce.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.optionalOpRefused=await arithmeticRefusals(optionalOpInvalid(),loadNested)
  assert.equal(report.optionalOpRefused,16)
  report.optionalOp=[]
  for(const name of optionalOpNames) {
    const suite=optionalOpCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.optionalOp.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.optionalItemRefused=await arithmeticRefusals(optionalItemInvalid(),loadNested)
  assert.equal(report.optionalItemRefused,16)
  report.optionalItem=[]
  for(const name of optionalItemNames) {
    const suite=optionalItemCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.optionalItem.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.emptyListRefused=await arithmeticRefusals(emptyListInvalid(),loadNested)
  assert.equal(report.emptyListRefused,16)
  report.emptyList=[]
  for(const name of emptyListNames) {
    const suite=emptyListCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.emptyList.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.rowCompareRefused=await arithmeticRefusals(rowCompareInvalid(),loadNested)
  assert.equal(report.rowCompareRefused,16)
  report.rowCompare=[]
  for(const name of rowCompareNames) {
    const suite=rowCompareCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.rowCompare.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.rowFoldRefused=await arithmeticRefusals(rowFoldInvalid(),loadNested)
  assert.equal(report.rowFoldRefused,16)
  report.rowFold=[]
  for(const name of rowFoldNames) {
    const suite=rowFoldCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.rowFold.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.rowSearchRefused=await arithmeticRefusals(rowSearchInvalid(),loadNested)
  assert.equal(report.rowSearchRefused,16)
  report.rowSearch=[]
  for(const name of rowSearchNames) {
    const suite=rowSearchCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.rowSearch.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.rowOpRefused=await arithmeticRefusals(rowOpInvalid(),loadNested)
  assert.equal(report.rowOpRefused,16)
  report.rowOps=[]
  for(const name of rowOpNames) {
    const suite=rowOpCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.rowOps.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.rowRefused=await arithmeticRefusals(rowInvalid(),loadNested)
  assert.equal(report.rowRefused,16)
  report.rows=[]
  for(const name of rowNames) {
    const suite=rowCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.rows.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.sequenceRefused=await arithmeticRefusals(sequenceInvalid(),loadNested)
  assert.equal(report.sequenceRefused,16)
  report.sequence=[]
  for(const name of sequenceNames) {
    const suite=sequenceCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.sequence.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.equalityRefused=await arithmeticRefusals(equalityInvalid(),loadNested)
  assert.equal(report.equalityRefused,16)
  report.equality=[]
  for(const name of equalityNames) {
    const suite=equalityCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.equality.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.coalesceRefused=await arithmeticRefusals(coalesceInvalid(),loadNested)
  assert.equal(report.coalesceRefused,16)
  report.coalesce=[]
  for(const name of coalesceNames) {
    const suite=coalesceCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.coalesce.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.layerRefused=await arithmeticRefusals(layerInvalid(),loadNested)
  assert.equal(report.layerRefused,16)
  report.layers=[]
  for(const name of layerNames) {
    const suite=layerCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.layers.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.presenceRefused=await arithmeticRefusals(presenceInvalid(),loadNested)
  assert.equal(report.presenceRefused,16)
  report.presence=[]
  for(const name of presenceNames) {
    const suite=presenceCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.presence.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.optionalRefused=await arithmeticRefusals(optionalInvalid(),loadNested)
  assert.equal(report.optionalRefused,16)
  report.optionals=[]
  for(const name of optionalNames) {
    const suite=optionalCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.optionals.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.searchRefused=await arithmeticRefusals(searchInvalid(),loadNested)
  assert.equal(report.searchRefused,16)
  report.searches=[]
  for(const name of searchNames) {
    const suite=searchCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.searches.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.foldRefused=await arithmeticRefusals(foldInvalid(),loadNested)
  assert.equal(report.foldRefused,16)
  report.folds=[]
  for(const name of foldNames) {
    const suite=foldCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.folds.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.listRefused=await arithmeticRefusals(listInvalid(),loadNested)
  assert.equal(report.listRefused,16)
  report.lists=[]
  for(const name of listNames) {
    const suite=listCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.lists.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.boundRefused=await arithmeticRefusals(boundInvalid(),loadNested)
  assert.equal(report.boundRefused,16)
  report.bounds=[]
  for(const name of boundNames) {
    const suite=boundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.bounds.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.blockRefused=await arithmeticRefusals(blockInvalid(),loadNested)
  assert.equal(report.blockRefused,16)
  report.blocks=[]
  for(const name of blockNames) {
    const suite=blockCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.blocks.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.conditional=[]
  for(const name of conditionalNames) {
    const suite=conditionalCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.conditional.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.arithmetic=[]
  for(const name of arithmeticNames) {
    const suite=arithmeticCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.arithmetic.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.logic=[]
  for(const name of logicNames) {
    const suite=logicCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.logic.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.schemas=[]
  for(const name of schemaNames) {
    const suite=schemaCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.schemas.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.composites=[]
  for(const name of compositeNames) {
    const suite=compositeCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.composites.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.panels=[]
  for(const name of panelNames) {
    const suite=panelCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.panels.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.children=[]
  for(const name of childNames) {
    const suite=childCases(name)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.children.push({name,histories:runs.length,steps:runs.flat().length})
  }
  report.results=[]
  for(const name of ['Rating','Consent']) for(const changed of [false,true]) {
    const suite=resultCases(name,changed)
    const runs=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,runs))
    report.results.push({name,changed,histories:runs.length,steps:runs.flat().length})
  }
  const nested=nestedCases(false,join(root,'examples'),false)
  for(const tree of trees.values()) await assert.rejects(loadNested(tree),TypeError)
  const runs=await nestedTrace(nested,loadNested)
  nativeNested(cli,nested,checkNested(nested,runs))
  report.nestedSteps=runs.flat().length
  assert.equal(report.nestedSteps,78)
  report.pairs=[{parent:'caller',child:'callee',loader:'loadNested'}]
  const coveredGroups=new Map()
  for(const name of ['fan','batch']) {
    const suite=groupCases(name,false,join(root,'examples'),false)
    const groupRuns=await nestedTrace(suite,loadNested)
    nativeNested(cli,suite,checkNested(suite,groupRuns))
    report[name+'Steps']=groupRuns.flat().length
    assert.equal(report[name+'Steps'],name==='fan'?41:15)
    report.pairs.push({parent:suite.pair.parent.machine,child:'callee',loader:'loadNested'})
    for(const test of suite.cases) {
      assert.equal(test.machine,suite.pair.parent.machine)
      coveredGroups.set(JSON.stringify(test),name+'-restart')
    }
  }
  assert.equal(coveredGroups.size,12)
  const decision=loadDecision(trees.get('Admission'))
  const admission=loadAdmission(trees.get('Admission'))
  const typed=load(trees.get('Admission'))
  const flags=loadLocal(trees.get('SplitAdmission'))
  async function compareNativeTrace(scenario) {
      const [loader,program]={
        Pausable:[loadPausable,'examples/pausable.alula.json'],
        Gate:[loadGate,'examples/gate.alula.json'],
        Lenses:[loadLenses,'examples/lenses.alula.json'],
        Verdict:[loadVerdict,'examples/verdict.alula.json'],
        Keeper:[loadKeeper,'examples/keeper.alula.json'],
        Retry:[loadRetry,'examples/retry.alula.json'],
        Echo:[loadEcho,'examples/echo.alula.json'],
        Variants:[loadVariants,'examples/variants.alula.json'],
        ChatSession:[loadChat,'examples/chat/chat.alula.json']
      }[scenario.machine]
      const tree=trees.get(scenario.machine)
      const [trace]=await chatTrace({tree,cases:[scenario]},loader)
      checkChat(scenario,trace)
      // Native run checks every supplied expectation. Include the fields
      // absent from the upstream tests, notably the inbox before pump().
      const temp=mkdtempSync(join(tmpdir(),'chat-reference-'))
      try {
        const path=join(temp,'trace.alula.test.json')
        scenario.steps.forEach((s,i)=>{ s.expect=trace[i][0] })
        writeFileSync(path,JSON.stringify(scenario))
        assert.equal(native(['run',join(root,program),path]),'ok',scenario.name)
        return trace.length
      } finally { rmSync(temp,{recursive:true,force:true}) }
  }
  const extra=extraCases()
  assert.equal(extra.length,36)
  report.chatExtra=extra.length
  for(const scenario of extra) await compareNativeTrace(scenario)
  for(const file of tests) {
    const {machine,steps}=JSON.parse(read(file))
    assert.ok(trees.has(machine),machine)
    const group=coveredGroups.get(JSON.stringify(JSON.parse(read(file))))
    if(group) {
      report.traces[file]=group
      continue
    }
    if(machine==='caller'&&file.startsWith('examples/tests/nested-call-')) {
      report.traces[file]='nested-restart'
      continue
    }
    if(machine==='Pausable') {
      report.pausableSteps=(report.pausableSteps??0)+await compareNativeTrace(JSON.parse(read(file)))
      report.traces[file]='pausable-restart'
      continue
    }
    if(machine==='Gate') {
      report.gateSteps=(report.gateSteps??0)+await compareNativeTrace(JSON.parse(read(file)))
      report.traces[file]='gate-restart'
      continue
    }
    if(machine==='Lenses') {
      report.lensesSteps=(report.lensesSteps??0)+await compareNativeTrace(JSON.parse(read(file)))
      report.traces[file]='lenses-restart'
      continue
    }
    if(machine==='Verdict') {
      report.verdictSteps=(report.verdictSteps??0)+await compareNativeTrace(JSON.parse(read(file)))
      report.traces[file]='verdict-restart'
      continue
    }
    if(machine==='Keeper') {
      report.keeperSteps=(report.keeperSteps??0)+await compareNativeTrace(JSON.parse(read(file)))
      report.traces[file]='keeper-restart'
      continue
    }
    if(machine==='Retry') {
      report.retrySteps=(report.retrySteps??0)+await compareNativeTrace(JSON.parse(read(file)))
      report.traces[file]='retry-restart'
    } else if(machine==='Variants') {
      report.variantSteps=(report.variantSteps??0)+await compareNativeTrace(JSON.parse(read(file)))
      report.traces[file]='variants-restart'
    } else if(machine==='Echo') {
      report.echoSteps=(report.echoSteps??0)+await compareNativeTrace(JSON.parse(read(file)))
      report.traces[file]='echo-restart'
    } else if(machine==='ChatSession') {
      const scenario=JSON.parse(read(file))
      report.chatSteps=(report.chatSteps??0)+await compareNativeTrace(scenario)
      report.traces[file]='chat-restart'
    } else if(['Calc','Router'].includes(machine)) {
      replay(loadOperation,trees.get(machine),JSON.parse(read(file)))
      report.traces[file]='operation-step'
    } else if(machine==='Admission') {
      assert.equal(steps.length,1)
      const {event,expect}=steps[0]
      const observation=admission(event.input)
      assert.deepEqual(observation,{journal:[],...expect})
      assert.equal(JSON.stringify(observation.journal),JSON.stringify(expect.journal??[]))
      const named=Object.fromEntries(Object.entries(event.input).map(([k,v])=>[k,v.name]))
      if(expect.outcome==='refusal:NoResult') {
        assert.throws(()=>typed(event.input),TypeError)
        assert.throws(()=>decision(named),TypeError)
        report.traces[file]='admission-refusal'
        continue
      }
      const result=decision.explain(named)
      assert.equal(result.end,expect.state)
      assert.equal('answer:'+JSON.stringify(result.result),expect.outcome)
      assert.deepEqual(typed(event.input),result.result)
      report.traces[file]='decision-result'
    } else if(machine==='SplitAdmission') {
      let run=flags.create()
      for(const {do:action,event,expect} of steps) {
        if(action==='restart') run=flags.resume(JSON.parse(JSON.stringify(run.checkpoint())))
        else if(action==='feed' && event.kind==='signal') run.transition(event.name)
        else assert.deepEqual([action,event],['feed',{kind:'start'}])
        const snapshot=run.snapshot()
        assert.equal(snapshot.state,expect.state)
        if(expect.data) assert.deepEqual(snapshot.data,expect.data)
        assert.equal(outcome(snapshot.answer),expect.outcome)
      }
      report.traces[file]='local-state-data-answer'
    } else report.traces[file]='unsupported'
  }
  report.counts=Object.fromEntries(Object.entries(Object.groupBy(Object.values(report.traces),v=>v)).map(([k,v])=>[k,v.length]))
  assert.equal(report.pausableSteps,9)
  assert.equal(report.gateSteps,16)
  assert.equal(report.lensesSteps,8)
  assert.equal(report.verdictSteps,6)
  assert.equal(report.keeperSteps,7)
  assert.equal(report.retrySteps,13)
  assert.equal(report.variantSteps,12)
  assert.equal(report.echoSteps,13)
  assert.equal(report.chatSteps,126)
  assert.deepEqual(report.counts,{'decision-result':4,'admission-refusal':1,'local-state-data-answer':1,'operation-step':8,'chat-restart':39,'echo-restart':4,'variants-restart':5,'retry-restart':4,'keeper-restart':3,'verdict-restart':3,'lenses-restart':3,'gate-restart':5,'pausable-restart':3,'nested-restart':18,'fan-restart':9,'batch-restart':3})
  // Non-null answers must survive JSON, restart and native comparison even
  // when JavaScript would coerce them to false. Keep these out of the 113.
  report.answerChecks=[]
  for(const [treeFile,testFile,expected] of [
    ['test/local/false.alula.json','test/local/negative.alula.test.json',false],
    ['test/native-session/fixtures/038/move.json','test/native-session/fixtures/move/empty.alula.test.json','']
  ]) {
    assert.equal(native(['run',treeFile,testFile]),'ok')
    const factory=loadLocal(JSON.parse(readFileSync(treeFile)))
    let run=factory.create()
    for(const {event,expect} of JSON.parse(readFileSync(testFile)).steps) {
      if(event.kind==='signal') run.transition(event.name,event.name==='drop'?{card:event.input}:{})
      else assert.equal(event.kind,'start')
      run=factory.resume(JSON.parse(JSON.stringify(run.checkpoint())))
      const snapshot=run.snapshot()
      assert.equal(snapshot.state,expect.state)
      if(Object.hasOwn(expect,'outcome')) assert.equal(outcome(snapshot.answer),expect.outcome)
    }
    assert.equal(run.snapshot().answer,expected)
    report.answerChecks.push(outcome(expected))
  }
  report.ok=true
} catch(error) { report.error=error.stack;process.exitCode=1 }
console.log(JSON.stringify(report))
