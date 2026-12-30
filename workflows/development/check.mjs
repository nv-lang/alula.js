import {loadLocal} from 'alula/local'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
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
  const tree=join(temp,'alula-js-goal.alula.json')
  native('compile',join(here,'alula-js-goal.alula.md'),'-o',tree)
  assert.deepEqual(readFileSync(tree),readFileSync(join(here,'alula-js-goal.alula.json')))
  const factory=loadLocal(JSON.parse(readFileSync(tree)))
  const sha='3767d308e25c5d5511ca029f868907bec557f3d5'
  const plan={pin:'0261e48beb5b87afe04dc3f2f96348b4c718c6bc',scope:'Calc + Router',baseline:'c4f0f101e2304619a9bb35d90797996fb539b5c2'}
  const build={sha,reviewed:true}
  const tests={sha,native:true,package_ok:true,browsers:true,ui:true,mutations:true,recovery:true,performance:true,report:'release.json'}
  const review={sha,approved:true,full_canon:false,benchmark:false}
  const merged={sha,clean:true}
  let count=0
  function scenario(name,sequence) {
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
  console.log(count+' scenarios passed in Alula 0.38 and Alula.js')
} finally {rmSync(temp,{recursive:true,force:true})}
