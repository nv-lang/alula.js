import {loadLocal} from 'alula/local'
import assert from 'node:assert/strict'
import {loadOperation} from 'alula/operation'
import {mkdirSync,readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const here=fileURLToPath(new URL('.',import.meta.url))
const cli=process.env.ALULA_CLI_038
assert.ok(cli,'Set ALULA_CLI_038')
const native=(...args)=>execFileSync(cli,args,{encoding:'utf8'}).trim()
assert.equal(native('version'),'alula 0.38.0 (Алула 0.38)')
const temp=mkdtempSync(join(tmpdir(),'goal-'))
try {
  const suite=join(temp,'suite')
  mkdirSync(suite)
  const children=new Map()
  function compile(name) {
    const file=join(suite,name+'.alula.json')
    native('compile',join(here,name+'.alula.md'),'-o',file)
    const bytes=readFileSync(file)
    assert.deepEqual(bytes,readFileSync(join(here,name+'.alula.json')))
    return JSON.parse(bytes)
  }
  for(const name of ['canon-audit','planning','development','verification','acceptance','release','improvement']) {
    const child=compile(name)
    children.set(child.machine,loadOperation(child))
  }
  const main=compile('alula-js-goal')
  assert.deepEqual(main.parties.filter(p=>p.kind==='machine').map(p=>p.nested),[...children.keys()])
  assert.throws(()=>loadLocal(main),TypeError)
  const tree=join(temp,'previous.alula.json')
  native('compile',join(here,'legacy/revision-1.md'),'-o',tree)
  assert.deepEqual(readFileSync(tree),readFileSync(join(here,'legacy/revision-1.json')))
  const factory=loadLocal(JSON.parse(readFileSync(tree)))
  const files=[]
  function save(machine,name,steps) {
    const file=join(suite,'case-'+files.length+'.alula.test.json')
    writeFileSync(file,JSON.stringify({kind:'test',machine,name,start_at:1000,steps}))
    files.push(file)
  }
  function child(machine,input,expected) {
    const event={kind:'start',input}
    const expect={state:expected,outcome:'answer:'+expected,journal:[]}
    const actual=children.get(machine).create({startAt:1000}).feed(event)
    for(const key of Object.keys(expect)) assert.deepEqual(actual[key],expect[key],machine)
    save(machine,machine+' '+expected,[{do:'feed',event,expect}])
  }
  const refusals=new Map([
    ['CallCanonAudit',['canonaudit','Audit']],['CallPlan',['planning','Audit']],
    ['CallDevelopment',['development','Implement']],['CallVerification',['verification','Verify']],
    ['CallAcceptance',['acceptance','IndependentReview']],['CallRelease',['release','Merge']],
    ['CallImprovement',['improvement','Cleanup']]
  ])
  function refuseOnce(steps,state) {
    if(!refusals.has(state)) return
    const [party,retry]=refusals.get(state)
    const expect={state:retry,outcome:'none',open:[]}
    save(main.machine,'failure of '+party,[...steps,
      {do:'feed',event:{kind:'failure',request:party+'-1',code:'NoResult'},expect},
      {do:'pump',expect:{...expect,queue:[]}},
      {do:'restart',expect}])
    refusals.delete(state)
  }
  function nested(name,sequence) {
    const steps=[{do:'feed',event:{kind:'start'},expect:{state:'Audit',outcome:'none'}}]
    let state='Audit'
    for(const [signal,input,target,result] of sequence) {
      const event={kind:'signal',name:signal,...(input?{input}:{})}
      const next={plan:'CallCanonAudit',build:'CallDevelopment',checks:'CallVerification',
        review:'CallAcceptance',merged:'CallRelease',closed:'CallImprovement'}[signal]
      const outcome=result?'answer:'+JSON.stringify({$variant:'Result',name:result}):'none'
      const expect={state:target,outcome,open:[]}
      if((state==='Merge' && signal==='closed') || signal==='rollback') {
        steps.push({do:'feed',event,expect})
      } else {
        steps.push({do:'feed',event,expect:{state:next,outcome:'none'}})
        refuseOnce(steps,next)
        steps.push({do:'restart',expect:{state:next,outcome:'none'}})
        if(signal==='plan' && input.pin && input.scope) {
          steps.push({do:'pump',expect:{state:'CallPlan',outcome:'none'}})
          refuseOnce(steps,'CallPlan')
          steps.push({do:'restart',expect:{state:'CallPlan',outcome:'none'}})
        }
        steps.push({do:'pump',expect})
      }
      // Restart may redeliver the answer. Drain it and check the same outcome.
      steps.push({do:'pump',expect:{...expect,queue:[]}})
      if(!result) steps.push({do:'restart',expect})
      state=target
    }
    save('AlulaJsGoal',name,steps)
  }
  const sha='3767d308e25c5d5511ca029f868907bec557f3d5'
  const plan={pin:'0261e48beb5b87afe04dc3f2f96348b4c718c6bc',scope:'Calc + Router',baseline:'c4f0f101e2304619a9bb35d90797996fb539b5c2'}
  const build={sha,reviewed:true}
  const tests={sha,native:true,package_ok:true,browsers:true,ui:true,mutations:true,recovery:true,performance:true,report:'release.json'}
  const review={sha,approved:true,full_canon:false,benchmark:false}
  const merged={sha,clean:true}
  let count=0
  function scenario(name,sequence) {
    nested(name,sequence)
    let run=factory.create()
    const steps=[{do:'feed',event:{kind:'start'},expect:{state:'Audit',outcome:'none'}}]
    for(const [signal,input,state,result] of sequence) {
      const event={kind:'signal',name:signal,...(input?{input}:{})}
      const answer=result?{$variant:'Result',name:result}:null
      const expect={state,outcome:answer?'answer:'+JSON.stringify(answer):'none'}
      const snapshot=run.transition(signal,input).snapshot
      assert.equal(snapshot.state,state,name)
      assert.deepEqual(snapshot.answer,answer,name)
      steps.push({do:'feed',event,expect})
      if(!answer) {
        run=factory.resume(JSON.parse(JSON.stringify(run.checkpoint())))
        assert.deepEqual(run.snapshot(),snapshot)
        steps.push({do:'restart',expect})
      }
    }
    const file=join(temp,'case.alula.test.json')
    writeFileSync(file,JSON.stringify({kind:'test',machine:'AlulaJsGoal',name,start_at:1000,steps}))
    assert.equal(native('run',tree,file),'ok')
    count++
  }
  const prep=[['plan',plan,'Implement'],['build',build,'Verify']]
  const checked=[...prep,['checks',tests,'IndependentReview']]
  for(const full_canon of [false,true]) for(const benchmark of [false,true]) {
    const done=full_canon && benchmark
    scenario('coverage '+full_canon+' '+benchmark,[...checked,
      ['review',{...review,full_canon,benchmark},'Merge'],['merged',merged,'Cleanup'],
      ['closed',undefined,done?'Done':'Continue',done?'GoalReached':'NextBatch']])
  }
  for(const key of Object.keys(tests).filter(k=>k!=='sha')) {
    scenario('failed '+key,[...prep,['checks',{...tests,[key]:key==='report'?'':false},'Implement']])
  }
  scenario('reject stale evidence and premature cleanup',[
    ['plan',{...plan,pin:''},'Audit'],prep[0],['build',{...build,reviewed:false},'Implement'],
    ['build',{...build,sha:plan.baseline},'Implement'],prep[1],
    ['checks',{...tests,sha:'old'},'Verify'],checked[2],
    ['review',{...review,sha:'old'},'IndependentReview'],
    ['review',{...review,approved:false,full_canon:true,benchmark:true},'Implement'],
    prep[1],checked[2],['review',review,'Merge'],['closed',undefined,'Merge'],
    ['merged',{...merged,clean:false},'Merge'],['merged',{...merged,sha:'old'},'Merge'],
    ['merged',merged,'Cleanup'],['closed',undefined,'Continue','NextBatch']])
  assert.equal(count,13)
  nested('confirmed rollback invalidates acceptance',[...checked,['review',review,'Merge'],
    ['rollback',{restored:'other',clean:true},'Merge'],
    ['rollback',{restored:plan.baseline,clean:false},'Merge'],
    ['rollback',{restored:plan.baseline,clean:true},'Implement'],prep[1]])
  nested('incomplete plan',[['plan',{...plan,baseline:''},'Audit']])
  assert.equal(refusals.size,0)
  const grouped=files.length
  assert.equal(grouped,22)
  const base=plan.baseline
  child('CanonAudit',{canon:plan.pin,gap:plan.scope},'Ready')
  child('CanonAudit',{canon:plan.pin,gap:''},'Retry')
  child('Planning',{base,gap:plan.scope},'Ready')
  child('Planning',{base:'',gap:plan.scope},'Retry')
  child('Development',{base,candidate:sha,reviewed:true},'Ready')
  child('Development',{base,candidate:base,reviewed:true},'Retry')
  const {sha:reported,report:evidence,...flags}=tests
  const verification={candidate:sha,reported,evidence,...flags}
  child('Verification',verification,'Ready')
  for(const key of Object.keys(flags)) child('Verification',{...verification,[key]:false},'Retry')
  child('Verification',{...verification,reported:'other'},'Stale')
  const acceptance={candidate:sha,reported,evidence,approved:true}
  child('Acceptance',acceptance,'Ready')
  child('Acceptance',{...acceptance,approved:false},'Retry')
  child('Acceptance',{...acceptance,reported:'other'},'Stale')
  child('Release',{candidate:sha,reported,clean:true},'Ready')
  child('Release',{candidate:sha,reported,clean:false},'Retry')
  for(const full_canon of [true,false]) for(const benchmark of [true,false])
    child('Improvement',{full_canon,benchmark},full_canon&&benchmark?'Reached':'More')
  const lines=native('test',suite,'-v').split(/\r?\n/)
  assert.equal(lines.pop(),files.length+' of '+files.length+' tests passed')
  assert.deepEqual(lines.sort(),files.map(file=>'ok '+file).sort())
  console.log({legacyBoth:count,nestedNative:grouped,childrenBoth:files.length-grouped})
} finally {rmSync(temp,{recursive:true,force:true})}
