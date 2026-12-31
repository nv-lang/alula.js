import {reconcile} from './reconcile.mjs'
import {receiptSkip} from './receipt-skip.mjs'
import {receiptWindow} from './receipt-window.mjs'
import {timerReceipts} from './timer-receipts.mjs'
import {timerWriters} from './timer-writers.mjs'
import {timerHost} from './timer-host.mjs'
import {truncNames,truncCases,productNames,productCases,finiteNames,finiteCases,domainNames,domainCases,discNames,discCases,residueNames,residueCases,divisorNames,divisorCases,rootNames,rootCases,dependentNames,dependentCases,quadNames,quadCases,linearNames,linearCases,affineNames,affineCases,offsetNames,offsetCases,repeatedNames,repeatedCases,gapBoundNames,gapBoundCases,signedBoundNames,signedBoundCases,choiceBoundCases,choiceBoundNames,predicateBoundCases,predicateBoundNames,matchBoundCases,matchBoundNames,foldResultCases,foldResultNames,rowBoundCases,rowBoundNames,listBoundCases,listBoundNames,intFoldCases,intFoldNames,typedJoinCases,typedJoinNames,listJoinCases,listJoinNames,optionalEqualityCases,optionalEqualityNames,optionalMapCases,optionalMapNames,layerGuardCases,layerGuardNames,optionalReduceCases,optionalReduceNames,optionalOpCases,optionalOpNames,optionalItemCases,optionalItemNames,emptyListCases,emptyListNames,rowCompareCases,rowCompareNames,rowFoldCases,rowFoldNames,rowSearchCases,rowSearchNames,rowOpCases,rowOpNames,rowCases,rowNames,sequenceCases,sequenceNames,equalityCases,equalityNames,coalesceCases,coalesceNames,layerCases,layerNames,presenceCases,presenceNames,optionalCases,optionalNames,searchCases,searchNames,foldCases,foldNames,listCases,listNames,boundCases,boundNames,blockCases,blockNames,conditionalCases,conditionalNames,arithmeticCases,arithmeticNames,logicCases,logicNames,schemaCases,schemaNames,compositeCases,compositeNames,panelCases,panelNames,childCases,childNames,resultCases,independentCases,groupCases,nestedCases} from './nested-cases.mjs'
import {pausableCases} from './pausable-cases.mjs'
import {gateCases} from './gate-cases.mjs'
import {lensesCases} from './lenses-cases.mjs'
import {verdictCases} from './verdict-cases.mjs'
import {keeperCases} from './keeper-cases.mjs'
import {echoTree} from './echo-cases.mjs'
import {alternateVariants} from './variant-cases.mjs'
import {boundedRetry} from './retry-cases.mjs'
import {installedAdmission,installedEcho,installedVariants,installedNested,installedPausable,installedGate,installedLenses,installedVerdict,installedKeeper,installedRetry} from './installed-sdk.mjs'
import {admissionCases,admissionTree} from './admission-cases.mjs'
// Both directories are isolated offline consumers prepared by verify-release.
import assert from 'node:assert/strict'
import {readFileSync, realpathSync} from 'node:fs'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const read = file => JSON.parse(readFileSync(new URL('../' + file, import.meta.url)))
const trees = {
  '0.34': read('fixtures/move/move.json'),
  '0.36': read('test/native-session/fixtures/036/move.json'),
  '0.37': read('test/native-session/fixtures/037/move.json'),
  '0.38': read('test/native-session/fixtures/038/move.json')
}
const save = run => JSON.parse(JSON.stringify(run.checkpoint()))

async function consumer(dir) {
  const root = realpathSync(dir)
  const require = createRequire(join(root, 'package.json'))
  const entry = realpathSync(require.resolve('alula/session'))
  assert.equal(entry, join(root, 'node_modules/alula/src/session.mjs'))
  return import(pathToFileURL(entry))
}

// Persist the operation ID separately. A restored pending record can still
// select the confirm row even after the host has committed that operation.
function roundTrip(previous, candidate, point, id, answer, injectRepeat = false) {
  const effects = []
  const sent = new Set()
  function dispatch(result, key) {
    if (result.status === 'applied' && result.snapshot.answer !== null && (injectRepeat || !sent.has(key))) {
      effects.push(result.snapshot.answer)
      sent.add(key)
    }
  }
  const upgraded = candidate.resume(point)
  const done = upgraded.transition('confirm')
  assert.equal(done.status, 'applied')
  assert.equal(done.snapshot.answer, answer)
  dispatch(done, id)
  const completed = save(upgraded)
  const replay = previous.resume(point).transition('confirm')
  assert.equal(replay.status, 'applied')
  dispatch(replay, id)
  assert.deepEqual(effects, [answer], 'pending replay duplicated a write')
  for (const factory of [previous, candidate]) {
    const back = factory.resume(completed)
    assert.deepEqual(back.snapshot(), done.snapshot)
    const retry = back.transition('confirm')
    assert.equal(retry.status, 'ignored')
    assert.deepEqual(retry.snapshot, done.snapshot)
    dispatch(retry, 'fresh-host')
  }
  assert.deepEqual(effects, [answer], 'terminal replay duplicated a write')
  return {effects: effects.length, pendingReplay: replay.status, terminalRetries: 2}
}

async function verify(previousDir, candidateDir) {
  const previous = await consumer(previousDir)
  const candidate = await consumer(candidateDir)
  assert.notEqual(previous.loadSession, candidate.loadSession)
  const report = {trees: {}, refused: 0}
  const examples = admissionCases()
  const oldRoot = realpathSync(previousDir)
  const oldEntry = createRequire(join(oldRoot,'package.json')).resolve('alula')
  assert.equal(realpathSync(oldEntry),join(oldRoot,'node_modules/alula/src/index.mjs'))
  const {load} = await import(pathToFileURL(oldEntry))
  function legacy() {
    const run = load(admissionTree)
    for (const {input,expect} of examples) {
      if (expect.journal.length) assert.throws(()=>run(input),TypeError)
      else assert.equal('answer:'+JSON.stringify(run(input)),expect.outcome)
    }
  }
  const oldRefusal = () => assert.throws(()=>load(echoTree),TypeError)
  oldRefusal()
  const {loadEcho} = await installedEcho(candidateDir)
  const factory = loadEcho(echoTree)
  const echo = factory.create()
  echo.feed({kind:'start'})
  echo.feed({kind:'signal',name:'message',input:'before rollback'})
  const saved = JSON.stringify(echo.checkpoint())
  oldRefusal()
  assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(saved)),TypeError)
  const resumed = factory.restore(JSON.parse(saved))
  assert.deepEqual(resumed.snapshot().journal,[])
  assert.equal(resumed.feed({kind:'signal',name:'close'}).outcome,'answer:1')
  report.echo = {oldRefused:true,restored:true}
  const {loadVariants} = await installedVariants(candidateDir)
  const {tree:dispatch,cases} = alternateVariants()
  const agent = loadVariants(dispatch)
  const live = agent.create()
  const [start,again,,complete] = cases[0].steps
  live.feed(start.event)
  live.feed(again.event)
  const held = JSON.stringify(live.checkpoint())
  assert.throws(()=>load(dispatch),TypeError)
  assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(held)),TypeError)
  const back = agent.restore(JSON.parse(held))
  assert.deepEqual(back.snapshot().journal,[])
  assert.deepEqual(back.snapshot().sent,['agent-1','agent-2'])
  assert.deepEqual(back.pending().input,{task:'dispatch',attempts:2})
  assert.equal(back.feed(complete.event).outcome,'answer:yes')
  report.variants = {oldRefused:true,restored:true}
  report.timerHost=timerHost(candidateDir,loadVariants)
  report.timerWriters=await timerWriters(candidateDir)
  report.timerReceipts=await timerReceipts(candidateDir)
  report.receiptWindow=await receiptWindow(candidateDir)
  report.receiptSkip=await receiptSkip(candidateDir)
  report.reconcile=await reconcile(candidateDir)
  const {loadNested} = await installedNested(candidateDir)
  const independent=independentCases()
  const catalog=await loadNested(independent.pair)
  const writer=catalog.create()
  for(const {expect,also,...command} of independent.cases[1].steps.slice(0,3)) writer.step(command)
  const pendingCard=JSON.stringify(writer.checkpoint())
  assert.throws(()=>load(independent.pair.parent),TypeError)
  assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(pendingCard)),TypeError)
  const card=catalog.restore(JSON.parse(pendingCard))
  assert.deepEqual(card.snapshot().parent.queue,['send writer-1','in answer'])
  for(const {expect,also,...command} of independent.cases[1].steps.slice(3)) card.step(command)
  assert.equal(card.snapshot().parent.outcome,'answer:blue8')
  assert.deepEqual(card.snapshot().parent.queue,[])
  report.independent={oldRefused:true,restored:true}
  report.trunc=[]
  for(const name of truncNames) {
    const suite=truncCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.trunc.push({name,outcome,restored:true})
  }
  report.product=[]
  for(const name of productNames) {
    const suite=productCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.product.push({name,outcome,restored:true})
  }
  report.finite=[]
  for(const name of finiteNames) {
    const suite=finiteCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.finite.push({name,outcome,restored:true})
  }
  report.domain=[]
  for(const name of domainNames) {
    const suite=domainCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.domain.push({name,outcome,restored:true})
  }
  report.disc=[]
  for(const name of discNames) {
    const suite=discCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.disc.push({name,outcome,restored:true})
  }
  report.residue=[]
  for(const name of residueNames) {
    const suite=residueCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.residue.push({name,outcome,restored:true})
  }
  report.divisor=[]
  for(const name of divisorNames) {
    const suite=divisorCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.divisor.push({name,outcome,restored:true})
  }
  report.root=[]
  for(const name of rootNames) {
    const suite=rootCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.root.push({name,outcome,restored:true})
  }
  report.dependent=[]
  for(const name of dependentNames) {
    const suite=dependentCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.dependent.push({name,outcome,restored:true})
  }
  report.quad=[]
  for(const name of quadNames) {
    const suite=quadCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.quad.push({name,outcome,restored:true})
  }
  report.linear=[]
  for(const name of linearNames) {
    const suite=linearCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.linear.push({name,outcome,restored:true})
  }
  report.affine=[]
  for(const name of affineNames) {
    const suite=affineCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.affine.push({name,outcome,restored:true})
  }
  report.offset=[]
  for(const name of offsetNames) {
    const suite=offsetCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.offset.push({name,outcome,restored:true})
  }
  report.repeated=[]
  for(const name of repeatedNames) {
    const suite=repeatedCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.repeated.push({name,outcome,restored:true})
  }
  report.gapBound=[]
  for(const name of gapBoundNames) {
    const suite=gapBoundCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.gapBound.push({name,outcome,restored:true})
  }
  report.signedBound=[]
  for(const name of signedBoundNames) {
    const suite=signedBoundCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.signedBound.push({name,outcome,restored:true})
  }
  report.choiceBound=[]
  for(const name of choiceBoundNames) {
    const suite=choiceBoundCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.choiceBound.push({name,outcome,restored:true})
  }
  report.predicateBound=[]
  for(const name of predicateBoundNames) {
    const suite=predicateBoundCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.predicateBound.push({name,outcome,restored:true})
  }
  report.matchBound=[]
  for(const name of matchBoundNames) {
    const suite=matchBoundCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.matchBound.push({name,outcome,restored:true})
  }
  report.foldResult=[]
  for(const name of foldResultNames) {
    const suite=foldResultCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.foldResult.push({name,outcome,restored:true})
  }
  report.rowBound=[]
  for(const name of rowBoundNames) {
    const suite=rowBoundCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.rowBound.push({name,outcome,restored:true})
  }
  report.listBound=[]
  for(const name of listBoundNames) {
    const suite=listBoundCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.listBound.push({name,outcome,restored:true})
  }
  report.intFold=[]
  for(const name of intFoldNames) {
    const suite=intFoldCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.intFold.push({name,outcome,restored:true})
  }
  report.typedJoin=[]
  for(const name of typedJoinNames) {
    const suite=typedJoinCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.typedJoin.push({name,outcome,restored:true})
  }
  report.listJoin=[]
  for(const name of listJoinNames) {
    const suite=listJoinCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.listJoin.push({name,outcome,restored:true})
  }
  report.optionalEquality=[]
  for(const name of optionalEqualityNames) {
    const suite=optionalEqualityCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.optionalEquality.push({name,outcome,restored:true})
  }
  report.optionalMap=[]
  for(const name of optionalMapNames) {
    const suite=optionalMapCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.optionalMap.push({name,outcome,restored:true})
  }
  report.layerGuard=[]
  for(const name of layerGuardNames) {
    const suite=layerGuardCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.layerGuard.push({name,outcome,restored:true})
  }
  report.optionalReduce=[]
  for(const name of optionalReduceNames) {
    const suite=optionalReduceCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.optionalReduce.push({name,outcome,restored:true})
  }
  report.optionalOp=[]
  for(const name of optionalOpNames) {
    const suite=optionalOpCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.optionalOp.push({name,outcome,restored:true})
  }
  report.optionalItem=[]
  for(const name of optionalItemNames) {
    const suite=optionalItemCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.optionalItem.push({name,outcome,restored:true})
  }
  report.emptyList=[]
  for(const name of emptyListNames) {
    const suite=emptyListCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.emptyList.push({name,outcome,restored:true})
  }
  report.rowCompare=[]
  for(const name of rowCompareNames) {
    const suite=rowCompareCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.rowCompare.push({name,outcome,restored:true})
  }
  report.rowFold=[]
  for(const name of rowFoldNames) {
    const suite=rowFoldCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.rowFold.push({name,outcome,restored:true})
  }
  report.rowSearch=[]
  for(const name of rowSearchNames) {
    const suite=rowSearchCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.rowSearch.push({name,outcome,restored:true})
  }
  report.rowOps=[]
  for(const name of rowOpNames) {
    const suite=rowOpCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.rowOps.push({name,outcome,restored:true})
  }
  report.rows=[]
  for(const name of rowNames) {
    const suite=rowCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.rows.push({name,outcome,restored:true})
  }
  report.sequence=[]
  for(const name of sequenceNames) {
    const suite=sequenceCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.sequence.push({name,outcome,restored:true})
  }
  report.equality=[]
  for(const name of equalityNames) {
    const suite=equalityCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.equality.push({name,outcome,restored:true})
  }
  report.coalesce=[]
  for(const name of coalesceNames) {
    const suite=coalesceCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.coalesce.push({name,outcome,restored:true})
  }
  report.layers=[]
  for(const name of layerNames) {
    const suite=layerCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.layers.push({name,outcome,restored:true})
  }
  report.presence=[]
  for(const name of presenceNames) {
    const suite=presenceCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.presence.push({name,outcome,restored:true})
  }
  report.optionals=[]
  for(const name of optionalNames) {
    const suite=optionalCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.optionals.push({name,outcome,restored:true})
  }
  report.searches=[]
  for(const name of searchNames) {
    const suite=searchCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.searches.push({name,outcome,restored:true})
  }
  report.folds=[]
  for(const name of foldNames) {
    const suite=foldCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.folds.push({name,outcome,restored:true})
  }
  report.lists=[]
  for(const name of listNames) {
    const suite=listCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.lists.push({name,outcome,restored:true})
  }
  report.bounds=[]
  for(const name of boundNames) {
    const suite=boundCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.bounds.push({name,outcome,restored:true})
  }
  report.blocks=[]
  for(const name of blockNames) {
    const suite=blockCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.blocks.push({name,outcome,restored:true})
  }
  report.conditional=[]
  for(const name of conditionalNames) {
    const suite=conditionalCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.conditional.push({name,outcome,restored:true})
  }
  report.arithmetic=[]
  for(const name of arithmeticNames) {
    const suite=arithmeticCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.arithmetic.push({name,outcome,restored:true})
  }
  report.logic=[]
  for(const name of logicNames) {
    const suite=logicCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.logic.push({name,outcome,restored:true})
  }
  report.schemas=[]
  for(const name of schemaNames) {
    const suite=schemaCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.schemas.push({name,outcome,restored:true})
  }
  report.composites=[]
  for(const name of compositeNames) {
    const suite=compositeCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,name==='Certificate'?['send writer-1','in answer']:['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[0].steps.find(s=>s.expect?.outcome).expect.outcome)
    report.composites.push({name,outcome,restored:true})
  }
  report.panels=[]
  for(const name of panelNames) {
    const suite=panelCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[1].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,suite.cases[1].steps[7].expect.outcome)
    report.panels.push({name,outcome,restored:true})
  }
  report.children=[]
  for(const name of childNames) {
    const suite=childCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[1].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    assert.deepEqual(restored.snapshot().parent.queue,['send writer-1','in answer'])
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,name==='Quantity'?'answer:4':'answer:false')
    report.children.push({name,outcome,restored:true})
  }
  report.results=[]
  for(const name of ['Rating','Consent']) {
    const suite=resultCases(name,true)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    const commands=suite.cases[2].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) run.step(step)
    const point=JSON.stringify(run.checkpoint())
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(point)),TypeError)
    const restored=factory.restore(JSON.parse(point))
    for(const step of commands.slice(3)) restored.step(step)
    const outcome=restored.snapshot().parent.outcome
    assert.equal(outcome,name==='Rating'?'answer:0':'answer:false')
    report.results.push({name,outcome,restored:true})
  }
  report.groups=[]
  for(const name of ['fan','batch']) {
    const suite=groupCases(name)
    const factory=await loadNested(suite.pair)
    const m=factory.create()
    const steps=suite.cases.at(-2).steps.map(({expect,also,...command})=>command)
    for(const step of steps.slice(0,6)) m.step(step)
    const saved=JSON.stringify(m.checkpoint())
    assert.throws(()=>load(suite.pair.parent),TypeError)
    assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(saved)),TypeError)
    const back=factory.restore(JSON.parse(saved))
    assert.deepEqual(back.snapshot().parent.queue,['send a-1','send b-1','in answer'])
    for(const step of steps.slice(6)) back.step(step)
    assert.equal(back.snapshot().parent.outcome,name==='fan'?'answer:["b","a","c"]':'answer:3')
    assert.deepEqual(back.snapshot().parent.queue,[])
    report.groups.push({name,oldRefused:true,restored:true})
  }
  const {pair} = nestedCases()
  const nested = await loadNested(pair)
  const call = nested.create()
  call.step({do:'feed',event:{kind:'start',request:'root',input:{task:'test'}}})
  call.step({do:'feed',on:'callee-1',event:{kind:'answer',request:'agent-1',input:'ok'}})
  const savedPair = JSON.stringify(call.checkpoint())
  assert.throws(()=>load(pair.parent),TypeError)
  assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(savedPair)),TypeError)
  const resumedPair = nested.restore(JSON.parse(savedPair))
  resumedPair.step({do:'restart'})
  const resultPair = resumedPair.step({do:'pump'})
  assert.equal(resultPair.parent.outcome,'answer:ok')
  assert.deepEqual(resultPair['callee-1'].sent,['agent-1'])
  assert.deepEqual(resumedPair.step({do:'pump'}).parent.queue,[])
  report.nested = {oldRefused:true,restored:true}
  const {loadPausable} = await installedPausable(candidateDir)
  const expanded = pausableCases().tree
  const pauseLibrary = loadPausable(expanded)
  const worker = pauseLibrary.create()
  worker.feed({kind:'start'})
  const person = {author:'a',source:'ui',human_word:'stop'}
  worker.feed({kind:'signal',name:'human_stop',input:person})
  const savedWorker = JSON.stringify(worker.checkpoint())
  assert.throws(()=>load(expanded),TypeError)
  assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(savedWorker)),TypeError)
  const resumedWorker = pauseLibrary.restore(JSON.parse(savedWorker))
  resumedWorker.feed({kind:'signal',name:'continue',input:{...person,human_word:'go'}})
  const response = {kind:'answer',name:'answer',request:'worker-1',input:'ok'}
  assert.deepEqual(resumedWorker.feed(response).open,['worker-2'])
  assert.equal(resumedWorker.feed({...response,request:'worker-2'}).outcome,'answer:ok')
  report.pausable = {oldRefused:true,restored:true}
  const {loadGate} = await installedGate(candidateDir)
  const pauseTree = gateCases().tree
  const pauseFactory = loadGate(pauseTree)
  const runningTurn = pauseFactory.create()
  runningTurn.feed({kind:'start'})
  const actor = {author:'a',source:'ui'}
  runningTurn.feed({kind:'signal',name:'stop',input:actor})
  const savedPause = JSON.stringify(runningTurn.checkpoint())
  assert.throws(()=>load(pauseTree),TypeError)
  assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(savedPause)),TypeError)
  const resumedTurn = pauseFactory.restore(JSON.parse(savedPause))
  resumedTurn.feed({kind:'signal',name:'continue',input:actor})
  assert.deepEqual(resumedTurn.feed({kind:'answer',name:'answer',request:'agent-1'}).open,['agent-2'])
  assert.equal(resumedTurn.feed({kind:'answer',name:'answer',request:'agent-2'}).outcome,'answer:1')
  report.gate = {oldRefused:true,restored:true}
  const {loadLenses} = await installedLenses(candidateDir)
  const setTree = lensesCases().tree
  const group = loadLenses(setTree)
  const panel = group.create()
  panel.feed({kind:'start',input:{order:['a','b']}})
  const reply = {kind:'answer',name:'answer',request:'b-1',input:'ok'}
  panel.feed(reply)
  const savedSet = JSON.stringify(panel.checkpoint())
  assert.throws(()=>load(setTree),TypeError)
  assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(savedSet)),TypeError)
  const resumedSet = group.restore(JSON.parse(savedSet))
  assert.deepEqual(resumedSet.feed(reply).open,['a-1'])
  assert.equal(resumedSet.feed({...reply,request:'a-1'}).outcome,'answer:["b","a"]')
  report.lenses = {oldRefused:true,restored:true}
  const {loadVerdict} = await installedVerdict(candidateDir)
  const judgeTree = verdictCases().tree
  const judge = loadVerdict(judgeTree)
  const started = judge.create()
  started.feed({kind:'start'})
  const savedJudge = JSON.stringify(started.checkpoint())
  assert.throws(()=>load(judgeTree),TypeError)
  assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(savedJudge)),TypeError)
  const resumedJudge = judge.restore(JSON.parse(savedJudge))
  assert.equal(resumedJudge.pending().id,'judge-1')
  assert.equal(resumedJudge.feed({kind:'answer',name:'answer',request:'judge-1',
    input:{case:'Accepted',fields:{score:0}}}).outcome,'answer:accepted with 0')
  report.verdict = {oldRefused:true,restored:true}
  const {loadKeeper} = await installedKeeper(candidateDir)
  const gate = keeperCases().tree
  const keeper = loadKeeper(gate)
  const vote = {kind:'signal',name:'allow'}
  const liveGate = keeper.create()
  liveGate.feed({kind:'start'})
  liveGate.feed(vote)
  const pointGate = JSON.stringify(liveGate.checkpoint())
  assert.throws(()=>load(gate),TypeError)
  assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(pointGate)),TypeError)
  const restoredGate = keeper.restore(JSON.parse(pointGate))
  assert.deepEqual(restoredGate.snapshot().journal,[])
  assert.equal(restoredGate.feed(vote).outcome,'answer:2')
  report.keeper = {oldRefused:true,restored:true}
  const {loadRetry} = await installedRetry(candidateDir)
  const limited = boundedRetry()
  const retry = loadRetry(limited.tree)
  const attempt = retry.create()
  const sequence = limited.cases[0].steps
  for(const step of sequence.slice(0,3)) attempt.feed(step.event)
  const finalPoint = JSON.stringify(attempt.checkpoint())
  assert.throws(()=>load(limited.tree),TypeError)
  assert.throws(()=>previous.loadSession(trees['0.38']).resume(JSON.parse(finalPoint)),TypeError)
  const finalAttempt = retry.restore(JSON.parse(finalPoint))
  assert.equal(finalAttempt.pending().id,'agent-3')
  assert.deepEqual(finalAttempt.snapshot().journal,[])
  assert.equal(finalAttempt.feed(sequence[3].event).outcome,'refusal:NoResult')
  report.retry = {oldRefused:true,restored:true,exhausted:true}
  legacy()
  const {loadAdmission} = await installedAdmission(candidateDir)
  const observe = loadAdmission(admissionTree)
  for (const {input,expect} of examples) assert.deepEqual(observe(input),expect)
  legacy()
  report.admission = {cases:examples.length,legacyPasses:2}
  const factories = [previous, candidate].map(sdk => Object.fromEntries(
    Object.entries(trees).map(([v, tree]) => {
      assert.equal(tree.alula_version, v)
      const factory = sdk.loadSession(tree)
      assert.equal(factory.describe().alula_version, v)
      return [v, factory]
    })
  ))
  for (const [v, tree] of Object.entries(trees)) {
    const [old, next] = factories.map(set => set[v])
    const answer = 'card-' + v
    const points = [old, next].map(factory => {
      const run = factory.create()
      assert.equal(run.transition('drop', answer).status, 'applied')
      return save(run)
    })
    for (const point of points) {
      for (const set of factories) {
        for (const [other, factory] of Object.entries(set)) {
          if (other !== v) {
            assert.throws(() => factory.resume(point), TypeError)
            report.refused++
          }
        }
        assert.throws(() => set[v].resume({...point, state: 'Missing'}), TypeError)
      }
      for (const sdk of [previous, candidate]) {
        const changed = sdk.loadSession({...tree, revision: tree.revision + 1})
        assert.throws(() => changed.resume(point), TypeError)
      }
    }
    const forward = roundTrip(old, next, points[0], 'upgrade', answer)
    const reverse = roundTrip(next, old, points[1], 'rollback', answer)
    assert.throws(() => roundTrip(old, next, points[0], 'control', answer, true),
      {code: 'ERR_ASSERTION', message: /pending replay duplicated a write/})
    report.trees[v] = {forward, reverse, duplicateWriteDetected: true}
  }
  return {...report, ok: true}
}

try {
  console.log(JSON.stringify(await verify(...process.argv.slice(2))))
} catch (error) {
  console.log(JSON.stringify({ok: false, error: error.stack}))
  process.exitCode = 1
}
