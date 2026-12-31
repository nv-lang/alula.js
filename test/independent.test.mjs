import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {loadNested} from 'alula/nested'
import {truncNames,truncCases,truncInvalid,productNames,productCases,productInvalid,finiteNames,finiteCases,finiteInvalid,domainNames,domainCases,domainInvalid,discNames,discCases,discInvalid,residueNames,residueCases,residueInvalid,divisorNames,divisorCases,divisorInvalid,rootNames,rootCases,rootInvalid,dependentNames,dependentCases,dependentInvalid,quadNames,quadCases,quadInvalid,linearNames,linearCases,linearInvalid,affineNames,affineCases,affineInvalid,offsetNames,offsetCases,offsetInvalid,repeatedNames,repeatedCases,repeatedInvalid,gapBoundNames,gapBoundCases,gapBoundInvalid,signedBoundNames,signedBoundCases,signedBoundInvalid,choiceBoundNames,choiceBoundCases,choiceBoundInvalid,predicateBoundNames,predicateBoundCases,predicateBoundInvalid,matchBoundNames,matchBoundCases,matchBoundInvalid,foldResultNames,foldResultCases,foldResultInvalid,rowBoundNames,rowBoundCases,rowBoundInvalid,listBoundNames,listBoundCases,listBoundInvalid,intFoldNames,intFoldCases,intFoldInvalid,typedJoinNames,typedJoinCases,typedJoinInvalid,listJoinNames,listJoinCases,listJoinInvalid,optionalEqualityNames,optionalEqualityCases,optionalEqualityInvalid,optionalMapNames,optionalMapCases,optionalMapInvalid,layerGuardNames,layerGuardCases,layerGuardInvalid,optionalReduceNames,optionalReduceCases,optionalReduceInvalid,optionalOpNames,optionalOpCases,optionalOpInvalid,optionalItemNames,optionalItemCases,optionalItemInvalid,emptyListNames,emptyListCases,emptyListInvalid,rowCompareNames,rowCompareCases,rowCompareInvalid,rowFoldNames,rowFoldCases,rowFoldInvalid,rowSearchNames,rowSearchCases,rowSearchInvalid,rowOpNames,rowOpCases,rowOpInvalid,rowNames,rowCases,rowInvalid,sequenceNames,sequenceCases,sequenceInvalid,equalityNames,equalityCases,equalityInvalid,coalesceNames,coalesceCases,coalesceInvalid,layerNames,layerCases,layerInvalid,presenceNames,presenceCases,presenceInvalid,optionalNames,optionalCases,optionalInvalid,searchNames,searchCases,searchInvalid,foldNames,foldCases,foldInvalid,listNames,listCases,listInvalid,boundNames,boundCases,boundInvalid,blockNames,blockCases,blockInvalid,conditionalNames,conditionalCases,conditionalInvalid,arithmeticCases,arithmeticNames,arithmeticInvalid,arithmeticRefusals,dashboardControl,logicNames,logicCases,schemaNames,schemaCases,compositeNames,compositeCases,panelNames,panelCases,recordCases,recordChecks,childNames,childCases,resultCases,independentCases,nativeNested,nestedTrace,checkNested,groupCases} from '../scripts/nested-cases.mjs'
const cli=process.env.ALULA_CLI_038

test('Compile independent sources from scratch and reject an unbound name',{skip:!cli},async()=>{
  const cwd=mkdtempSync(join(tmpdir(),'index-card-'))
  try {
    const compile=name=>spawnSync(resolve(cli),['compile',name+'.alula.md','-o',name+'.alula.json','--force'],{cwd,encoding:'utf8',timeout:30000})
    const root='test/independent'
    const machines=['Caption','IndexCard','Rating','Consent','Inspect','Decide','Transcribe','Measure',...childNames,...panelNames,...compositeNames,...schemaNames,...logicNames,...arithmeticNames,...conditionalNames,...blockNames,...boundNames,...listNames,...foldNames,...searchNames,...optionalNames,...presenceNames,...layerNames,...coalesceNames,...equalityNames,...sequenceNames,...rowNames,...rowOpNames,...rowSearchNames,...rowFoldNames,...rowCompareNames,...emptyListNames,...optionalItemNames,...optionalOpNames,...optionalReduceNames,...layerGuardNames,...optionalMapNames,...optionalEqualityNames,...listJoinNames,...typedJoinNames,...intFoldNames,...listBoundNames,...rowBoundNames,...foldResultNames,...matchBoundNames,...predicateBoundNames,...choiceBoundNames,...signedBoundNames,...gapBoundNames,...repeatedNames,...offsetNames,...affineNames,...linearNames,...quadNames,...dependentNames,...rootNames,...divisorNames,...residueNames,...discNames,...domainNames,...finiteNames,...productNames,...truncNames]
    for(const f of ['libs','registry.md','journal.md',...machines.map(n=>n+'.alula.md')])
      cpSync(join(root,f),join(cwd,f),{recursive:true})
    for(const name of machines) {
      const result=compile(name)
      assert.equal(result.status,0,result.stdout+result.stderr)
      const file=name+'.alula.json'
      assert.deepEqual(readFileSync(join(cwd,file)),readFileSync(join(root,file)))
    }
    const source=join(cwd,'Caption.alula.md')
    writeFileSync(source,readFileSync(source,'utf8').replace('count + 2','missingScore + 2'))
    const bad=compile('Caption')
    assert.equal(bad.status,1,bad.stdout+bad.stderr)
    assert.match(bad.stdout+bad.stderr,/missingScore/)
  } finally {rmSync(cwd,{recursive:true,force:true})}
})

test('Independent pair agrees with CLI before and after restart, deadline and stale reply',{skip:!cli},async()=>{
  const suite=independentCases()
  const traces=await nestedTrace(suite,loadNested)
  assert.equal(traces.flat().length,31)
  const cases=checkNested(suite,traces)
  nativeNested(cli,suite,cases)
  cases[0].steps.at(-1).expect.outcome='answer:blue6'
  nativeNested(cli,suite,[cases[0]],/outcome:/)
  cases[1].steps[2].expect.queue=[]
  nativeNested(cli,suite,[cases[1]],/queue:/)
})

test('Independent calls bind checkpoints to both complete trees',async()=>{
  const suite=independentCases()
  const f=await loadNested(suite.pair)
  const m=f.create()
  for(const {expect,also,...command} of suite.cases[1].steps.slice(0,3)) m.step(command)
  const saved=JSON.parse(JSON.stringify(m.checkpoint()))
  assert.deepEqual(saved.view.parent.queue,['send writer-1','in answer'])
  for(const change of [p=>p.child.ends.rows[0].answer.value.fields.score.right.value=5,
    p=>p.parent.states[0].inputs[1].value.value=9]) {
    const pair=structuredClone(suite.pair)
    change(pair)
    const other=await loadNested(pair)
    assert.throws(()=>other.restore(saved),TypeError)
    const run=other.create()
    for(const {expect,also,...command} of suite.cases[0].steps) run.step(command)
    assert.equal(run.snapshot().parent.outcome,'answer:blue11')
  }
  assert.equal(f.restore(saved).step({do:'pump'}).parent.outcome,'answer:blue8')
})

test('Reject broken scope, types, transitions, Pause expansion and group semantics',async()=>{
  for(const change of [
    p=>p.parent.states[0].inputs[0].value.name='unknown',
    p=>p.parent.states[0].inputs[1].value.value=Number.MAX_SAFE_INTEGER,
    p=>p.parent.states[0].rows[0].actions[0].params[0].value.name='score',
    p=>p.parent.states[0].rows[0].event.bind='party',
    p=>p.parent.states[0].rows[1].to='Published',
    p=>p.parent.ends.rows[0].answer.value.fn='text',
    p=>p.parent.includes[0].hash='changed',
    p=>p.child.states[0].silence.value=0,
    p=>p.child.states[0].rows[1].event.reasons=[],
    p=>p.child.states[0].rows[0].actions[0].code='unknown',
    p=>p.child.states[0].rows[0].actions[1].target='issue',
    p=>p.child.data[7].name='count',
    p=>p.child.ends.rows[0].answer.value.fields.score.left.name='label',
    p=>p.child.ends.rows[0].answer.value.fields.score.right.value=-1,
    p=>p.child.types.records[0].fields.reverse(),
    p=>p.child.common_events[1].extra=true
  ]) {
    const {pair}=independentCases()
    change(pair)
    await assert.rejects(loadNested(pair),TypeError)
  }
  for(const change of [
    p=>p.data[6].initial.expr.args[2].body.fields.attempt.value=1,
    p=>p.parties[0].counter='unknown[*].attempt',
    p=>p.request_limit.name='missing',
    p=>p.states[1].rows[0].cond.right.value=1,
    p=>p.states[2].rows[1].actions[0].target='answered',
    p=>p.states[3].rows[0].cond.left.right.args[0].name='answered'
  ]) {
    const {pair}=groupCases('batch')
    change(pair.parent)
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Typed results survive restart and match native answers, refusals and timeouts',{skip:!cli},async()=>{
  for(const name of ['Rating','Consent']) for(const changed of [false,true]) {
    const suite=resultCases(name,changed)
    const traces=await nestedTrace(suite,loadNested)
    assert.equal(traces.flat().length,29)
    const cases=checkNested(suite,traces)
    nativeNested(cli,suite,cases)
    const empty=cases[2]
    empty.steps.at(-1).expect.outcome='none'
    nativeNested(cli,suite,[empty],/outcome:/)
    const refusal=cases[3]
    refusal.steps[3].expect.outcome='refusal:Cancelled'
    nativeNested(cli,suite,[refusal],/outcome:/)
  }
})

test('Typed results reject mismatched expressions, foreign pending work and lost false or zero',async()=>{
  for(const name of ['Rating','Consent']) {
    const suite=resultCases(name,true)
    const f=await loadNested(suite.pair)
    const other=await loadNested(resultCases(name).pair)
    const m=f.create()
    const commands=suite.cases[2].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) m.step(step)
    const saved=m.checkpoint()
    assert.throws(()=>other.restore(saved),TypeError)
    const resumed=f.restore(JSON.parse(JSON.stringify(saved)))
    for(const step of commands.slice(3)) resumed.step(step)
    const end=resumed.checkpoint()
    assert.equal(end.view.parent.outcome,name==='Rating'?'answer:0':'answer:false')
    end.view.parent.outcome='none'
    assert.throws(()=>f.restore(end),TypeError)
    for(const change of [
      t=>t.ends.result=name==='Rating'?'bool':'int',
      t=>t.ends.result='str',
      t=>t.ends.rows[0].answer.value=name==='Rating'?{op:'lit',value:1}:{op:'lit',value:false},
      t=>t.ends.rows[1].answer.code.name='MissingCode',
      t=>t.ends.rows[1].answer.kind='answer',
      t=>t.ends.rows[1].when.value=false,
      t=>t.ends.rows[1].answer.text.name='reply',
      t=>{const x=t.ends.rows[0].answer.value
        if(name==='Rating') x.name='answer'
        else x.right.value=1}
    ]) {
      const bad=structuredClone(suite.pair)
      change(bad.parent)
      await assert.rejects(loadNested(bad),TypeError)
    }
  }
})

test('Child declarations drive native delivery, recovery and refusal across four result types',{skip:!cli},async()=>{
  for(const name of childNames) {
    const suite=childCases(name)
    const traces=await nestedTrace(suite,loadNested)
    assert.equal(traces.flat().length,34)
    const cases=checkNested(suite,traces)
    nativeNested(cli,suite,cases)
    cases[0].steps[1].expect.outcome='none'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
    cases.at(-1).steps[3].expect.outcome='none'
    nativeNested(cli,suite,[cases.at(-1)],/outcome:/)
  }
})

test('Child schemas reject drift in either machine, imports and field projections',async()=>{
  for(const change of [
    p=>p.parent.parties[0].result='CallOutput',
    p=>p.parent.parties[0].callee_types=[],
    p=>p.parent.types.records[0].fields.reverse(),
    p=>p.parent.data[5].type='?CallOutput',
    p=>p.parent.ends.rows[0].answer.value.name='detail',
    p=>p.parent.states[0].rows[0].actions[1].params[0].value.name='ready',
    p=>p.child.ends.rows[0].answer.value.type='Other',
    p=>delete p.child.ends.rows[0].answer.value.fields.ready,
    p=>p.child.ends.rows[0].answer.value.fields.extra={op:'lit',value:true},
    p=>p.child.ends.rows[0].answer.value.fields.ready.right.value=1,
    p=>p.child.types.records[0].fields[1].type='str',
    p=>p.child.types.records[0].fields[0].name='detail',
    p=>p.child.ends.result='bool'
  ]) {
    const {pair}=childCases('Permit')
    change(pair)
    await assert.rejects(loadNested(pair),TypeError)
  }
  for(const name of ['Release','Receipt','Quantity']) {
    const {pair}=childCases(name)
    pair.parent.parties[0].callee_types=['Finding']
    await assert.rejects(loadNested(pair),TypeError)
    delete pair.parent.parties[0].callee_types
    pair.child.ends.result=name==='Quantity'?'bool':'int'
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Invalid deliveries fail atomically and replay cannot transplant a queued child result',async()=>{
  const record=fields=>JSON.stringify({$record:'Finding',fields:{ready:false,points:0,detail:'hold',...fields}})
  const invalid={
    Permit:[record({ready:0}),record({points:-1}),record({detail:null}),record({extra:1}),
      record({ready:undefined}),record({}).replace('Finding','CallOutput'),'bad'],
    Release:['0','"false"','null','{}'],Quantity:['false','0.1','1.0000000000000001','9007199254740992','"0"'],Receipt:[false,0,null]
  }
  for(const name of childNames) {
    const suite=childCases(name)
    const f=await loadNested(suite.pair)
    const m=f.create()
    const [start,delivery]=suite.cases.at(-1).steps
    m.step(start)
    const before=m.checkpoint()
    for(const input of invalid[name]) {
      assert.throws(()=>m.step({...delivery,event:{...delivery.event,input}}),TypeError)
      assert.deepEqual(m.checkpoint(),before)
    }
    m.step(delivery)
    const saved=m.checkpoint()
    const other=await loadNested(childCases(name==='Permit'?'Release':'Permit').pair)
    assert.throws(()=>other.restore(saved),TypeError)
    saved.history[1].event.input=invalid[name][0]
    assert.throws(()=>f.restore(saved),TypeError)
  }
})

test('Reject rounded integers and duplicate decoded record keys atomically and on replay',async()=>{
  assert.deepEqual(await recordChecks(recordCases(),loadNested),{atomic:18,replay:18,valid:4})
})

test('Native malformed-event journal and valid record deliveries preserve numeric text',{skip:!cli},async()=>{
  for(const suite of recordCases()) {
    const valid=checkNested(suite,await nestedTrace(suite,loadNested))
    nativeNested(cli,suite,[...suite.malformed,...valid])
    const wrong=structuredClone(suite.malformed[0])
    wrong.steps[2].expect.outcome='answer:0'
    nativeNested(cli,suite,[wrong],/outcome:/)
  }
})

test('Typed groups preserve completion order and both queues across every restart',{skip:!cli},async()=>{
  for(const name of panelNames) {
    const suite=panelCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,35)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[1].steps[2].expect.queue.pop()
    nativeNested(cli,suite,[cases[1]],/queue:/)
    cases.at(-1).steps[3].expect.outcome='answer:[]'
    nativeNested(cli,suite,[cases.at(-1)],/outcome:/)
  }
})

test('Typed group imports, writes, response projections and list types must agree',async()=>{
  for(const name of panelNames) {
    for(const mutate of [
      t=>t.parties[0].result='unknown',
      t=>t.parties[0].callee_types=['Other'],
      t=>t.data[7].type='[]unknown',
      t=>t.states[2].rows[0].actions[1].target='absent',
      t=>t.states[2].rows[0].actions[1].value={op:'name',name:'other'},
      t=>t.states[2].rows[0].actions[0].params[1].value={op:'lit',value:'fake'},
      t=>t.ends.result=t.ends.result==='[]str'?'[]int':'[]str',
      t=>t.states[2].rows[1].actions[0].value={op:'name',name:'problem'}
    ]) {
      const {pair}=panelCases(name)
      mutate(pair.parent)
      await assert.rejects(loadNested(pair),TypeError)
    }
  }
  const legacy=groupCases('batch')
  legacy.pair.parent.states[2].rows[0].actions[0].value.extra=true
  await assert.rejects(loadNested(legacy.pair),TypeError)
  const {pair}=panelCases('Findings')
  pair.parent.states[2].rows[0].actions[1].value.name='detail'
  await assert.rejects(loadNested(pair),TypeError)
})

test('Group delivery and replay reject invalid inputs without dropping queued work',async()=>{
  for(const name of panelNames) {
    const suite=panelCases(name)
    const f=await loadNested(suite.pair)
    const m=f.create()
    const [start,delivery]=suite.cases.at(-1).steps
    m.step(start)
    const saved=m.checkpoint()
    const bad=structuredClone(delivery)
    bad.event.input={Weights:'1.0000000000000001',Minutes:0,Ballots:'0',
      Findings:delivery.event.input.replace('"points":0','"points":-1e-400')}[name]
    assert.throws(()=>m.step(bad),TypeError)
    assert.deepEqual(m.checkpoint(),saved)
    m.step(delivery)
    const queued=m.checkpoint()
    const other=await loadNested(panelCases(name==='Findings'?'Ballots':'Findings').pair)
    assert.throws(()=>other.restore(queued),TypeError)
    queued.history[1]=bad
    assert.throws(()=>f.restore(queued),TypeError)
    const resumed=f.restore(m.checkpoint())
    resumed.step(delivery)
    assert.equal(resumed.step({do:'pump'}).parent.data.votes.length,1)
  }
})

test('Composite result order, complete records, empty summaries and restart agree with CLI',{skip:!cli},async()=>{
  for(const name of compositeNames) {
    const suite=compositeCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,name==='Certificate'?22:27)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:[]'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
    cases.at(-1).steps[2].expect.queue=[]
    nativeNested(cli,suite,[cases.at(-1)],/queue:/)
  }
})

test('Composite constructors, member types and completion counters are checked at load',async()=>{
  for(const change of [
    p=>p.ends.result='Finding',
    p=>p.ends.rows[0].answer.value.type='Other',
    p=>p.ends.rows[0].answer.value.fields.received.args[0].name='unknown',
    p=>p.ends.rows[0].answer.value.fields.entries.name='absent',
    p=>delete p.ends.rows[0].answer.value.fields.failures,
    p=>p.ends.rows[0].answer.value.fields.extra={op:'lit',value:1},
    p=>p.types.records[1].fields[1].name='entries',
    p=>p.types.records[1].fields[0].type='[]str',
    p=>p.types.records[1].name='Finding',
    p=>p.states[4].reads.pop(),
    p=>p.states[2].rows[0].actions[1].value.name='party',
    p=>p.states[2].rows[0].actions[1].value={op:'field',name:'detail',of:{op:'name',name:'vote'}}
  ]) {
    const {pair}=compositeCases('Archive')
    change(pair.parent)
    await assert.rejects(loadNested(pair),TypeError)
  }
  for(const name of ['Certificate','Dossiers']) {
    const {pair}=compositeCases(name)
    pair.parent.ends.rows[0].answer.value={op:'name',name:'other'}
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Composite replay checks nested fields and isolates returned views',async()=>{
  for(const name of compositeNames) {
    const suite=compositeCases(name)
    const f=await loadNested(suite.pair)
    const m=f.create()
    const commands=suite.cases[0].steps.map(({expect,also,...command})=>command)
    for(const step of commands.slice(0,3)) m.step(step)
    const cp=m.checkpoint()
    const other=await loadNested(compositeCases(name==='Archive'?'Dossiers':'Archive').pair)
    assert.throws(()=>other.restore(cp),TypeError)
    const resumed=f.restore(JSON.parse(JSON.stringify(cp)))
    for(const step of commands.slice(3)) resumed.step(step)
    const saved=resumed.checkpoint()
    const data=saved.view.parent.data
    if(name==='Certificate') data.reply.$some.fields.points++
    else if(name==='Survey') data.votes.reverse()
    else data.votes[0].fields.points++
    assert.throws(()=>f.restore(saved),TypeError)
    assert.deepEqual(f.restore(resumed.checkpoint()).snapshot(),resumed.snapshot())
    const end=suite.cases[0].steps.find(s=>s.expect?.outcome)
    assert.equal(resumed.snapshot().parent.outcome,end.expect.outcome)
  }
})

test('Summary field names, types and actual reads agree with independent native layouts',{skip:!cli},async()=>{
  for(const name of schemaNames) {
    const suite=schemaCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,27)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('A well-typed change of count source changes the result and checkpoint identity',{skip:!cli},async()=>{
  const suite=compositeCases('Archive')
  const old=await loadNested(suite.pair)
  suite.pair.parent.ends.rows[0].answer.value.fields.received.args[0].name='absent'
  for(const s of suite.cases) for(const {expect} of s.steps) if(expect?.outcome) {
    const summary=JSON.parse(expect.outcome.slice('answer:'.length))
    summary.fields.received=summary.fields.failures.length
    expect.outcome='answer:'+JSON.stringify(summary)
  }
  const changed=await loadNested(suite.pair)
  const run=old.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Summary type checker refuses unknown names, invalid operators, overflow and false dependencies',async()=>{
  for(const mutate of [
    (f,t)=>t.states[4].reads.reverse(),
    (f,t)=>t.types.records[1].fields[1].type='bool',
    (f,t)=>t.types.records[1].fields[1].name='label',
    (f,t)=>t.types.records[1].extra=true,
    f=>delete f.counted,
    f=>f.other=f.counted,
    f=>f.declined.name='panel',
    f=>f.decisions.name='absent',
    f=>f.complete.right.value=false,
    f=>f.complete.left=f.decisions,
    f=>f.counted.op='unknown',
    f=>f.counted.right={op:'lit',value:Number.MAX_SAFE_INTEGER},
    f=>f.counted.left.args[0].name='missing',
    f=>f.counted.left.args[0]={op:'lit',value:'text'},
    f=>f.label.args.pop(),
    f=>f.label.args[1].args.push(f.complete),
    f=>f.label.args[1].args[0]=f.decisions,
    f=>f.label.args[1].fn='unknown',
    f=>f.label.args[0].extra=0
  ]) {
    const {pair}=schemaCases('Dashboard')
    mutate(pair.parent.ends.rows[0].answer.value.fields,pair.parent)
    await assert.rejects(loadNested(pair),TypeError)
  }
  for(const name of schemaNames) {
    const suite=schemaCases(name)
    const f=await loadNested(suite.pair)
    const m=f.create()
    for(const {expect,also,...command} of suite.cases[0].steps) m.step(command)
    const cp=m.checkpoint()
    cp.view.parent.outcome='answer:{}'
    assert.throws(()=>f.restore(cp),TypeError)
  }
})

test('Dashboard mismatch: CLI emits integer counted for bool and SDK refuses',{skip:!cli},async()=>{
  assert.deepEqual(await dashboardControl(cli,loadNested),{
    declared:'bool',nativeCount:3,sdkRefused:true,wrongRefused:true})
})

test('Ordering and boolean summary logic agree with native outcomes on both sides of ties',{skip:!cli},async()=>{
  for(const name of logicNames) {
    const suite=logicCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,58)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    const tie=cases[5]
    const end=tie.steps.at(-1).expect
    const answer=JSON.parse(end.outcome.slice('answer:'.length))
    const key=Object.keys(answer.fields)[0]
    answer.fields[key]=!answer.fields[key]
    end.outcome='answer:'+JSON.stringify(answer)
    nativeNested(cli,suite,[tie],/outcome:/)
  }
})

test('Summary logic validates unreachable operands, operator types and exact expression shapes',async()=>{
  for(const change of [
    f=>f.empty.operand={op:'lit',value:1},
    f=>f.empty.extra=true,
    f=>f.partial.right.right.value='0',
    f=>f.partial.left.op='unsupported',
    f=>f.sufficient.right.left={op:'lit',value:false},
    f=>f.sufficient.right.right={op:'name',name:'votes'},
    f=>f.sufficient.right={op:'lit',value:1},
    f=>f.sufficient={op:'or',left:{op:'lit',value:true},right:{op:'name',name:'missing'}},
    f=>f.partial={op:'and',left:{op:'lit',value:false},right:{op:'lit',value:0}},
    f=>f.sufficient={op:'>',left:{op:'lit',value:'a'},right:{op:'lit',value:'b'}}
  ]) {
    const {pair}=logicCases('Coverage')
    change(pair.parent.ends.rows[0].answer.value.fields)
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Signed summaries agree with native division, remainder and order after restart',{skip:!cli},async()=>{
  for(const name of arithmeticNames) {
    const suite=arithmeticCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,58)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    const wrong=cases[0]
    const end=wrong.steps.at(-1).expect
    const answer=JSON.parse(end.outcome.slice('answer:'.length))
    const key=Object.keys(answer.fields).find(k=>typeof answer.fields[k]==='number')
    answer.fields[key]++
    end.outcome='answer:'+JSON.stringify(answer)
    nativeNested(cli,suite,[wrong],/outcome:/)
  }
})

test('Arithmetic rejects potential zero, unsafe intermediates and type drift before dispatch',async()=>{
  assert.equal(await arithmeticRefusals(arithmeticInvalid(),loadNested),18)
})

test('Safe integer endpoints and negative remainders survive JSON recovery',async()=>{
  const suite=arithmeticCases('Allocation')
  const baseline=await loadNested(suite.pair)
  const original=baseline.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) original.step(command)
  const fields=suite.pair.parent.ends.rows[0].answer.value.fields
  fields.portion={op:'/',left:{op:'lit',value:Number.MIN_SAFE_INTEGER},right:{op:'lit',value:-1}}
  const altered=await loadNested(suite.pair)
  assert.throws(()=>altered.restore(original.checkpoint()),TypeError)
  const m=altered.create()
  for(const {expect,also,...command} of suite.cases[0].steps) m.step(command)
  const back=altered.restore(JSON.parse(JSON.stringify(m.checkpoint())))
  const {leftover,portion}=JSON.parse(back.snapshot().parent.outcome.slice('answer:'.length)).fields
  assert.equal(leftover,-2)
  assert.equal(portion,Number.MAX_SAFE_INTEGER)
})

test('Guarded division and lazy branches match CLI including empty panels and ties',{skip:!cli},async()=>{
  for(const name of conditionalNames) {
    const suite=conditionalCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,58)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    const empty=cases[1]
    empty.steps[0].expect.outcome='none'
    nativeNested(cli,suite,[empty],/outcome:/)
  }
})

test('Conditional facts are local to the branch and exact divisor',async()=>{
  assert.equal(await arithmeticRefusals(conditionalInvalid(),loadNested),16)
})

test('Negated and compound guards preserve results and separate checkpoints',{skip:!cli},async()=>{
  const suite=conditionalCases('Remainders')
  const prior=await loadNested(suite.pair)
  const run=prior.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const {unused,exact}=suite.pair.parent.ends.rows[0].answer.value.fields
  unused.cond={op:'not',operand:{op:'==',left:unused.cond.right,right:{op:'lit',value:0}}}
  exact.cond={op:'and',left:exact.cond,right:{op:'lit',value:true}}
  const next=await loadNested(suite.pair)
  assert.throws(()=>next.restore(run.checkpoint()),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Local bindings in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of blockNames) {
    const suite=blockCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,58)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Block references, guard scope, types and declared reads are checked',async()=>{
  assert.equal(await arithmeticRefusals(blockInvalid(),loadNested),16)
})

test('Local renaming preserves results but separates checkpoints',{skip:!cli},async()=>{
  const suite=blockCases('Ratio')
  const prior=await loadNested(suite.pair)
  const run=prior.create()
  for(const {expect,also,...command} of suite.cases[0].steps) run.step(command)
  assert.deepEqual(prior.restore(run.checkpoint()).snapshot(),run.snapshot())
  for(const name of ['n','size']) assert.equal(Object.hasOwn(run.snapshot().parent.data,name),false)
  const {percent}=suite.pair.parent.ends.rows[0].answer.value.fields
  percent.body.name='total'
  percent.body.body.cond.left.name='total'
  percent.body.body.else.right.name='total'
  const next=await loadNested(suite.pair)
  assert.throws(()=>next.restore(run.checkpoint()),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Integer extrema in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of boundNames) {
    const suite=boundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,58)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Extrema arity, operand safety and zero divisors are checked',async()=>{
  assert.equal(await arithmeticRefusals(boundInvalid(),loadNested),16)
})

test('Clamping before multiplication preserves the safe integer boundary across restart',async()=>{
  const suite=boundCases('Share')
  const {fields}=suite.pair.parent.ends.rows[0].answer.value
  fields.denominator={op:'*',left:{op:'lit',value:Number.MAX_SAFE_INTEGER},
    right:{op:'call',fn:'min',args:[fields.denominator,{op:'lit',value:1}]}}
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps) run.step(command)
  const back=factory.restore(JSON.parse(JSON.stringify(run.checkpoint())))
  assert.deepEqual(back.snapshot(),run.snapshot())
  const result=JSON.parse(back.snapshot().parent.outcome.slice('answer:'.length))
  assert.equal(result.fields.denominator,Number.MAX_SAFE_INTEGER)
})

test('Scalar list operations in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of listNames) {
    const suite=listCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Callback arity, scope, types and nested iteration are checked',async()=>{
  assert.equal(await arithmeticRefusals(listInvalid(),loadNested),16)
})

test('Mapping rejects list outputs, unsafe arithmetic and captured name shadowing',async()=>{
  for(const change of [
    fn=>fn.body={op:'name',name:'votes'},
    fn=>fn.body={op:'lit',value:false},
    fn=>fn.body={op:'/',left:{op:'lit',value:1},right:{op:'lit',value:0}},
    fn=>{fn.params=['weight'];fn.body={op:'lit',value:1}}
  ]) {
    const {pair}=listCases('Weighted')
    change(pair.parent.ends.rows[0].answer.value.fields.accepted.body.args[1])
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Ordered reductions in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of foldNames) {
    const suite=foldCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Fold scope, accumulator safety and cumulative overflow are checked',async()=>{
  assert.equal(await arithmeticRefusals(foldInvalid(),loadNested),16)
})

test('Boolean folds check both parameters even on empty input and isolate checkpoints',{skip:!cli},async()=>{
  const suite=foldCases('Switches')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const fields=suite.pair.parent.ends.rows[0].answer.value.fields
  const fn=fields.last.args[2]
  fn.body={op:'lit',value:1}
  await assert.rejects(loadNested(suite.pair),TypeError)
  fn.body={op:'name',name:'v'}
  fields.skipped={op:'name',name:'prior'}
  await assert.rejects(loadNested(suite.pair),TypeError)
  fields.skipped=foldCases('Switches').pair.parent.ends.rows[0].answer.value.fields.skipped
  const next=await loadNested(suite.pair)
  assert.throws(()=>next.restore(run.checkpoint()),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('First matches in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of searchNames) {
    const suite=searchCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Optional types, exact presence guards and lazy control flow are checked',async()=>{
  assert.equal(await arithmeticRefusals(searchInvalid(),loadNested),16)
})

test('Presence checks bind the exact predicate and isolate checkpoints',{skip:!cli},async()=>{
  const suite=searchCases('Earliest')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const fields=suite.pair.parent.ends.rows[0].answer.value.fields
  const branch=fields.choice.body
  branch.cond.args[0]=structuredClone(fields.choice.value)
  branch.then.args[0]=structuredClone(fields.choice.value)
  fields.choice=branch
  const next=await loadNested(suite.pair)
  assert.throws(()=>next.restore(run.checkpoint()),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
  branch.then.args[0].args[1].body.value=false
  await assert.rejects(loadNested(suite.pair),TypeError)
})

test('Optional scalar fields in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of optionalNames) {
    const suite=optionalCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Optional schema, literal shape and payload types are checked',async()=>{
  assert.equal(await arithmeticRefusals(optionalInvalid(),loadNested),16)
})

test('Replay refuses absent, unwrapped or double-wrapped falsy values',async()=>{
  const suite=optionalCases('Defaults')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[1].steps) run.step(command)
  const point=JSON.parse(JSON.stringify(run.checkpoint()))
  const result=JSON.parse(point.view.parent.outcome.slice('answer:'.length))
  assert.deepEqual(result.fields,{blank:{$some:''},disabled:{$some:false},missed:{$some:0},spare:null,total:0})
  for(const [key,value] of [['blank',null],['disabled',false],['missed',{$some:{$some:0}}],['spare',{$some:null}]]) {
    const bad=structuredClone(point)
    const changed=structuredClone(result)
    changed.fields[key]=value
    bad.view.parent.outcome='answer:'+JSON.stringify(changed)
    assert.throws(()=>factory.restore(bad),TypeError)
    assert.deepEqual(factory.restore(point).snapshot(),run.snapshot())
  }
})

test('List and item presence in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of presenceNames) {
    const suite=presenceCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('List position, item types and null boundaries are checked',async()=>{
  assert.equal(await arithmeticRefusals(presenceInvalid(),loadNested),16)
})

test('Replay distinguishes absent lists, empty lists and missing elements',async()=>{
  for(const [name,index,key,expected,badValues] of [
    ['Available',1,'votesCopy',{$some:[]},[null,[],[null]]],
    ['BlankLabels',1,'missing',null,[[],{$some:[]}]],
    ['Segments',0,'flags',[{$some:false},null],[[null,{$some:false}],[false,null],{$some:[false,null]}]]
  ]) {
    const suite=presenceCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    for(const {expect,also,...command} of suite.cases[index].steps) run.step(command)
    const point=JSON.parse(JSON.stringify(run.checkpoint()))
    const result=JSON.parse(point.view.parent.outcome.slice('answer:'.length))
    assert.deepEqual(result.fields[key],expected)
    for(const value of badValues) {
      const bad=structuredClone(point)
      result.fields[key]=value
      bad.view.parent.outcome='answer:'+JSON.stringify(result)
      assert.throws(()=>factory.restore(bad),TypeError)
      assert.deepEqual(factory.restore(point).snapshot(),run.snapshot())
    }
  }
})

test('Nested options in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of layerNames) {
    const suite=layerCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Optional constructor shape, depth and payload safety are checked',async()=>{
  assert.equal(await arithmeticRefusals(layerInvalid(),loadNested),16)
})

test('Typed writes complete missing tags and replay refuses changed depth',{skip:!cli},async()=>{
  for(const depth of [0,1,2]) {
    const suite=layerCases('Depth')
    const fields=suite.pair.parent.ends.rows[0].answer.value.fields
    let expr={op:'lit',value:0}
    for(let i=0;i<depth;i++) expr={op:'some',operand:expr}
    fields.zero=expr
    const cases=checkNested(suite,await nestedTrace(suite,loadNested))
    nativeNested(cli,suite,cases)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    for(const {expect,also,...command} of suite.cases[1].steps) run.step(command)
    for(const value of [null,{$some:null},{$some:0},{$some:{$some:{$some:0}}}]) {
      const bad=JSON.parse(JSON.stringify(run.checkpoint()))
      const output=JSON.parse(bad.view.parent.outcome.slice('answer:'.length))
      output.fields.zero=value
      bad.view.parent.outcome='answer:'+JSON.stringify(output)
      assert.throws(()=>factory.restore(bad),TypeError)
      assert.deepEqual(factory.restore(run.checkpoint()).snapshot(),run.snapshot())
    }
  }
})

test('Depth mismatch in mutated JSON: native preserves a third tag and SDK refuses',{skip:!cli},async()=>{
  const suite=layerCases('Depth')
  const fields=suite.pair.parent.ends.rows[0].answer.value.fields
  fields.zero={op:'some',operand:fields.zero}
  await assert.rejects(loadNested(suite.pair),TypeError)
  const empty=suite.cases[1]
  nativeNested(cli,suite,[empty],/outcome:/)
  const expect=empty.steps[0].expect
  const result=JSON.parse(expect.outcome.slice('answer:'.length))
  result.fields.zero={$some:result.fields.zero}
  expect.outcome='answer:'+JSON.stringify(result)
  nativeNested(cli,suite,[empty])
})

test('Coalescing defaults in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of coalesceNames) {
    const suite=coalesceCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Fallback types, operand safety and optional depth are checked',async()=>{
  assert.equal(await arithmeticRefusals(coalesceInvalid(),loadNested),16)
})

test('A changed fallback affects only missing results and separates checkpoints',{skip:!cli},async()=>{
  const suite=coalesceCases('DefaultVote')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  suite.pair.parent.ends.rows[0].answer.value.fields.first.right.value=false
  for(const scenario of suite.cases) {
    const {panel}=scenario.steps[0].event.input
    for(const step of scenario.steps) if(step.expect?.outcome) {
      const result=JSON.parse(step.expect.outcome.slice(7))
      if(result.fields.missed===panel.length) result.fields.first=false
      step.expect.outcome='answer:'+JSON.stringify(result)
    }
  }
  const next=await loadNested(suite.pair)
  assert.throws(()=>next.restore(run.checkpoint()),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Strict optional comparisons in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of equalityNames) {
    const suite=equalityCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Bare values, mixed depth, ordering and invalid presence proofs are checked',async()=>{
  assert.equal(await arithmeticRefusals(equalityInvalid(),loadNested),16)
})

test('Reversed absence comparison guards only the else branch and isolates replay',{skip:!cli},async()=>{
  const suite=equalityCases('NameTest')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const branch=suite.pair.parent.ends.rows[0].answer.value.fields.selected.body
  const {left,right}=branch.cond
  branch.cond={op:'==',left:right,right:left}
  const extract=branch.then
  branch.then=branch.else
  branch.else=extract
  const next=await loadNested(suite.pair)
  assert.throws(()=>next.restore(run.checkpoint()),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
  branch.then=extract
  await assert.rejects(loadNested(suite.pair),TypeError)
})

test('Ordered list comparisons in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of sequenceNames) {
    const suite=sequenceCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('List context, homogeneity and invalid comparison shapes are checked',async()=>{
  assert.equal(await arithmeticRefusals(sequenceInvalid(),loadNested),16)
})

test('Swapping literal order changes the outcome and invalidates earlier checkpoints',{skip:!cli},async()=>{
  const suite=sequenceCases('OrderCheck')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const fields=suite.pair.parent.ends.rows[0].answer.value.fields
  fields.backward.right.items.reverse()
  fields.forward.left.items.reverse()
  for(const scenario of suite.cases) {
    for(const step of scenario.steps) if(step.expect?.outcome) {
      const result=JSON.parse(step.expect.outcome.slice(7))
      const {forward,backward}=result.fields
      Object.assign(result.fields,{forward:backward,backward:forward})
      step.expect.outcome='answer:'+JSON.stringify(result)
    }
  }
  const next=await loadNested(suite.pair)
  assert.throws(()=>next.restore(run.checkpoint()),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Two-level scalar lists in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of rowNames) {
    const suite=rowCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,66)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Row depth, width-independent typing and malformed empty rows are checked',async()=>{
  assert.equal(await arithmeticRefusals(rowInvalid(),loadNested),16)
})

test('Replay refuses dropped, reordered and flattened rows, including empty rows',async()=>{
  const suite=rowCases('Ragged')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps) run.step(command)
  const point=JSON.parse(JSON.stringify(run.checkpoint()))
  const result=JSON.parse(point.view.parent.outcome.slice(7))
  const {cells}=result.fields
  assert.deepEqual(cells,[[2,1],[],[3]])
  for(const replacement of [cells.flat(),[cells[0],cells[2]],cells.slice().reverse(),[...cells,[]]]) {
    const bad=structuredClone(point)
    result.fields.cells=replacement
    bad.view.parent.outcome='answer:'+JSON.stringify(result)
    assert.throws(()=>factory.restore(bad),TypeError)
    assert.deepEqual(factory.restore(point).snapshot(),run.snapshot())
  }
})

test('Row callbacks in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of rowOpNames) {
    const suite=rowOpCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Row scope, third traversal, capture and callback return types are checked',async()=>{
  assert.equal(await arithmeticRefusals(rowOpInvalid(),loadNested),16)
})

test('Mapping within a row preserves element order and changes checkpoint identity',{skip:!cli},async()=>{
  const suite=rowOpCases('Pruned')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const inner=suite.pair.parent.ends.rows[0].answer.value.fields.rows.args[0].args[1].body
  inner.fn='map'
  inner.args[1].body={op:'not',operand:{op:'name',name:'v'}}
  const next=await loadNested(suite.pair)
  assert.throws(()=>next.restore(run.checkpoint()),TypeError)
  const scenario=suite.cases[0]
  for(const step of scenario.steps) if(step.expect?.outcome) {
    step.expect.outcome='answer:'+JSON.stringify({$record:'Clean',fields:{missed:1,rows:[[true,false],[true],[false,true]]}})
  }
  suite.cases=[scenario]
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('First matching rows in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of rowSearchNames) {
    const suite=rowSearchCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Optional row guards, fallback types and callback nesting are checked',async()=>{
  assert.equal(await arithmeticRefusals(rowSearchInvalid(),loadNested),16)
})

test('Replay distinguishes an empty first row from no result',async()=>{
  const suite=rowSearchCases('ChosenRow')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[1].steps) run.step(command)
  const point=JSON.parse(JSON.stringify(run.checkpoint()))
  const result=JSON.parse(point.view.parent.outcome.slice(7))
  assert.deepEqual(result.fields.first,{$some:[]})
  for(const first of [null,[],{$some:null},{$some:[false]}]){
    const bad=structuredClone(point)
    result.fields.first=first
    bad.view.parent.outcome='answer:'+JSON.stringify(result)
    assert.throws(()=>factory.restore(bad),TypeError)
  }
  assert.deepEqual(factory.restore(point).checkpoint(),run.checkpoint())
})

test('Row reductions in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of rowFoldNames) {
    const suite=rowFoldCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Row accumulator scope, types and bounds are checked',async()=>{
  assert.equal(await arithmeticRefusals(rowFoldInvalid(),loadNested),16)
})

test('Row literal bounds include the last prefix in both directions',async()=>{
  for(const [name,key,sign,count] of [['CellTotal','total',1,3],['DebitRows','balance',-1,2]]){
    const suite=rowFoldCases(name)
    const seed=suite.pair.parent.ends.rows[0].answer.value.fields[key].args[1]
    seed.value=sign*(Number.MAX_SAFE_INTEGER-count*0xffffffff)
    const factory=await loadNested(suite.pair)
    const point=factory.create().checkpoint()
    seed.value+=sign
    await assert.rejects(loadNested(suite.pair),TypeError)
    seed.value-=2*sign
    const changed=await loadNested(suite.pair)
    assert.throws(()=>changed.restore(point),TypeError)
    assert.deepEqual(factory.restore(point).checkpoint(),point)
  }
})

test('Optional row comparisons in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of rowCompareNames) {
    const suite=rowCompareCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Optional row tags, types and presence guards are checked',async()=>{
  assert.equal(await arithmeticRefusals(rowCompareInvalid(),loadNested),16)
})

test('Optional row order changes equality and checkpoint identity',{skip:!cli},async()=>{
  const suite=rowCompareCases('ExactRow')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  const scenario=suite.cases[0]
  for(const {expect,also,...command} of scenario.steps.slice(0,3)) run.step(command)
  const point=run.checkpoint()
  suite.pair.parent.ends.rows[0].answer.value.fields.equal.right.operand.items.reverse()
  const reversed=await loadNested(suite.pair)
  assert.throws(()=>reversed.restore(point),TypeError)
  for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    assert.equal(value.fields.equal,true)
    value.fields.equal=false
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  suite.cases=[scenario]
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Contextual empty lists in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of emptyListNames) {
    const suite=emptyListCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Empty list contexts and unselected branches are checked',async()=>{
  assert.equal(await arithmeticRefusals(emptyListInvalid(),loadNested),16)
})

test('Implicit empty list promotion matches CLI but changes checkpoint identity',{skip:!cli},async()=>{
  const suite=emptyListCases('EmptyOption')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const row=suite.pair.parent.ends.rows[0].answer.value.fields.row
  row.then=row.then.operand
  const promoted=await loadNested(suite.pair)
  assert.throws(()=>promoted.restore(run.checkpoint()),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Literal optional items in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of optionalItemNames) {
    const suite=optionalItemCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Optional item types, tag depths and unselected branches are checked',async()=>{
  assert.equal(await arithmeticRefusals(optionalItemInvalid(),loadNested),16)
})

test('Optional item promotion preserves two layers and rejects flattened checkpoints',{skip:!cli},async()=>{
  const suite=optionalItemCases('LayerSlots')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps) run.step(command)
  const point=JSON.parse(JSON.stringify(run.checkpoint()))
  const result=JSON.parse(point.view.parent.outcome.slice(7))
  assert.deepEqual(result.fields.layers.slice(0,3),[null,{$some:null},{$some:{$some:0}}])
  for(const [index,value] of [[0,{$some:null}],[1,null],[2,{$some:0}],[2,0]]){
    const bad=structuredClone(point)
    const changed=structuredClone(result)
    changed.fields.layers[index]=value
    bad.view.parent.outcome='answer:'+JSON.stringify(changed)
    assert.throws(()=>factory.restore(bad),TypeError)
  }
  assert.deepEqual(factory.restore(point).checkpoint(),run.checkpoint())
  const items=suite.pair.parent.ends.rows[0].answer.value.fields.layers.items
  items[3]=items[3].operand
  const promoted=await loadNested(suite.pair)
  assert.throws(()=>promoted.restore(point),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Optional item traversals in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of optionalOpNames) {
    const suite=optionalOpCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Optional callback sources, types and short circuit guards are checked',async()=>{
  assert.equal(await arithmeticRefusals(optionalOpInvalid(),loadNested),16)
})

test('Optional search distinguishes a matched absence from no match across replay',{skip:!cli},async()=>{
  const suite=optionalOpCases('FindGap')
  const factory=await loadNested(suite.pair)
  for(const [index,expected,replacement] of [[0,null,{$some:null}],[1,{$some:null},null]]){
    const run=factory.create()
    for(const {expect,also,...command} of suite.cases[index].steps) run.step(command)
    const point=JSON.parse(JSON.stringify(run.checkpoint()))
    const result=JSON.parse(point.view.parent.outcome.slice(7))
    assert.deepEqual(result.fields.gap,expected)
    assert.deepEqual(factory.restore(point).checkpoint(),run.checkpoint())
    result.fields.gap=replacement
    point.view.parent.outcome='answer:'+JSON.stringify(result)
    assert.throws(()=>factory.restore(point),TypeError)
  }
  suite.pair.parent.ends.rows[0].answer.value.fields.gap.args[1].body.op='!='
  suite.cases=suite.cases.slice(0,2)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    value.fields.gap={$some:{$some:false}}
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(factory.create().checkpoint()),TypeError)
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Optional reductions in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of optionalReduceNames) {
    const suite=optionalReduceCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Optional reduction guards, bounds and branch shapes are checked',async()=>{
  assert.equal(await arithmeticRefusals(optionalReduceInvalid(),loadNested),16)
})

test('Optional reductions reject nested then but preserve else-if chains',{skip:!cli},async()=>{
  const branch=emptyListCases('EmptyBranch')
  const names=branch.pair.parent.ends.rows[0].answer.value.fields.names
  names.then=structuredClone(names)
  await assert.rejects(loadNested(branch.pair),TypeError)
  nativeNested(cli,branch,[branch.cases[0]],/does not nest/)
  for(const side of ['then','else']){
    const suite=optionalReduceCases('VoteBalance')
    const factory=await loadNested(suite.pair)
    const delta=suite.pair.parent.ends.rows[0].answer.value.fields.balance.args[2].body.right
    delta.left[side]=structuredClone(delta.right)
    if(side==='then'){
      await assert.rejects(loadNested(suite.pair),TypeError)
      nativeNested(cli,suite,[suite.cases[0]],/does not nest/)
    } else {
      const changed=await loadNested(suite.pair)
      assert.throws(()=>changed.restore(factory.create().checkpoint()),TypeError)
      nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
    }
  }
})

test('Guarded layers in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of layerGuardNames) {
    const suite=layerGuardCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Independent presence proofs for optional layers are checked',async()=>{
  assert.equal(await arithmeticRefusals(layerGuardInvalid(),loadNested),16)
})

test('Layer search preserves zero and switches fallback only for missing matches',{skip:!cli},async()=>{
  const suite=layerGuardCases('ReadScore')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[1].steps) run.step(command)
  const point=JSON.parse(JSON.stringify(run.checkpoint()))
  const result=JSON.parse(point.view.parent.outcome.slice(7))
  assert.equal(result.fields.score,-1)
  result.fields.score=-2
  point.view.parent.outcome='answer:'+JSON.stringify(result)
  assert.throws(()=>factory.restore(point),TypeError)
  const score=suite.pair.parent.ends.rows[0].answer.value.fields.score
  score.value.args[1].body={op:'call',fn:'has',args:[{op:'name',name:'x'}]}
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  const scores=new Set()
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    scores.add(value.fields.score)
    if(value.fields.score===-1) value.fields.score=-2
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  assert.deepEqual(scores,new Set([-1,0,1]))
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Intermediate optional maps in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of optionalMapNames) {
    const suite=optionalMapCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Intermediate map types, scopes and guards are checked',async()=>{
  assert.equal(await arithmeticRefusals(optionalMapInvalid(),loadNested),16)
})

test('Intermediate map fallback changes only an absent head across replay',{skip:!cli},async()=>{
  const suite=optionalMapCases('MapHeads')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps) run.step(command)
  const point=JSON.parse(JSON.stringify(run.checkpoint()))
  const result=JSON.parse(point.view.parent.outcome.slice(7))
  assert.deepEqual(result.fields.heads,[false,false])
  result.fields.heads[0]=true
  point.view.parent.outcome='answer:'+JSON.stringify(result)
  assert.throws(()=>factory.restore(point),TypeError)
  suite.pair.parent.ends.rows[0].answer.value.fields.heads.args[1].body.right.value=false
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  suite.cases=suite.cases.slice(0,2)
  for(const step of suite.cases[1].steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    assert.deepEqual(value.fields.heads,[true,false])
    value.fields.heads[0]=false
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Optional list comparisons in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of optionalEqualityNames) {
    const suite=optionalEqualityCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Optional list comparison types and empty literals are checked',async()=>{
  assert.equal(await arithmeticRefusals(optionalEqualityInvalid(),loadNested),16)
})

test('Optional list comparison follows compiler AL-85 even when JSON executes',{skip:!cli},async()=>{
  const cwd=mkdtempSync(join(tmpdir(),'vacancy-'))
  try {
    const file='NameVacancy.alula.md'
    for(const f of ['libs','registry.md','journal.md']) cpSync(join('test/independent',f),join(cwd,f),{recursive:true})
    const source=readFileSync(join('test/independent',file),'utf8')
    writeFileSync(join(cwd,file),source.replace(/ == .*?, received:/,' == [], received:'))
    const bad=spawnSync(resolve(cli),['compile',file,'-o','bad.alula.json'],{cwd,encoding:'utf8',timeout:30000})
    assert.equal(bad.status,1,bad.stdout+bad.stderr)
    assert.match(bad.stdout+bad.stderr,/AL-85/)
    const suite=optionalEqualityCases('NameVacancy')
    const cases=checkNested(suite,await nestedTrace(suite,loadNested))
    suite.pair.parent.ends.rows[0].answer.value.fields.empty.right={op:'list',items:[]}
    await assert.rejects(loadNested(suite.pair),TypeError)
    nativeNested(cli,suite,cases)
  } finally {rmSync(cwd,{recursive:true,force:true})}
})

test('Optional list comparison rejects a checkpoint after reversing item order',{skip:!cli},async()=>{
  const suite=optionalEqualityCases('VoteOrder')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  const scenario=suite.cases[0]
  for(const {expect,also,...command} of scenario.steps) run.step(command)
  const point=JSON.parse(JSON.stringify(run.checkpoint()))
  const value=JSON.parse(point.view.parent.outcome.slice(7))
  assert.equal(value.fields.exact,true)
  value.fields.exact=false
  point.view.parent.outcome='answer:'+JSON.stringify(value)
  assert.throws(()=>factory.restore(point),TypeError)
  suite.pair.parent.ends.rows[0].answer.value.fields.exact.right.items.reverse()
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const step of scenario.steps) if(step.expect?.outcome) step.expect.outcome=point.view.parent.outcome
  suite.cases=[scenario]
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('List joins in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of listJoinNames) {
    const suite=listJoinCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('List join types, local doubling and callback growth are checked',async()=>{
  assert.equal(await arithmeticRefusals(listJoinInvalid(),loadNested),16)
})

test('List joins preserve source values and reject checkpoints after changing the suffix',{skip:!cli},async()=>{
  const suite=listJoinCases('JoinEmpty')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps) run.step(command)
  const point=JSON.parse(JSON.stringify(run.checkpoint()))
  const result=JSON.parse(point.view.parent.outcome.slice(7))
  assert.deepEqual(result.fields.saved,[false,true])
  result.fields.saved='false,true'
  point.view.parent.outcome='answer:'+JSON.stringify(result)
  assert.throws(()=>factory.restore(point),TypeError)
  suite.pair.parent.ends.rows[0].answer.value.fields.saved.right={op:'name',name:'votes'}
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    value.fields.saved=[...value.fields.saved,...value.fields.saved]
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Typed joins in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of typedJoinNames) {
    const suite=typedJoinCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Typed join element types, tag depth and empty operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(typedJoinInvalid(),loadNested),16)
})

test('Typed joins preserve boundaries and reject flattened snapshots with empty suffixes',{skip:!cli},async()=>{
  for(const [name,key] of [['JoinRows','rows'],['JoinSlots','slots']]){
    const suite=typedJoinCases(name)
    const factory=await loadNested(suite.pair)
    const run=factory.create()
    for(const {expect,also,...command} of suite.cases[0].steps) run.step(command)
    const point=JSON.parse(JSON.stringify(run.checkpoint()))
    const result=JSON.parse(point.view.parent.outcome.slice(7))
    const items=result.fields[key]
    result.fields[key]=key==='rows'?items.flat():items.map(x=>x.$some)
    point.view.parent.outcome='answer:'+JSON.stringify(result)
    assert.throws(()=>factory.restore(point),TypeError)
    suite.pair.parent.ends.rows[0].answer.value.fields[key].right={op:'list',items:[]}
    const changed=await loadNested(suite.pair)
    assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
    for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
      const value=JSON.parse(step.expect.outcome.slice(7))
      value.fields[key]=value.fields[key].slice(0,1)
      step.expect.outcome='answer:'+JSON.stringify(value)
    }
    nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
  }
})

test('Integer list folds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of intFoldNames) {
    const suite=intFoldCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Integer fold bounds, type changes and unsafe divisors are checked',async()=>{
  assert.equal(await arithmeticRefusals(intFoldInvalid(),loadNested),16)
})

test('Integer fold rejects unsafe prefixes even when the final sum cancels',async()=>{
  for(const sign of [1,-1]){
    const suite=intFoldCases('SumJoined')
    const fold=suite.pair.parent.ends.rows[0].answer.value.fields.total
    fold.args[0].right.items=[sign,-sign].map(value=>({op:'lit',value}))
    fold.args[1].value=sign*Number.MAX_SAFE_INTEGER
    // Empty votes leave only the two cancelling terms.
    await assert.rejects(loadNested(suite.pair),TypeError)
  }
  const suite=intFoldCases('SumCounts')
  const fold=suite.pair.parent.ends.rows[0].answer.value.fields.total
  fold.args[1].value=Number.MAX_SAFE_INTEGER-6*0xffffffff
  await loadNested(suite.pair)
  fold.args[0].args[0].items.push({op:'lit',value:1})
  await assert.rejects(loadNested(suite.pair),TypeError)
})

test('Integer fold changing addition to subtraction invalidates prior checkpoints',{skip:!cli},async()=>{
  const suite=intFoldCases('SumJoined')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  suite.pair.parent.ends.rows[0].answer.value.fields.total.args[2].body.op='-'
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    value.fields.total=-value.fields.total
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('List size bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of listBoundNames) {
    const suite=listBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('List size bounds for filters, branches and counts are checked',async()=>{
  assert.equal(await arithmeticRefusals(listBoundInvalid(),loadNested),16)
})

test('List size bounds allow the safe count product on both integer boundaries',async()=>{
  for(const sign of [-1,1]){
    const suite=listBoundCases('CountProduct')
    const product=suite.pair.parent.ends.rows[0].answer.value.fields.product
    product.right={op:'lit',value:sign*Math.floor(Number.MAX_SAFE_INTEGER/3)}
    await loadNested(suite.pair)
    product.right.value+=sign
    await assert.rejects(loadNested(suite.pair),TypeError)
  }
})

test('List size bounds change the divisor and invalidate the prior checkpoint',{skip:!cli},async()=>{
  const suite=listBoundCases('WidthRatio')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const suffix=suite.pair.parent.ends.rows[0].answer.value.fields.ratio.right.args[0].args[0].right
  suffix.items.push({op:'lit',value:true})
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    const next={60:30,30:20,20:15}[value.fields.ratio]
    assert.ok(next)
    value.fields.ratio=next
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Inner row bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of rowBoundNames) {
    const suite=rowBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Inner row bounds for filters, branches and counts are checked',async()=>{
  assert.equal(await arithmeticRefusals(rowBoundInvalid(),loadNested),16)
})

test('Inner row bounds change the divisor and invalidate the prior checkpoint',{skip:!cli},async()=>{
  const suite=rowBoundCases('RowRatios')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const suffix=suite.pair.parent.ends.rows[0].answer.value.fields.ratios.args[0].items[0].right
  suffix.items.push({op:'lit',value:true})
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    const next={60:30,30:20,20:15}[value.fields.ratios[0]]
    assert.ok(next)
    value.fields.ratios[0]=next
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Final fold bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of foldResultNames) {
    const suite=foldResultCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Final fold bounds for filters, branches and signed terms are checked',async()=>{
  assert.equal(await arithmeticRefusals(foldResultInvalid(),loadNested),16)
})

test('Final fold bounds change the divisor and invalidate the prior checkpoint',{skip:!cli},async()=>{
  const suite=foldResultCases('SumShare')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const terms=suite.pair.parent.ends.rows[0].answer.value.fields.share.right.args[0]
  terms.items[1].value=3
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    const next={20:15,15:12,12:10}[value.fields.share]
    assert.ok(next)
    value.fields.share=next
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Final fold bounds include both safe endpoints and reject the next unit',async()=>{
  for(const [name,sign] of [['SumShare',1],['DebitShare',-1]]){
    const suite=foldResultCases(name)
    const args=suite.pair.parent.ends.rows[0].answer.value.fields.share.right.args
    const term=args[0].items[0]
    term.left={op:'*',left:term.left,right:{op:'lit',value:0}}
    term.right.value=2
    args[0].items[1].value=2
    args[1].value=sign*(Number.MAX_SAFE_INTEGER-4)
    await loadNested(suite.pair)
    args[1].value+=sign
    await assert.rejects(loadNested(suite.pair),TypeError)
  }
})

test('Match bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of matchBoundNames) {
    const suite=matchBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Match bounds for fallbacks, guards and row elements are checked',async()=>{
  assert.equal(await arithmeticRefusals(matchBoundInvalid(),loadNested),16)
})

test('Match bounds change the divisor and invalidate the prior checkpoint',{skip:!cli},async()=>{
  const suite=matchBoundCases('FoundShare')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const terms=suite.pair.parent.ends.rows[0].answer.value.fields.share.right
  terms.right.value=6
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    const next={20:20,12:10}[value.fields.share]
    assert.ok(next)
    value.fields.share=next
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Match bounds allow the formerly conservative FirstCode increment and explicit optional divisors',{skip:!cli},async()=>{
  for(const name of ['FirstCode','FoundShare']){
    const suite=name==='FirstCode'?coalesceCases(name):matchBoundCases(name)
    const fields=suite.pair.parent.ends.rows[0].answer.value.fields
    const lit=value=>({op:'lit',value})
    if(name==='FirstCode') fields.code={op:'+',left:fields.code,right:lit(1)}
    else fields.share.right.left={op:'some',operand:{op:'+',left:lit(1),
      right:{op:'call',fn:'length',args:[{op:'name',name:'votes'}]}}}
    for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
      const value=JSON.parse(step.expect.outcome.slice(7))
      if(name==='FirstCode') value.fields.code++
      else value.fields.share=Math.trunc(60/(scenario.steps[0].event.input.panel.length-value.fields.missed+1))
      step.expect.outcome='answer:'+JSON.stringify(value)
    }
    nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
  }
})

test('Predicate bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of predicateBoundNames) {
    const suite=predicateBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Predicate bounds for disjunctions, unrelated expressions and inclusive zero are checked',async()=>{
  assert.equal(await arithmeticRefusals(predicateBoundInvalid(),loadNested),16)
})

test('Predicate bounds preserve safe filtered debits and nonempty row selection',{skip:!cli},async()=>{
  for(const kind of ['seed','term','row']){
    const suite=kind==='row'?matchBoundCases('SelectedRow'):intFoldCases('DebitVotes')
    const {balance,share}=suite.pair.parent.ends.rows[0].answer.value.fields
    const seed=Number.MAX_SAFE_INTEGER-2*0xffffffff+1
    if(kind==='row') share.value.args[0].items[0]={op:'name',name:'votes'}
    if(kind==='seed') balance.args[1].value=seed
    if(kind==='term') balance.args[0].args[0].args[1].body.else.value=-3000000
    for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
      const value=JSON.parse(step.expect.outcome.slice(7))
      if(kind==='seed') value.fields.balance=seed-(20-value.fields.balance)
      if(kind==='row') value.fields.share=value.fields.share===20?30:15
      step.expect.outcome='answer:'+JSON.stringify(value)
    }
    nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
  }
})

test('Predicate bounds bind checkpoints to the threshold and preserve fallback on misses',{skip:!cli},async()=>{
  const suite=predicateBoundCases('PositiveHit')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  suite.pair.parent.ends.rows[0].answer.value.fields.share.right.left.args[1].body.right.value=1
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    if(value.fields.share===60) value.fields.share=15
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Predicate bounds use both sides of a negated disjunction without widening the source',{skip:!cli},async()=>{
  const suite=predicateBoundCases('FilteredRatios')
  const map=suite.pair.parent.ends.rows[0].answer.value.fields.shares
  const filter=map.args[0].args[1]
  const compare=(op,value)=>({op,left:{op:'name',name:'n'},right:{op:'lit',value}})
  filter.body={op:'not',operand:{op:'or',left:compare('<=',0),right:compare('>',3)}}
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
  const scale=Math.floor(Number.MAX_SAFE_INTEGER/3)
  map.args[1].body={op:'*',left:{op:'name',name:'v'},right:{op:'lit',value:scale}}
  await loadNested(suite.pair)
  filter.body.operand.right.right.value=4
  await assert.rejects(loadNested(suite.pair),TypeError)
  filter.body=compare('>',Number.MAX_SAFE_INTEGER)
  await assert.rejects(loadNested(suite.pair),TypeError)
})

test('Truncate checks in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of truncNames) {
    const suite=truncCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Truncate checks with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(truncInvalid(),loadNested),16)
})

test('Product checks in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of productNames) {
    const suite=productCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Product checks with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(productInvalid(),loadNested),16)
})

test('Finite checks in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of finiteNames) {
    const suite=finiteCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Finite checks with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(finiteInvalid(),loadNested),16)
})

test('Domain checks in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of domainNames) {
    const suite=domainCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Domain checks with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(domainInvalid(),loadNested),16)
})

test('Discriminant checks in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of discNames) {
    const suite=discCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Discriminant checks with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(discInvalid(),loadNested),16)
})

test('Residue checks in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of residueNames) {
    const suite=residueCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Residue checks with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(residueInvalid(),loadNested),16)
})

test('Independent divisors in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of divisorNames) {
    const suite=divisorCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Independent divisors with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(divisorInvalid(),loadNested),16)
})

test('Integer roots in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of rootNames) {
    const suite=rootCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Integer roots with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(rootInvalid(),loadNested),16)
})

test('Dependent products in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of dependentNames) {
    const suite=dependentCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Dependent products with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(dependentInvalid(),loadNested),16)
})

test('Quadratic bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of quadNames) {
    const suite=quadCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Quadratic bounds with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(quadInvalid(),loadNested),16)
})

test('Linear bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of linearNames) {
    const suite=linearCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Linear bounds with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(linearInvalid(),loadNested),16)
})

test('Affine bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of affineNames) {
    const suite=affineCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Affine bounds with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(affineInvalid(),loadNested),16)
})

test('Offset bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of offsetNames) {
    const suite=offsetCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Offset bounds with invalid operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(offsetInvalid(),loadNested),16)
})

test('Repeated operands in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of repeatedNames) {
    const suite=repeatedCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Repeated operands with different right operands are checked',async()=>{
  assert.equal(await arithmeticRefusals(repeatedInvalid(),loadNested),16)
})

test('Gap bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of gapBoundNames) {
    const suite=gapBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Gap bounds for shifted roots and overflow are checked',async()=>{
  assert.equal(await arithmeticRefusals(gapBoundInvalid(),loadNested),16)
})

test('Signed bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of signedBoundNames) {
    const suite=signedBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Signed bounds for disjunctions, unrelated expressions and inclusive zero are checked',async()=>{
  assert.equal(await arithmeticRefusals(signedBoundInvalid(),loadNested),16)
})

test('Signed bounds keep fallback values independent across restart',{skip:!cli},async()=>{
  // Former refusal: either sign is safe when both branches exclude zero.
  const split=conditionalCases("Remainders")
  const fields=split.pair.parent.ends.rows[0].answer.value.fields
  const lit=value=>({op:"lit",value})
  const cond={op:"!=",left:fields.unused.cond.right,right:lit(0)}
  fields.unused={op:"/",left:lit(8),right:{op:"if",cond,then:lit(-1),else:lit(1)}}
  for(const scenario of split.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const result=JSON.parse(step.expect.outcome.slice(7))
    result.fields.unused=result.fields.unused===-1?8:-8
    step.expect.outcome="answer:"+JSON.stringify(result)
  }
  nativeNested(cli,split,checkNested(split,await nestedTrace(split,loadNested)))

  const suite=signedBoundCases('SignedHit')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const condition=suite.pair.parent.ends.rows[0].answer.value.fields.share.right
  condition.right.value=-4
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    if(value.fields.share===-20) value.fields.share=-15
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Choice bounds in group results match CLI across restarts',{skip:!cli},async()=>{
  for(const name of choiceBoundNames) {
    const suite=choiceBoundCases(name)
    const runs=await nestedTrace(suite,loadNested)
    assert.equal(runs.flat().length,63)
    const cases=checkNested(suite,runs)
    nativeNested(cli,suite,cases)
    cases[0].steps.at(-1).expect.outcome='answer:{}'
    nativeNested(cli,suite,[cases[0]],/outcome:/)
  }
})

test('Choice bounds for disjunctions, unrelated expressions and inclusive zero are checked',async()=>{
  assert.equal(await arithmeticRefusals(choiceBoundInvalid(),loadNested),16)
})

test('Choice bounds keep sibling thresholds independent across restart',{skip:!cli},async()=>{
  const suite=choiceBoundCases('ChoiceHit')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const condition=suite.pair.parent.ends.rows[0].answer.value.fields.share.right.left.args[1].body
  condition.right.left.value=3
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    if(value.fields.share===30) value.fields.share=15
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Choice bounds include both extrema regardless of branch order',async()=>{
  for(const reversed of [true,false]){
    const suite=choiceBoundCases('ChoiceFilter')
    const map=suite.pair.parent.ends.rows[0].answer.value.fields.shares
    const choice=map.args[0].args[1].body
    if(reversed) [choice.left,choice.right]=[choice.right,choice.left]
    const scale={op:'lit',value:Math.floor(Number.MAX_SAFE_INTEGER/3)}
    map.args[1].body={op:'*',left:{op:'name',name:'v'},right:scale}
    await loadNested(suite.pair)
    scale.value++
    await assert.rejects(loadNested(suite.pair),TypeError)
  }
})

test('Choice bounds intersect impossible alternatives and never infer a nonempty filter',async()=>{
  const suite=choiceBoundCases('ChoiceHit')
  const choice=suite.pair.parent.ends.rows[0].answer.value.fields.share.right.left.args[1].body
  choice.left.right.value=-1
  await loadNested(suite.pair)
  choice.right.left.value=Number.MAX_SAFE_INTEGER
  await assert.rejects(loadNested(suite.pair),TypeError)
  const rows=choiceBoundCases('ChoiceHit')
  const share=rows.pair.parent.ends.rows[0].answer.value.fields.share
  const filter=share.right.left
  filter.fn='filter'
  const length={op:'call',fn:'length',args:[filter]}
  share.right={op:'+',left:length,right:{op:'lit',value:1}}
  await loadNested(rows.pair)
  share.right=length
  await assert.rejects(loadNested(rows.pair),TypeError)
})

test('Signed bounds cover both inner division endpoints and the larger remainder magnitude',async()=>{
  for(const [name,cap] of [['SignedMap',61],['SignedRem',6]]){
    const {pair}=signedBoundCases(name)
    if(name==='SignedRem'){
      const filter=pair.parent.ends.rows[0].answer.value.fields.shares.args[0].args[1]
      filter.body={op:'and',left:filter.body,right:{op:'<=',left:{op:'name',name:'n'},right:{op:'lit',value:2}}}
    }
    const lambda=pair.parent.ends.rows[0].answer.value.fields.shares.args[1]
    const scale={op:'lit',value:Math.floor(Number.MAX_SAFE_INTEGER/cap)}
    lambda.body={op:'*',left:lambda.body,right:scale}
    await loadNested(pair)
    scale.value++
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Signed bounds discard nonzero facts after arithmetic that can introduce zero',async()=>{
  for(const op of ['-','%','/']){
    const {pair}=signedBoundCases('SignedMap')
    const division=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
    division.right={op,left:division.right,right:{op:'lit',value:3}}
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Gap bounds preserve translated fallback identity across restart',{skip:!cli},async()=>{
  const suite=gapBoundCases('GapHit')
  const factory=await loadNested(suite.pair)
  const run=factory.create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  suite.pair.parent.ends.rows[0].answer.value.fields.share.right.left.right.value=6
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    if(value.fields.share===23) value.fields.share=17
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Gap bounds widen without losing either sign or an actual zero',async()=>{
  const {pair}=gapBoundCases('GapMap')
  const map=pair.parent.ends.rows[0].answer.value.fields.shares
  const source=map.args[0]
  source.args[0].items=Array.from({length:10},(_,i)=>({op:'lit',value:i*4-19}))
  source.args[1].body={op:'lit',value:true}
  map.args[1].body.right.left.value=0
  // Keep the declared votes dependency and introduce a possible zero.
  const length={op:'call',fn:'length',args:[{op:'name',name:'votes'}]}
  source.args[0].items.push({op:'+',left:length,right:{op:'lit',value:25}})
  await loadNested(pair)
  for(const value of [0,1,-1]){
    map.args[1].body.right.left.value=value
    if(!value) source.args[0].items.push({op:'lit',value:0})
    await assert.rejects(loadNested(pair),TypeError)
    if(!value) source.args[0].items.pop()
  }
})

test('Gap bounds refuse every reachable translated root in either predicate order',async()=>{
  const {pair}=gapBoundCases('GapProduct')
  const map=pair.parent.ends.rows[0].answer.value.fields.shares
  const both=map.args[0].args[1].body.right
  for(let i=0;i<2;i++){
    for(let root=0;root<=4;root++){
      map.args[1].body.right.left.right.value=root
      if(root===1||root===3) await loadNested(pair)
      else await assert.rejects(loadNested(pair),TypeError)
    }
    ;[both.left,both.right]=[both.right,both.left]
  }
})

test('Repeated operands still require a nonzero divisor and a safe intermediate',async()=>{
  for(const name of ['SameUnit','SameResidue']){
    const {pair}=repeatedCases(name)
    const filter=pair.parent.ends.rows[0].answer.value.fields.shares.args[0].args[1]
    filter.body=filter.body.left
    await assert.rejects(loadNested(pair),TypeError)
  }
  for(const name of repeatedNames){
    const {pair}=repeatedCases(name)
    const divisor=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    const expr=name==='SameUnit'?divisor:divisor.left
    const bad={op:'+',left:{op:'lit',value:Number.MAX_SAFE_INTEGER},right:{op:'lit',value:1}}
    expr.left=bad
    expr.right=structuredClone(bad)
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Repeated operands bound squares at zero and both safe integer limits',async()=>{
  const {pair}=repeatedCases('SameSquare')
  const map=pair.parent.ends.rows[0].answer.value.fields.shares
  const square=map.args[1].body.right.left
  map.args[1].body.right=square
  await assert.rejects(loadNested(pair),TypeError)
  map.args[1].body=square
  const source=map.args[0]
  source.args[1].body={op:'lit',value:true}
  const length=source.args[0].items[1].left
  source.args[0].items[1]={op:'%',left:length,right:{op:'lit',value:3}}
  for(const sign of [-1,1]){
    const end=source.args[0].items[0]
    end.value=sign*94906265
    await loadNested(pair)
    end.value+=sign
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Repeated operands bind saved queues to the original numerator',{skip:!cli},async()=>{
  const suite=repeatedCases('SameUnit')
  const run=(await loadNested(suite.pair)).create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  suite.pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.left.value=79
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    value.fields.shares.fill(79)
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Offset bounds distinguish independent bases and signs',async()=>{
  const {pair}=offsetCases('ShiftDelta')
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  d.right.right={op:'call',fn:'length',args:[{op:'name',name:'votes'}]}
  await assert.rejects(loadNested(pair),TypeError)
  d.right.right={op:'name',name:'v'}
  d.right.op='-'
  await assert.rejects(loadNested(pair),TypeError)
})

test('Offset bounds compare equal shifts only after checking both intermediates',async()=>{
  for(const op of ['/','%','*']){
    const {pair}=offsetCases('ShiftDelta')
    const map=pair.parent.ends.rows[0].answer.value.fields.shares
    const d=map.args[1].body.right
    d.op=op
    d.right.left.value=3
    if(op!=='/') map.args[1].body.right={op:'+',left:d,right:{op:'lit',value:1}}
    await loadNested(pair)
    d.left.right.value=d.right.left.value=1
    if(op==='*') await loadNested(pair)
    else await assert.rejects(loadNested(pair),TypeError)
    d.left.right.value=d.right.left.value=Number.MAX_SAFE_INTEGER
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Offset bounds keep a changed shift separate across restart',{skip:!cli},async()=>{
  const suite=offsetCases('ShiftChain')
  const run=(await loadNested(suite.pair)).create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  suite.pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right.left.right.value=5
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    value.fields.shares.fill(-14)
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Affine bounds keep zero factors distinct from opposite nonzero coefficients',async()=>{
  const {pair}=affineCases('ScaleDelta')
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  d.left.left.value=0
  d.right.right.value=0
  await assert.rejects(loadNested(pair),TypeError)
  d.left.left.value=2
  d.right.right.value=-2
  d.op='+'
  await loadNested(pair)
  d.right.right.value=-3
  await assert.rejects(loadNested(pair),TypeError)
})

test('Affine bounds require the same base and safe products before cancellation',async()=>{
  const {pair}=affineCases('ScaleDelta')
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  d.right.left={op:'call',fn:'length',args:[{op:'name',name:'votes'}]}
  await assert.rejects(loadNested(pair),TypeError)
  d.right.left={op:'name',name:'v'}
  const limit=Math.floor(Number.MAX_SAFE_INTEGER/5)
  d.left.left.value=d.right.right.value=limit
  await loadNested(pair)
  d.left.left.value=d.right.right.value=limit+1
  await assert.rejects(loadNested(pair),TypeError)
  // Large symbolic factors over a proven zero remain safe at runtime.
  const ref={op:'name',name:'v'}
  let zero={op:'-',left:ref,right:structuredClone(ref)}
  for(let i=0;i<8;i++) zero={op:'*',left:zero,right:{op:'lit',value:Number.MAX_SAFE_INTEGER}}
  d.left={op:'+',left:zero,right:{op:'lit',value:1}}
  d.right=structuredClone(zero)
  await loadNested(pair)
  d.left.right.value=0
  await assert.rejects(loadNested(pair),TypeError)
})

test('Affine bounds separate changed factors across restart',{skip:!cli},async()=>{
  const suite=affineCases('ScaleDelta')
  const run=(await loadNested(suite.pair)).create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const d=suite.pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  d.left.left.value=d.right.right.value=3
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    value.fields.shares.fill(24)
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Linear bounds retain unmatched terms, signs and product factors',async()=>{
  for(const name of linearNames){
    const {pair}=linearCases(name)
    const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    if(name==='LinearOrder') d.right.op='-'
    if(name==='LinearExpand') d.right.left.left.value=3
    if(name==='LinearSigns') d.right.op='+'
    if(name==='LinearProduct') d.right.right={op:'lit',value:1}
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Linear bounds verify nonzero before cancelling equal sums in division and remainder',async()=>{
  for(const op of ['/','%']){
    const {pair}=linearCases('LinearOrder')
    const map=pair.parent.ends.rows[0].answer.value.fields.shares.args[1]
    const d=map.body.right
    d.op=op
    d.right={op:'+',left:d.right,right:{op:'lit',value:2}}
    if(op==='%') map.body.right={op:'+',left:d,right:{op:'lit',value:1}}
    await assert.rejects(loadNested(pair),TypeError)
    d.left.right.value=d.right.right.value=5
    await loadNested(pair)
  }
})

test('Linear bounds discard partial cancellation when the proof budget runs out',async()=>{
  const {pair}=linearCases('LinearOrder')
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  for(let i=0;i<32;i++) d.right={op:'+',left:d.right,right:{op:'lit',value:0}}
  await assert.rejects(loadNested(pair),TypeError)
  d.right.right.value=2
  await assert.rejects(loadNested(pair),TypeError)
})

test('Linear bounds bind changed coefficients and offsets to the checkpoint',{skip:!cli},async()=>{
  const suite=linearCases('LinearExpand')
  const run=(await loadNested(suite.pair)).create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const d=suite.pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  d.left.left.left.value=d.right.left.left.value=d.right.right.right.value=3
  d.left.right.value=6
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    value.fields.shares.fill(-12)
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Quadratic bounds reject lost cross terms and changed signs',async()=>{
  const {pair}=quadCases('QuadSquare')
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  const cross=d.right.left.right
  cross.left.left.value=0
  await assert.rejects(loadNested(pair),TypeError)
  cross.left.left.value=2
  d.left.left.left.op='-'
  await assert.rejects(loadNested(pair),TypeError)
})

test('Quadratic bounds discard incomplete products at the pair budget',async()=>{
  const {pair}=quadCases('QuadDiff')
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  const variable=()=>({op:'name',name:'v'})
  const sum=n=>Array.from({length:n},variable).reduce((left,right)=>({op:'+',left,right}))
  // 6 × 10 products on the left and four on the right, then one extra.
  const times=(left,right)=>({op:'*',left,right})
  const lit=value=>({op:'lit',value})
  d.left.left=times(sum(6),sum(10))
  d.right=times(times(lit(3),lit(4)),times(lit(5),times(variable(),variable())))
  await loadNested(pair)
  d.right.left=times(lit(1),d.right.left)
  await assert.rejects(loadNested(pair),TypeError)
})

test('Quadratic bounds keep changed constants separate after restart',{skip:!cli},async()=>{
  const suite=quadCases('QuadMixed')
  const run=(await loadNested(suite.pair)).create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const d=suite.pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  d.left.right.value=-6
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    value.fields.shares.fill(-12)
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Dependent products separate consecutive square limits over every integer from -4 to 4',async()=>{
  for(const a of [94906265n,94906266n]){
    const {pair}=dependentCases('PairDelta')
    const product=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
    product.left.right.value=product.right.right.value=Number(a)
    for(let v=-4n;v<=4n;v++){
      const exact=(v+a)*(v-a)
      assert.equal(exact>=BigInt(Number.MIN_SAFE_INTEGER),a===94906265n)
    }
    for(let order=0;order<2;order++){
      if(a===94906265n) await loadNested(pair)
      else await assert.rejects(loadNested(pair),TypeError)
      ;[product.left,product.right]=[product.right,product.left]
    }
  }
})

test('Dependent products match exhaustive extrema for signed slopes and interior vertices',async()=>{
  const {pair}=dependentCases('PairDelta')
  const map=pair.parent.ends.rows[0].answer.value.fields.shares.args[1]
  const lit=value=>({op:'lit',value})
  const factor=(scale,offset)=>({op:'+',left:{op:'*',left:lit(scale),right:{op:'name',name:'v'}},right:lit(offset)})
  for(const m of [-3,-1,1,2]) for(const n of [-2,1,3]) for(const b of [-5,0,4]){
    const product={op:'*',left:factor(m,b),right:factor(n,-2)}
    const values=Array.from({length:9},(_,i)=>(m*(i-4)+b)*(n*(i-4)-2))
    for(const sign of [-1,1]){
      const extreme=sign===1?Math.max(...values):Math.min(...values)
      if(sign*extreme<=0) continue
      const shift=lit(sign*Number.MAX_SAFE_INTEGER-extreme)
      map.body={op:'+',left:product,right:shift}
      await loadNested(pair)
      shift.value+=sign
      await assert.rejects(loadNested(pair),TypeError)
    }
  }
})

test('Dependent products separate a changed safe factor across restart',{skip:!cli},async()=>{
  const suite=dependentCases('PairSkew')
  const run=(await loadNested(suite.pair)).create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const product=suite.pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
  product.left.right.value=product.right.left.right.value=94906266
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome){
    const value=JSON.parse(step.expect.outcome.slice(7))
    value.fields.shares=value.fields.shares.map(x=>Number(BigInt(x)-2n*94906265n))
    step.expect.outcome='answer:'+JSON.stringify(value)
  }
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Dependent products keep the excluded vertex and unrelated bases separate',async()=>{
  const {pair}=dependentCases('PairDelta')
  const map=pair.parent.ends.rows[0].answer.value.fields.shares
  const filter=map.args[0].args[1]
  const lit=value=>({op:'lit',value})
  const product=map.args[1].body
  product.left.right.value=product.right.right.value=2
  // (v+2)(v-2)+4 is zero only at the excluded vertex.
  map.args[1].body={op:'/',left:lit(1),right:{op:'+',left:product,right:lit(4)}}
  await assert.rejects(loadNested(pair),TypeError)
  filter.body={op:'and',left:filter.body,right:{op:'!=',left:{op:'name',name:'n'},right:lit(0)}}
  await loadNested(pair)
  product.right.left={op:'call',fn:'length',args:[{op:'name',name:'votes'}]}
  await assert.rejects(loadNested(pair),TypeError)
})

test('Integer roots include both endpoints and respect filtered gaps',async()=>{
  for(const root of [-5,-4,0,4,5]){
    const {pair}=rootCases('RootRatio')
    const map=pair.parent.ends.rows[0].answer.value.fields.shares
    map.args[1].body.right.right.value=-2*root
    if(Math.abs(root)<=4) await assert.rejects(loadNested(pair),TypeError)
    else await loadNested(pair)
    const filter=map.args[0].args[1]
    filter.body={op:'and',left:filter.body,right:{op:'!=',left:{op:'name',name:'n'},right:{op:'lit',value:root}}}
    await loadNested(pair)
  }
})

test('Integer roots bound truncated quotients against exhaustive signed inputs',async()=>{
  const {pair}=rootCases('RootRatio')
  const map=pair.parent.ends.rows[0].answer.value.fields.shares.args[1]
  const lit=value=>({op:'lit',value})
  const factor=(scale,offset)=>({op:'+',left:{op:'*',left:lit(scale),right:{op:'name',name:'v'}},right:lit(offset)})
  for(const m of [-5,-1,1,4]) for(const n of [-3,-2,2,3]) for(const b of [-5,-1,1,5]){
    const ratio={op:'/',left:factor(m,7),right:factor(n,b)}
    const values=Array.from({length:9},(_,i)=>Number(BigInt(m*(i-4)+7)/BigInt(n*(i-4)+b)))
    for(const sign of [-1,1]){
      const extreme=sign===1?Math.max(...values):Math.min(...values)
      if(sign*extreme<=0) continue
      const shift=lit(sign*Number.MAX_SAFE_INTEGER-extreme)
      map.body={op:'+',left:ratio,right:shift}
      await loadNested(pair)
      shift.value+=sign
      await assert.rejects(loadNested(pair),TypeError)
    }
  }
})

test('Integer roots reject zero introduced by truncation with either numerator base',async()=>{
  const {pair}=rootCases('RootRatio')
  const map=pair.parent.ends.rows[0].answer.value.fields.shares.args[1]
  const ratio=map.body
  map.body={op:'/',left:{op:'lit',value:5},right:ratio}
  await loadNested(pair)
  ratio.left.right.value=5
  await assert.rejects(loadNested(pair),TypeError)
  ratio.left.right.value=17
  ratio.left.left={op:'call',fn:'length',args:[{op:'name',name:'votes'}]}
  await loadNested(pair)
  ratio.left.right.value=5
  await assert.rejects(loadNested(pair),TypeError)
})

test('Integer roots bind a changed pole to a different checkpoint',{skip:!cli},async()=>{
  const suite=rootCases('RootRatio')
  const run=(await loadNested(suite.pair)).create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const ratio=suite.pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
  ratio.right.right.value=3
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  suite.cases=rootCases('RootRatio',3n).cases
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Independent divisors match signed integer roots and quotient extrema',async()=>{
  const {pair}=divisorCases('DivFixed')
  const map=pair.parent.ends.rows[0].answer.value.fields.shares.args[1]
  const lit=value=>({op:'lit',value})
  for(const scale of [-5,-3,-2,2,3,5]) for(const offset of [-7,-2,-1,0,1,2,7]){
    const divisor={op:'+',left:{op:'*',left:lit(scale),right:{op:'name',name:'v'}},right:lit(offset)}
    const values=Array.from({length:9},(_,i)=>BigInt(scale*(i-4)+offset))
    for(const op of ['/','%']){
      map.body={op,left:lit(-73),right:divisor}
      if(values.includes(0n)) await assert.rejects(loadNested(pair),TypeError)
      else await loadNested(pair)
    }
    if(values.includes(0n)) continue
    const quotients=values.map(d=>Number(-73n/d))
    for(const sign of [-1,1]){
      const extreme=sign===1?Math.max(...quotients):Math.min(...quotients)
      const shift=lit(sign*Number.MAX_SAFE_INTEGER-extreme)
      map.body={op:'+',left:{op:'/',left:lit(-73),right:divisor},right:shift}
      await loadNested(pair)
      shift.value+=sign
      await assert.rejects(loadNested(pair),TypeError)
    }
  }
})

test('Independent divisors preserve self-division, remainder and overflow checks',async()=>{
  for(const op of ['/','%']){
    const {pair}=divisorCases('DivFixed')
    const body=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
    body.op=op
    body.left=structuredClone(body.right)
    await loadNested(pair)
    body.left.right.value=body.right.right.value=0
    await assert.rejects(loadNested(pair),TypeError)
    body.left.right.value=body.right.right.value=1
    body.right.left.left.value=Number.MAX_SAFE_INTEGER
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Independent divisors restore RootRatio with a constant numerator against CLI',{skip:!cli},async()=>{
  const suite=rootCases('RootRatio')
  const run=(await loadNested(suite.pair)).create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const ratio=suite.pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
  ratio.left={op:'lit',value:17}
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  for(const offset of [1,3]){
    ratio.right.right.value=offset
    suite.cases=divisorCases('DivFixed',BigInt(offset)).cases.map(scenario=>({...scenario,machine:'RootRatio'}))
    for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome)
      step.expect.outcome=step.expect.outcome.replace('FixedDivisor','RatioRoots')
    nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
  }
})

test('Independent divisors reject a zero outer divisor from quotient or remainder',async()=>{
  for(const name of ['DivFixed','DivRemainder']){
    const {pair}=divisorCases(name)
    const map=pair.parent.ends.rows[0].answer.value.fields.shares.args[1]
    map.body.left.value=5
    map.body={op:'/',left:{op:'lit',value:1},right:map.body}
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Residue checks keep independent values distinct and reject actual integer roots',async()=>{
  const {pair}=residueCases('ModSquare')
  const body=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
  for(const op of ['/','%']) for(let offset=0;offset<=16;offset++){
    body.op=op
    body.right.right.value=offset
    const root=Array.from({length:9},(_,i)=>i-4).some(v=>v*v===offset)
    if(root) await assert.rejects(loadNested(pair),TypeError)
    else await loadNested(pair)
  }
  // 21 passes every residue check but is not a square. 25 has a reachable root.
  body.right.right.value=21
  const shifted={op:'+',left:{op:'name',name:'v'},right:{op:'lit',value:1}}
  const original=body.right.left
  body.right.left={op:'*',left:shifted,right:structuredClone(shifted)}
  await loadNested(pair)
  body.right.right.value=25
  await assert.rejects(loadNested(pair),TypeError)
  body.right.left=original
  body.right.right.value=2
  body.right.left.right={op:'call',fn:'length',args:[{op:'name',name:'votes'}]}
  await assert.rejects(loadNested(pair),TypeError)
})

test('Residue checks retain intermediate safety and opaque integer division',async()=>{
  const {pair}=residueCases('ModSquare')
  const body=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
  const square=body.right.left
  const lit=value=>({op:'lit',value})
  body.right.left={op:'*',left:lit(Number.MAX_SAFE_INTEGER),right:square}
  await assert.rejects(loadNested(pair),TypeError)
  for(const op of ['/','%']){
    body.right.left={op,left:square,right:lit(op==='/'?2:7)}
    await assert.rejects(loadNested(pair),TypeError)
  }
})

test('Residue checks stop at the analysis budget without dropping terms',async()=>{
  const {pair}=residueCases('ModSquare')
  const body=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
  for(let i=0;i<13;i++) body.right={op:'+',left:body.right,right:{op:'lit',value:0}}
  await loadNested(pair)
  body.right={op:'+',left:body.right,right:{op:'lit',value:0}}
  await assert.rejects(loadNested(pair),TypeError)
  body.right.right.value=2
  await assert.rejects(loadNested(pair),TypeError)
})

test('Residue checks separate changed square offsets after restart',{skip:!cli},async()=>{
  const suite=residueCases('ModSquare')
  const run=(await loadNested(suite.pair)).create()
  for(const {expect,also,...command} of suite.cases[0].steps.slice(0,3)) run.step(command)
  const divisor=suite.pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  divisor.right.value=3
  const changed=await loadNested(suite.pair)
  assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
  suite.cases=residueCases('ModSquare',3n).cases
  nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
})

test('Discriminant checks replay all eight RootRatio variants and separate saved queues',{skip:!cli},async()=>{
  const body=pair=>pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
  const baseline=rootCases('RootRatio')
  const run=(await loadNested(baseline.pair)).create()
  for(const {expect,also,...command} of baseline.cases[0].steps.slice(0,3)) run.step(command)
  for(const [i,name] of discNames.entries()) for(const op of ['/','%']){
    const suite=rootCases('RootRatio')
    const variant=discCases(name,i%2?-1:1,i>=2,op)
    body(suite.pair).right=body(variant.pair).right
    body(suite.pair).op=op
    suite.cases=variant.cases.map(s=>({...s,machine:'RootRatio'}))
    for(const scenario of suite.cases) for(const step of scenario.steps) if(step.expect?.outcome)
      step.expect.outcome=step.expect.outcome.replace(name.slice(4)+'Disc','RatioRoots')
    const changed=await loadNested(suite.pair)
    assert.throws(()=>changed.restore(run.checkpoint()),TypeError)
    nativeNested(cli,suite,checkNested(suite,await nestedTrace(suite,loadNested)))
  }
})

test('Discriminant checks preserve either integral root and repeated roots beyond floating point precision',async()=>{
  const {pair}=discCases('DiscPlus')
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  const factor=d.left.right.left.left,linear=d.left.right.right,constant=d.right
  for(const a of [-3,-2,1,2]) for(const b of [-1000000000001,-3,0,3,1000000000001]){
    factor.value=a
    linear.value=b
    for(const v of [-4,-1,0,1,4]){
      constant.value=v*(a*v+b)
      await assert.rejects(loadNested(pair),TypeError)
    }
  }
  factor.value=1
  linear.value=1000000000001
  constant.value=420
  await loadNested(pair)
})

test('Discriminant checks refuse unsafe intermediates and never merge distinct variables',async()=>{
  const {pair}=discCases('DiscPlus')
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  d.left.right.left.left.value=Number.MAX_SAFE_INTEGER
  await assert.rejects(loadNested(pair),TypeError)
  d.left.right.left.left.value=2
  d.left.left={op:'call',fn:'length',args:[{op:'name',name:'votes'}]}
  await assert.rejects(loadNested(pair),TypeError)
})

test('Discriminant checks distinguish fractional roots from a single reachable root',async()=>{
  const {pair}=discCases('DiscPlus')
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  // The repeated root of (2v-1)^2 is fractional, that of (v-1)^2 is integral.
  d.left.right.left.left.value=4
  d.left.right.right.value=-4
  d.right.value=-1
  await loadNested(pair)
  d.left.right.left.left.value=1
  d.left.right.right.value=-2
  await assert.rejects(loadNested(pair),TypeError)
  // (2v-1)(3v-1) has only fractional roots.
  d.left.right.left.left.value=6
  d.left.right.right.value=-5
  d.right.value=-1
  await loadNested(pair)
  // (2v-1)(3v-3) vanishes at 1.
  d.left.right.right.value=-9
  d.right.value=-3
  await assert.rejects(loadNested(pair),TypeError)
})

for(const [i,name] of domainNames.entries()) test('Domain integral root grid '+name,async()=>{
  const {pair}=domainCases(name)
  const body=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
  const d=body.right
  const product=i>=2?d.right:d.left
  const constant=i>=2?d.left:d.right
  const allowed=[-4,-3,-2,-1,0,1,2,3,4].filter(v=>i<2||v!==(i%2?-1:1))
  // Check either order, repeated roots, endpoints, excluded inputs and
  // both signs against direct enumeration of all allowed integers.
  for(const a of [-1,1]) for(const r of [-6,-4,-1,0,1,4,5]) for(const s of [-5,-4,-1,1,4,6]){
    product.right.left.left.value=a
    product.right.right.value=(product.right.op==='-'?a:-a)*(r+s)
    constant.value=-a*r*s
    const hits=allowed.some(v=>a*(v-r)*(v-s)===0)
    if(hits) await assert.rejects(loadNested(pair),TypeError)
    else await loadNested(pair)
  }
})

for(const [i,name] of finiteNames.entries()) test('Finite divisor grid '+name,async()=>{
  const {pair}=finiteCases(name)
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  const literal=i>=2?d.left:d.right
  const possible=new Set()
  for(let v=-4;v<=4;v++) for(let r=0;r<(i>=2?3:1);r++)
    possible.add(v**[3,4,2,3][i]+r)
  for(let n=-30;n<=30;n++){
    literal.value=n
    if(possible.has(n)) await assert.rejects(loadNested(pair),TypeError)
    else await loadNested(pair)
  }
})

test('Finite enumeration caps the whole Cartesian product at 256',async()=>{
  for(const name of ['FinitePlus','FiniteReverse']){
    const {pair}=finiteCases(name)
    const [filter,fn]=pair.parent.ends.rows[0].answer.value.fields.shares.args
    const predicate=filter.args[1].body
    if(name==='FiniteReverse'){
      predicate.left.right.value=-8
      predicate.right.right.value=7
      filter.args[0].items.unshift(...[-8,-7,-6,-5].map(value=>({op:'lit',value})))
      fn.body.right.right.right.right.value=16
      fn.body.right.left.value=51
    } else predicate.right.right.value=251
    await loadNested(pair)
    predicate.right.right.value++
    await assert.rejects(loadNested(pair),TypeError)
  }
})

for(const [i,name] of productNames.entries()) test('Product divisor grid '+name,async()=>{
  const {pair}=productCases(name)
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  const literal=i>=2?d.left:d.right
  const possible=new Set()
  for(let v=-4;v<=4;v++) for(let a=0;a<3;a++) for(let b=0;b<2;b++)
    possible.add(v**[2,3,4,2][i]+a+b+(i>=2?v%2:0))
  for(let n=-30;n<=30;n++){
    literal.value=n
    if(possible.has(n)) await assert.rejects(loadNested(pair),TypeError)
    else await loadNested(pair)
  }
})

test('Product residue proof handles four inputs beyond the enumeration budget and refuses a reachable even target',async()=>{
  const {pair}=productCases('ProductReverse')
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  d.right.right.right.value=1000
  d.right={op:'*',left:{op:'lit',value:2},right:d.right}
  d.left.value=15
  await loadNested(pair)
  d.left.value=16
  await assert.rejects(loadNested(pair),TypeError)
})

for(const [i,name] of truncNames.entries()) test('Truncate signed target grid '+name,async()=>{
  const {pair}=truncCases(name)
  const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
  const literal=i>=2?d.left:d.right
  const input=(i>=2?d.right:d.left).right
  for(const divisor of [-5,-3,-2,-1,1,2,3,5]){
    input.right.value=divisor
    const possible=new Set()
    for(let v=-4;v<=4;v++){
      const term=i%2?Math.trunc(v/divisor):v%divisor
      possible.add(i===1?v+term:v-term)
    }
    for(let n=-8;n<=8;n++){
      literal.value=n
      if(possible.has(n)) await assert.rejects(loadNested(pair),TypeError)
      else await loadNested(pair)
    }
  }
  input.right.value=0
  await assert.rejects(loadNested(pair),TypeError)
})
