import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../test/nested/',import.meta.url))
export function nestedCases(changed=false,dir=root,extra=true) {
  const read=f=>JSON.parse(readFileSync(join(dir,f)))
  const pair={parent:read('caller.alula.json'),child:read('callee.alula.json')}
  const cases=readdirSync(join(dir,'tests')).filter(f=>f.startsWith('nested-call-')).sort().map(f=>read('tests/'+f))
  if(changed) {
    pair.parent.states[0].inputs[1].value.value=9
    pair.parent.parties[0].profile.value='deep'
    pair.child.params[0].default.value=80
    pair.child.ends.rows[0].answer.value.fields.score={op:'lit',value:42}
    pair.parent.ends.rows[1].answer.code.name='ModelRefused'
    for(const s of cases) for(const step of s.steps) {
      delete step.expect
      delete step.also
    }
    const ok=cases.find(s=>s.name.startsWith('a call: the nested machine is started'))
    ok.steps[0].also={'callee-1':{data:{count:9,profile:'deep'}}}
    ok.steps[1].expect={outcome:'answer:{"$record":"CallOutput","fields":{"answer":"hi","score":42}}'}
    ok.steps[2].expect={journal:[{code:'child_answered',params:{answer:'hi',score:'42'}}]}
  }
  if(extra) for(const offset of [-1,0,1]) {
    const due=offset>=0
    cases.push({kind:'test',machine:'caller',name:'deadline '+offset,start_at:1000,steps:[
      {do:'feed',event:{kind:'start',request:'root-5',input:{task:'probe'}}},
      {do:'advance',on:'callee-1',ms:(changed?80:5000)+offset},
      {do:'pump',on:'callee-1',expect:{outcome:due?'refusal:Timeout':'none'}},
      {do:'pump',expect:{outcome:due?(changed?'refusal:ModelRefused':'refusal:NoResult'):'none'}}
    ]})
  }
  return {pair,cases}
}

// Serialized for browser execution. Recover the entire pair after every operation.
export async function nestedTrace({pair,cases},loader) {
  const f=await (loader??(await import('alula/nested')).loadNested)(pair)
  return cases.map(s=>{
    const run=f.create({startAt:s.start_at,...(s.params?{params:s.params}:{})})
    let resumed=f.restore(run.checkpoint())
    return s.steps.map(({expect,also,...command})=>{
      const view=run.step(command)
      resumed.step(command)
      resumed=f.restore(JSON.parse(JSON.stringify(resumed.checkpoint())))
      return [view,resumed.snapshot()]
    })
  })
}
export function checkNested(suite,traces) {
  const scenarios=structuredClone(suite.cases)
  scenarios.forEach((s,i)=>s.steps.forEach((step,j)=>{
    const [view,recovered]=traces[i][j]
    assert.deepEqual(recovered,view,s.name+' restored '+j)
    const target=step.on??'parent'
    for(const [name,expected] of Object.entries({[target]:step.expect,...step.also}))
      for(const [key,value] of Object.entries(expected??{})) {
        const actual=view[name][key]
        if(key==='data') for(const [k,v] of Object.entries(value)) assert.deepEqual(actual[k],v,s.name+' '+k)
        else assert.deepEqual(actual,value,s.name+' '+key)
      }
    step.expect=view[target]
    step.also=Object.fromEntries(Object.entries(view).filter(([k])=>k!==target))
    if(!Object.keys(step.also).length) delete step.also
  }))
  return scenarios
}

import {copyFileSync,cpSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
export function nativeNested(cli,suite,scenarios,wrong) {
  const dir=mkdtempSync(join(tmpdir(),'nested-'))
  try {
    for(const f of ['journal.md','registry.md']) copyFileSync(join(root,f),join(dir,f))
    for(const tree of Object.values(suite.pair)) writeFileSync(join(dir,tree.machine+'.alula.json'),JSON.stringify(tree))
    scenarios.forEach((s,i)=>writeFileSync(join(dir,i+'.alula.test.json'),JSON.stringify(s)))
    const result=spawnSync(cli,['test',dir,'-v'],{encoding:'utf8',timeout:30000})
    const output=result.stdout+result.stderr
    assert.equal(result.status,wrong?1:0,output)
    if(wrong) assert.match(output,wrong)
    else assert.equal(result.stdout.trim().split('\n').at(-1),scenarios.length+' of '+scenarios.length+' tests passed')
  } finally {rmSync(dir,{recursive:true,force:true})}
}

export function groupCases(name,changed=false,dir=root,extra=true) {
  const read=f=>JSON.parse(readFileSync(join(dir,f)))
  const pair={parent:read(name+'.alula.json'),child:read('callee.alula.json')}
  const fan=name==='fan',prefix=fan?'nested-set-':'batch-'
  const cases=readdirSync(join(dir,'tests')).filter(f=>f.startsWith(prefix)).sort().map(f=>read('tests/'+f))
  if(changed) {
    const p=pair.parent
    p.parties[0].profile.left.value='review:'
    p.states.find(s=>s.set).inputs[1].value.value=7
    pair.child.params[0].default.value=120
    if(fan) p.params[0].default.value=3
    else p.constants[0].value.value=3
    for(const s of cases) for(const step of s.steps) {
      delete step.expect
      delete step.also
    }
  }
  if(extra) {
    const start={kind:'start',request:'root-1',input:{[fan?'order':'names']:['a','b','c']}}
    const answer=member=>({do:'feed',on:member+'-1',event:{kind:'answer',request:'agent-1',input:member}})
    const restart=()=>({do:'restart'})
    const pump=()=>({do:'pump'})
    const ids=changed?['a-1','b-1','c-1']:['a-1','b-1']
    const sends=ids.map(id=>'send '+id)
    const inputs={data:{count:changed?7:1,profile:(changed?'review:':fan?'lens:':'job:')+'a'}}
    const history=(label,steps)=>cases.push({kind:'test',name:name+' '+label,machine:pair.parent.machine,start_at:1000,steps})
    history('mixed queues',[
      {do:'accept',event:start,expect:{queue:sends}},restart(),
      {do:'dispatch',also:{'a-1':inputs}},{do:'restart',on:'b-1'},answer('b'),
      {do:'restart',expect:{queue:[...sends,'in answer']}},
      {...pump(),expect:{queue:['in answer'],data:{answered:['b']}},also:{'a-1':{sent:['agent-1']}}},
      pump(),answer('a'),answer('c'),{...pump(),expect:{outcome:fan?'answer:["b","a","c"]':'answer:3'}},
      restart(),pump()
    ])
    history('child deadline',[
      {do:'feed',event:start},{do:'advance',on:'b-1',ms:changed?120:5000},
      {do:'restart',on:'b-1'},{do:'pump',on:'b-1',expect:{outcome:'refusal:Timeout'}},
      restart(),pump(),pump(),answer('c'),answer('a'),
      {...pump(),expect:{outcome:fan?'answer:["c","a"]':'answer:2',data:{lost:['b']}}}
    ])
  }
  return {pair,cases}
}

export function independentCases() {
  const tree=name=>JSON.parse(readFileSync(join(root,'../independent',name+'.alula.json')))
  const pair={parent:tree('IndexCard'),child:tree('Caption')}
  const on='writer-1',request='editor-1'
  const start={do:'feed',event:{kind:'start',request:'root-1',input:{accession:'A'}},
    also:{[on]:{state:'Describe',data:{label:'A',count:6,profile:'catalog'}}}}
  const reply={do:'feed',on,event:{kind:'answer',request,input:'blue'}}
  const finish={do:'pump',expect:{state:'Published',outcome:'answer:blue8'}}
  const fail={do:'pump',expect:{state:'Unavailable',outcome:'refusal:NoResult'}}
  const signal=name=>({do:'feed',event:{kind:'signal',name,input:{human_word:'ok',author:'a',source:'s'}}})
  const cases=[]
  function add(name,...steps) {
    cases.push({kind:'test',machine:'IndexCard',name,start_at:1000,steps:structuredClone([start,...steps])})
  }
  add('publish',reply,finish)
  add('pending reply',reply,{do:'restart'},{do:'dispatch'},finish,{do:'pump'})
  add('failure',{do:'feed',on,event:{kind:'failure',request,code:'ModelRefused'}},fail)
  add('pause',signal('human_stop'),signal('continue'),reply,{...reply,event:{...reply.event,request:'editor-2'}},finish)
  for(const ms of [239,240,241])
    add('deadline '+ms,{do:'advance',on,ms},{do:'pump',on},...ms<240?[reply,finish]:[fail])
  return {pair,cases}
}

export function resultCases(name,changed=false) {
  assert.ok(['Rating','Consent'].includes(name))
  const tree=n=>JSON.parse(readFileSync(join(root,'../independent',n+'.alula.json')))
  const pair={parent:tree(name),child:tree('Caption')}
  const rating=name==='Rating'
  if(changed) {
    if(rating) pair.child.ends.rows[0].answer.value.fields.score={op:'lit',value:0}
    else pair.parent.ends.rows[0].answer.value.right.value='no'
    pair.parent.ends.rows[1].answer.code.name='Timeout'
  }
  const code=changed?'Timeout':rating?'ModelRefused':'NoResult'
  const start={do:'feed',event:{kind:'start',request:'root-1',input:{[rating?'sample':'prompt']:'review'}}}
  const on='writer-1',request='editor-1'
  const cases=[]
  function add(label,...steps) {
    cases.push({kind:'test',machine:name,name:name+' '+label,start_at:1000,steps:structuredClone([start,...steps])})
  }
  for(const input of ['yes','no','']) {
    const expected=rating?(changed?0:5):input===(changed?'no':'yes')
    add('reply '+JSON.stringify(input),{do:'feed',on,event:{kind:'answer',input,request}},
      {do:'restart',expect:{queue:['send writer-1','in answer']}},{do:'dispatch'},
      {do:'pump',expect:{outcome:'answer:'+expected,state:'Recorded'}},{do:'pump',expect:{queue:[],outcome:'answer:'+expected}})
  }
  const refusal={do:'pump',expect:{outcome:'refusal:'+code,state:'Declined'}}
  add('explicit refusal',{do:'feed',on,event:{kind:'failure',request,code:'ModelRefused'}},{do:'restart'},refusal,{do:'pump'})
  add('timeout',{do:'advance',on,ms:240},{do:'pump',on},{do:'restart'},refusal,{do:'pump'})
  return {pair,cases}
}

export const childNames=['Permit','Release','Receipt','Quantity']
export function childCases(name) {
  const tree=n=>JSON.parse(readFileSync(join(root,'../independent',n+'.alula.json')))
  const parent=tree(name),child=tree(parent.parties[0].nested)
  const start={do:'feed',event:{kind:'start',request:'root-1',input:{prompt:'inspect'}}}
  const on='writer-1',request='editor-1'
  const cases=[]
  function add(label,...steps) {
    cases.push({kind:'test',machine:name,name:name+' '+label,start_at:1000,steps:structuredClone([start,...steps])})
  }
  for(const input of ['clear','hold','']) {
    const expected=name==='Quantity'?4:input==='clear'
    add('reply '+JSON.stringify(input),{do:'feed',on,event:{kind:'answer',input,request}},
      {do:'restart',expect:{queue:['send writer-1','in answer']}},{do:'dispatch'},
      {do:'pump',expect:{outcome:'answer:'+expected,state:'Recorded'}},{do:'pump',expect:{queue:[],outcome:'answer:'+expected}})
  }
  const refusal={do:'pump',expect:{outcome:'refusal:NoResult',state:'Declined'}}
  add('explicit refusal',{do:'feed',on,event:{kind:'failure',request,code:'ModelRefused'}},{do:'restart'},refusal,{do:'pump'})
  add('timeout',{do:'advance',on,ms:350},{do:'pump',on},{do:'restart'},refusal,{do:'pump'})
  const input={Permit:'{"$record":"Finding","fields":{"ready":false,"points":0,"detail":"hold"}}',Release:'false',Receipt:'clear',Quantity:'0'}[name]
  const expected={Permit:false,Release:false,Receipt:true,Quantity:0}[name]
  add('delivery',{do:'deliver',event:{kind:'answer',request:on,input}},{do:'restart'},
    {do:'pump',expect:{outcome:'answer:'+expected}},{do:'pump'})
  return {pair:{parent,child},cases}
}

// Invalid native deliveries are consumed at pump. The SDK rejects them
// before enqueueing, including when rebuilding a checkpoint from history.
export function recordCases() {
  return ['Permit','Rating'].map(name=>{
    const finding=name==='Permit'
    const {pair,cases}=finding?childCases(name):resultCases(name)
    const start=cases[0].steps[0]
    const key=finding?'points':'score'
    const alias=finding?'\\u0070oints':'\\u0073core'
    const type=finding?'Finding':'CallOutput'
    const label='1.0000000000000001 -1e-400 "points":0, "points":1 [42] \\ end'
    const fields=finding?{detail:label,ready:false,points:0}:{answer:label,score:0}
    const input=JSON.stringify({$record:type,fields})
    const slot='"'+key+'":0'
    const replace=value=>input.replace(slot,'"'+key+'":'+value)
    const invalid=['1.0000000000000001','-1e-400','0.0','1e0','1.2e+1'].map(replace)
    invalid.push(replace('1,'+slot),replace('1,"'+alias+'":0'),
      input.replace('{"$record":','{"$record":"'+type+'","$record":'),
      input.replace('"fields":','"fields":{},"fields":'))
    const delivery=text=>({do:'deliver',event:{kind:'answer',request:'writer-1',input:text}})
    const scenario=(text,i,expect)=>({kind:'test',name:name+' wire '+i,machine:name,start_at:1000,
      steps:[start,delivery(text),{do:'pump',expect}]})
    const malformed=invalid.map((text,i)=>scenario(text,i,{state:pair.parent.initial,open:[],outcome:'none',
      journal:[{code:'event_malformed',params:{name:'answer'}}]}))
    const valid=[input,replace('9007199254740991')].map((text,i)=>scenario(text,'valid '+i,{
      outcome:'answer:'+(finding?'false':i?'9007199254740991':'0')}))
    return {pair,cases:valid,malformed}
  })
}

export async function recordChecks(suites,loader) {
  const load=loader??(await import('alula/nested')).loadNested
  const report={atomic:0,replay:0,valid:0}
  function refuse(fn) {
    try {fn()} catch(error) {
      if(error instanceof TypeError) return
      throw error
    }
    throw Error('malformed delivery accepted')
  }
  for(const suite of suites) {
    const f=await load(suite.pair)
    const run=f.create()
    run.step(suite.cases[0].steps[0])
    const before=JSON.stringify(run.checkpoint())
    run.step(suite.cases[0].steps[1])
    const queued=JSON.stringify(run.checkpoint())
    for(const s of suite.malformed) {
      const m=f.restore(JSON.parse(before))
      refuse(()=>m.step(s.steps[1]))
      if(JSON.stringify(m.checkpoint())!==before) throw Error('mutated on rejection')
      report.atomic++
      const point=JSON.parse(queued)
      point.history[1]=s.steps[1]
      refuse(()=>f.restore(point))
      report.replay++
    }
    for(const s of suite.cases) {
      const m=f.restore(JSON.parse(before))
      m.step(s.steps[1])
      const back=f.restore(JSON.parse(JSON.stringify(m.checkpoint())))
      if(back.step({do:'pump'}).parent.outcome!==s.steps[2].expect.outcome) throw Error('valid record lost')
      report.valid++
    }
  }
  return report
}

export const panelNames=['Ballots','Weights','Minutes','Findings']
export function panelCases(name) {
  const tree=n=>JSON.parse(readFileSync(join(root,'../independent',n+'.alula.json')))
  const parent=tree(name),child=tree(parent.parties[0].nested)
  const start=panel=>({do:'feed',event:{kind:'start',request:'root-1',input:{panel}}})
  const reply=(id,input)=>({do:'feed',on:id+'-1',event:{kind:'answer',input,request:'editor-1'}})
  const pump={do:'pump'},restart={do:'restart'}
  const cases=[]
  function add(label,...steps) {
    cases.push({kind:'test',machine:name,name:name+' '+label,start_at:1000,steps:steps.map(s=>structuredClone(s))})
  }
  const done=(votes,absent=[])=>({do:'pump',expect:{state:'Report',data:{votes,absent},outcome:'answer:'+JSON.stringify(votes)}})
  const values=name==='Weights'?[6,6,6]:name==='Minutes'?['hold','clear','']:[false,true,false]
  add('empty',{...start([]),expect:{outcome:'answer:[]'}})
  add('mixed queues',start(['a','b','c']),reply('b','hold'),
    {...restart,expect:{queue:['send a-1','send b-1','in answer']}},
    {...pump,expect:{data:{votes:values.slice(0,1)},queue:['in answer']}},pump,
    reply('a','clear'),reply('c',''),done(values),restart,pump)
  add('deadline',start(['a','b','c']),{do:'advance',on:'b-1',ms:350},
    {do:'restart',on:'b-1'},{do:'pump',on:'b-1'},restart,pump,pump,
    reply('c',''),reply('a','clear'),done([values[2],values[1]],['b']))
  add('refusal',start(['a']),{do:'feed',on:'a-1',event:{kind:'failure',request:'editor-1',code:'ModelRefused'}},
    done([],['a']))
  const input={Weights:'0',Minutes:'',Ballots:'false',Findings:'{"$record":"Finding","fields":{"detail":"hold","ready":false,"points":0}}'}[name]
  const twice={do:'deliver',event:{kind:'answer',request:'a-1',input}}
  add('duplicate',start(['a']),twice,restart,twice,done([name==='Weights'?0:name==='Minutes'?'':false]),pump)
  add('delivery',start(['a']),{do:'deliver',event:{kind:'answer',request:'a-1',input}},restart,
    done([name==='Weights'?0:name==='Minutes'?'':false]),pump)
  return {pair:{parent,child},cases}
}

export const compositeNames=['Certificate','Dossiers','Survey','Archive']
export function compositeCases(name) {
  const tree=n=>JSON.parse(readFileSync(join(root,'../independent',n+'.alula.json')))
  const parent=tree(name),child=tree(parent.parties[0].nested)
  const single=name==='Certificate',survey=name==='Survey'
  const start=members=>({do:'feed',event:{kind:'start',request:'root-1',input:single?{prompt:'inspect'}:{panel:members}}})
  const reply=(id,input)=>({do:'feed',on:id+'-1',event:{kind:'answer',input,request:'editor-1'}})
  const pump={do:'pump'},restart={do:'restart'}
  const cases=[]
  function add(label,...steps) {
    cases.push({kind:'test',machine:name,name:name+' '+label,start_at:1000,steps:steps.map(s=>structuredClone(s))})
  }
  const finding=(detail,points=single?3:5)=>({$record:'Finding',fields:{detail,points,ready:detail==='clear'}})
  function done(entries,missing=[]) {
    const result=single?entries[0]:survey?{$record:'Summary',fields:{
      answers:entries.map(x=>x.fields.ready),missing,total:entries.length}}:
      name==='Archive'?{$record:'Portfolio',fields:{entries,failures:missing,received:entries.length}}:entries
    return {do:'pump',expect:{outcome:'answer:'+JSON.stringify(result)}}
  }
  const id=single?'writer':'a'
  const failure={do:'feed',on:id+'-1',event:{kind:'failure',request:'editor-1',code:'ModelRefused'}}
  const refused=single?{do:'pump',expect:{outcome:'refusal:NoResult'}}:done([],['a'])
  if(single) {
    add('pending',start(),reply(id,'hold'),restart,{do:'dispatch'},done([finding('hold')]),pump)
  } else {
    add('pending',start(['a','b','c']),reply('b','hold'),
      {...restart,expect:{queue:['send a-1','send b-1','in answer']}},pump,pump,
      failure,reply('c','clear'),done([finding('hold'),finding('clear')],['a']),restart,pump)
    add('empty',{...start([]),expect:done([]).expect})
  }
  add('failed',start(['a']),failure,restart,refused,pump)
  add('deadline',start(['a']),{do:'advance',on:id+'-1',ms:350},{do:'pump',on:id+'-1'},restart,refused)
  const input=survey?'false':'{"$record":"Finding","fields":{"ready":false,"points":0,"detail":""}}'
  const delivery={do:'deliver',event:{kind:'answer',request:id+'-1',input}}
  add('duplicate',start(['a']),delivery,restart,delivery,done([finding('',0)]),pump)
  return {pair:{parent,child},cases}
}

export const schemaNames=['Evidence','Participation','Dashboard','Exceptions','Stamp']
export function schemaCases(name) {
  const parent=JSON.parse(readFileSync(join(root,'../independent',name+'.alula.json')))
  const {pair,cases}=compositeCases(name==='Evidence'?'Archive':'Survey')
  pair.parent=parent
  for(const scenario of cases) {
    scenario.machine=name
    scenario.name=name+' '+scenario.name
    for(const {expect} of scenario.steps) {
      if(!expect?.outcome) continue
      const {fields}=JSON.parse(expect.outcome.slice('answer:'.length))
      const {answers,missing,entries}=fields
      const result={
        Stamp:()=>['Signature',{version:1}],
        Evidence:()=>['Bundle',{documents:entries}],
        Participation:()=>['Attendance',{present:answers.length,unavailable:missing.length}],
        Dashboard:()=>['Stats',{complete:missing.length===0,counted:answers.length+missing.length,
          decisions:answers,declined:missing,label:'count='+answers.length}],
        Exceptions:()=>['Gaps',{hasGap:missing.length>0,members:missing}]
      }[name]()
      expect.outcome='answer:'+JSON.stringify({$record:result[0],fields:result[1]})
    }
  }
  return {pair,cases}
}

export const logicNames=['Majority','Coverage','Threshold']
function countCases(name,outcome,includeUnanimous=false) {
  const parent=JSON.parse(readFileSync(join(root,'../independent',name+'.alula.json')))
  const {pair,cases}=compositeCases('Survey')
  pair.parent=parent
  for(const scenario of cases) {
    scenario.machine=name
    scenario.name=name+' '+scenario.name
    for(const {expect} of scenario.steps) if(expect?.outcome) {
      const {answers,missing}=JSON.parse(expect.outcome.slice('answer:'.length)).fields
      expect.outcome=outcome(answers.length,missing.length,answers,missing)
    }
  }
  if(includeUnanimous) {
    const steps=[{do:'feed',event:{kind:'start',request:'root-1',input:{panel:['a','b']}}}]
    for(const id of ['b','a']) {
      steps.push({do:'feed',on:id+'-1',event:{kind:'answer',input:'clear',request:'editor-1'}},{do:'pump'})
    }
    steps[4].expect={outcome:outcome(2,0,[true,true],[])}
    cases.push({kind:'test',machine:name,name:name+' unanimous',start_at:1000,steps})
  }
  for(const [ok,lost] of [[1,1],[0,2],[1,2],[2,2],[2,0]]) {
    const panel=['a','b','c','d'].slice(0,ok+lost)
    const steps=[{do:'feed',event:{kind:'start',request:'root-1',input:{panel}}}]
    for(const [i,id] of panel.entries()) {
      const event=i<ok?{kind:'answer',input:'hold'}:{kind:'failure',code:'ModelRefused'}
      steps.push({do:'feed',on:id+'-1',event:{...event,request:'editor-1'}},{do:'pump'})
    }
    steps.at(-1).expect={outcome:outcome(ok,lost,Array(ok).fill(false),panel.slice(ok))}
    cases.push({kind:'test',machine:name,name:name+' counts '+ok+' '+lost,start_at:1000,steps})
  }
  return {pair,cases}
}

export function dashboardMismatch() {
  const suite=schemaCases('Dashboard')
  const field=suite.pair.parent.types.records.find(r=>r.name==='Stats').fields.find(f=>f.name==='counted')
  assert.equal(field.type,'int')
  field.type='bool'
  return suite
}

export async function dashboardControl(cli,loader) {
  const cwd=mkdtempSync(join(tmpdir(),'dashboard-'))
  try {
    const source=join(root,'../independent')
    for(const file of ['libs','registry.md','journal.md','Decide.alula.md'])
      cpSync(join(source,file),join(cwd,file),{recursive:true})
    const file='Dashboard.alula.md'
    writeFileSync(join(cwd,file),readFileSync(join(source,file),'utf8').replace('counted int','counted bool'))
    const compiled=spawnSync(resolve(cli),['compile',file,'-o','Dashboard.alula.json'],{cwd,encoding:'utf8',timeout:30000})
    assert.equal(compiled.status,0,compiled.stdout+compiled.stderr)
    const suite=dashboardMismatch()
    const emitted=JSON.parse(readFileSync(join(cwd,'Dashboard.alula.json')))
    assert.deepEqual(emitted,suite.pair.parent)
    suite.pair.parent=emitted
    await loader(schemaCases('Dashboard').pair)
    await assert.rejects(loader(suite.pair),TypeError)
    nativeNested(cli,suite,suite.cases)
    const wrong=structuredClone(suite.cases[0])
    const answer=wrong.steps.find(s=>s.expect?.outcome).expect
    assert.match(answer.outcome,/"counted":3/)
    answer.outcome=answer.outcome.replace('"counted":3','"counted":true')
    nativeNested(cli,suite,[wrong],/outcome:/)
    return {declared:'bool',nativeCount:3,sdkRefused:true,wrongRefused:true}
  } finally {rmSync(cwd,{recursive:true,force:true})}
}

export function logicCases(name) {
  return countCases(name,(ok,lost)=>{
    const [type,fields]={
      Majority:['Verdict',{ahead:ok>lost,minority:ok<lost,tied:ok===lost}],
      Coverage:['Limits',{empty:ok+lost===0,partial:ok>0&&lost>0,sufficient:ok>=2||ok>lost}],
      Threshold:['Policy',{escalated:lost>1||(!ok&&lost>0),within:lost<=1}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  })
}

export const arithmeticNames=['Balance','Allocation','ReverseScale','Scoreboard']
export function arithmeticCases(name) {
  return countCases(name,(ok,lost)=>{
    const net=3*ok-5*lost
    const [type,fields]={
      Balance:['Ledger',{debt:-lost,net,solvent:net>=0}],
      Allocation:['Share',{leftover:(ok-7)%(lost+2),portion:Math.trunc((ok-7)/(lost+2))}],
      ReverseScale:['Scale',{remainderValue:(5*ok+1)%(-2-lost),rendered:String(ok-lost),units:Math.trunc((5*ok+1)/(-2-lost))}],
      Scoreboard:['Results',{margin:3*(lost-ok),passed:ok>=lost,points:(ok+lost)*4}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  })
}

export function arithmeticInvalid() {
  const lit=value=>({op:'lit',value})
  const op=(op,left,right)=>({op,left,right})
  const max=lit(Number.MAX_SAFE_INTEGER),min=lit(Number.MIN_SAFE_INTEGER)
  const n={op:'call',fn:'length',args:[{op:'name',name:'absent'}]}
  return [
    op('/',n,lit(0)),op('%',n,lit(0)),op('/',lit(1),n),op('%',lit(1),op('-',n,lit(2))),
    op('/',lit(1),op('%',n,lit(3))),op('/',lit(1),op('/',n,lit(-3))),
    op('+',max,lit(1)),op('-',min,lit(1)),op('*',min,lit(-2)),op('*',n,n),
    op('-',op('+',max,lit(1)),lit(1)),op('*',op('-',n,lit(4)),max),
    op('/',n,lit(false)),op('%',lit('4'),lit(2)),{op:'neg',operand:lit(true)},
    {op:'neg',operand:n,extra:1},op('-',n,lit(0.5)),op('*',n,lit(Number.MAX_SAFE_INTEGER+1))
  ].map(expr=>{
    const {pair}=arithmeticCases('Allocation')
    pair.parent.ends.rows[0].answer.value.fields.portion=expr
    return pair
  })
}

export async function arithmeticRefusals(pairs,loader) {
  const load=loader??(await import('alula/nested')).loadNested
  for(const pair of pairs) {
    try {await load(pair)} catch(error) {
      if(error instanceof TypeError) continue
      throw error
    }
    throw Error('unsafe arithmetic accepted')
  }
  return pairs.length
}

export const conditionalNames=['Turnout','Remainders','Margins','Eligibility']
export function conditionalCases(name) {
  return countCases(name,(ok,lost)=>{
    const total=ok+lost
    const [type,fields]={
      Turnout:['Rate',{percent:total?Math.floor(ok*100/total):0,status:!ok?'silent':lost?'partial':'full'}],
      Remainders:['SplitResult',{exact:ok>0&&lost%ok===0,unused:ok?lost%ok:-1}],
      Margins:['Distance',{ratio:ok<lost?Math.trunc(12/(ok-lost)):0,side:ok>lost?'above':'other'}],
      Eligibility:['Limits',{ready:ok>0&&lost<2*ok,waived:!lost||ok>=2*lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  })
}

export function conditionalInvalid() {
  const lit=value=>({op:'lit',value})
  const length=name=>({op:'call',fn:'length',args:[{op:'name',name}]})
  const votes=length('votes'),absent=length('absent')
  const op=(op,left,right)=>({op,left,right})
  const nonzero=op('!=',votes,lit(0))
  const div=x=>op('/',lit(8),x)
  const branch=(cond,yes,no=lit(0))=>({op:'if',cond,then:yes,else:no})
  return [
    branch(votes,lit(1)),branch(lit(true),lit(1),lit(false)),
    branch(nonzero,div(absent)),branch(nonzero,lit(1),div(votes)),
    branch(op('>=',votes,lit(0)),div(votes)),
    branch(op('or',nonzero,op('>',absent,lit(0))),div(votes)),
    branch(nonzero,div(op('-',votes,lit(1)))),
    branch(nonzero,div(votes),div(votes)),
    branch(lit(false),{op:'name',name:'unknown'}),
    branch(lit(true),lit(1),op('*',lit(Number.MAX_SAFE_INTEGER),lit(2))),
    div(branch(nonzero,lit(-1),lit(0))),
    op('+',branch(nonzero,div(votes)),div(votes)),
    {...branch(nonzero,lit(1)),extra:true},
    branch(op('!=',op('-',votes,absent),lit(0)),div(votes)),
    branch(op('and',nonzero,op('>',absent,lit(0))),lit(1),div(votes)),
    branch(op('==',votes,lit(0)),div(votes))
  ].map(expr=>{
    const {pair}=conditionalCases('Remainders')
    pair.parent.ends.rows[0].answer.value.fields.unused=expr
    return pair
  })
}

export const blockNames=['Ratio','Branches','Delegates','NestedBlock']
export function blockCases(name) {
  return countCases(name,(ok,lost,answers)=>{
    const [type,fields]={
      Ratio:['Proportion',{label:'missing='+lost,percent:ok+lost?Math.floor(ok*100/(ok+lost)):0}],
      Branches:['Status',{description:ok>lost?'lead='+(ok-lost):'gap='+(lost-ok),positive:ok>0}],
      Delegates:['Roster',{responses:answers,vacancies:lost}],
      NestedBlock:['Review',{score:3*(ok-2*lost),stable:lost===0||ok>=lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  })
}

export function blockInvalid() {
  const ref=name=>({op:'name',name})
  const zero={op:'lit',value:0}
  const bind=(name,value,body)=>({op:'let',name,value,body})
  return [
    x=>x.value=ref('n'),
    x=>x.value=ref('size'),
    x=>x.body.value=ref('size'),
    x=>x.body.body.else=bind('size',zero,x.body.body.else),
    x=>x.body.body.else=bind('other',zero,{...x.body.body.else,right:ref('other')}),
    x=>x.value=ref('votes'),
    x=>x.body.body.then=ref('absent'),
    x=>x.body.body.then=bind('dead',ref('unknown'),zero),
    x=>x.body.body.then=bind('votes',zero,zero),
    x=>x.body.body.then=bind('SEATS',zero,zero),
    x=>x.body.body.then=bind('enhanced_attempt',zero,zero),
    x=>x.body.body.then=bind('__proto__',zero,zero),
    x=>x.body.extra=true,
    x=>delete x.body.value,
    (_,fields)=>fields.label.value=ref('size'),
    (_,fields,t)=>t.states.find(s=>s.name==='Report').reads.push('n')
  ].map(change=>{
    const {pair}=blockCases('Ratio')
    const fields=pair.parent.ends.rows[0].answer.value.fields
    change(fields.percent,fields,pair.parent)
    return pair
  })
}

export const boundNames=['Headroom','Clamped','Share','Deficit']
export function boundCases(name) {
  return countCases(name,(ok,lost)=>{
    const total=ok+lost,delta=ok-lost
    const [type,fields]={
      Headroom:['Quota',{free:total<2?2-total:0,paid:ok>2?2:ok}],
      Clamped:['Margin',{delta:Math.sign(delta),tied:ok===lost}],
      Share:['Fraction',{denominator:total||1,percent:total?Math.floor(ok*100/total):0}],
      Deficit:['Debt',{debt:delta<0?Math.trunc(12/delta):-12,label:'gap='+Math.abs(delta)}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  })
}

export function boundInvalid() {
  const lit=value=>({op:'lit',value})
  const call=(fn,...args)=>({op:'call',fn,args})
  const count=call('length',{op:'name',name:'votes'})
  const op=(op,left,right)=>({op,left,right})
  const div=x=>op('/',lit(8),x)
  const overflow=op('+',lit(Number.MAX_SAFE_INTEGER),lit(1))
  return [
    call('min'),call('max',count),call('min',count,count,count),
    call('max',lit(false),count),call('min',count,lit('1')),
    call('max',count,{op:'name',name:'absent'}),
    call('min',count,lit(1.5)),call('maximum',count,count),
    div(call('max',count,lit(0))),div(call('min',count,lit(1))),
    div(call('min',lit(0),op('-',count,lit(1)))),
    div(call('max',lit(-1),op('-',count,lit(1)))),
    call('min',lit(0),overflow),call('max',overflow,lit(0)),
    op('*',call('max',count,lit(1)),lit(Number.MAX_SAFE_INTEGER)),
    {...call('max',count,count),extra:true}
  ].map(expr=>{
    const {pair}=boundCases('Share')
    pair.parent.ends.rows[0].answer.value.fields.denominator=expr
    return pair
  })
}

export const listNames=['Consensus','Tally','BallotLog','Weighted']
export function listCases(name) {
  return countCases(name,(ok,lost,answers,missing)=>{
    let yes=0
    const labels=[]
    for(const answer of answers) {
      if(answer) yes++
      labels.push(answer?'pass':'hold')
    }
    const [type,fields]={
      Consensus:['Quorum',{everyone:yes===ok,missing:lost,someone:yes>0}],
      Tally:['Totals',{no:ok-yes,skipped:lost,yes}],
      BallotLog:['Roll',{labels,missing}],
      Weighted:['WeightsResult',{accepted:Array(yes).fill(lost+1),failures:lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function listInvalid() {
  const ref=name=>({op:'name',name})
  const lit=value=>({op:'lit',value})
  const nested={op:'call',fn:'any',args:[ref('votes'),{op:'lambda',params:['k'],body:ref('k')}]}
  return [
    x=>x.args.pop(),
    x=>x.args.push(lit(true)),
    x=>x.args[0]=lit(true),
    x=>x.args[1]=lit(true),
    (_,fn)=>fn.params=[],
    (_,fn)=>fn.params.push('k'),
    (_,fn)=>fn.params=['__proto__'],
    (_,fn)=>fn.params=['votes'],
    (_,fn)=>fn.extra=true,
    (_,fn)=>fn.body=ref('unknown'),
    (_,fn)=>fn.body=lit(0),
    (_,fn)=>fn.body=nested,
    (_,fn)=>fn.body={op:'let',name:'v',value:lit(true),body:ref('v')},
    (_,fn)=>fn.body={op:'if',cond:lit(true),then:ref('v'),else:lit('no')},
    (x,fn)=>{x.args[0]=ref('absent');fn.body=ref('v')},
    (_,fn,fields)=>fields.someone=ref('v')
  ].map(change=>{
    const {pair}=listCases('Consensus')
    const fields=pair.parent.ends.rows[0].answer.value.fields
    change(fields.everyone,fields.everyone.args[1],fields)
    return pair
  })
}

export const foldNames=['Points','Switches','Penalty','Bonus']
export function foldCases(name) {
  return countCases(name,(ok,lost,answers)=>{
    const yes=answers.filter(Boolean).length
    const [type,fields]={
      Points:['Ledger',{missed:lost,score:10+3*yes-2*(ok-yes)}],
      Switches:['Flags',{last:answers.at(-1)??false,odd:yes%2===1,skipped:lost}],
      Penalty:['BalanceSheet',{net:ok-2*lost,votesSeen:ok}],
      Bonus:['BonusResult',{awarded:1+4*yes,missed:lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function foldInvalid() {
  const ref=name=>({op:'name',name})
  const lit=value=>({op:'lit',value})
  return [
    x=>x.args.pop(),
    x=>x.args.push(lit(0)),
    x=>x.args[0]=lit(1),
    x=>x.args[1]=lit('10'),
    x=>x.args[1]=ref('sum'),
    x=>x.args[1]=lit(Number.MAX_SAFE_INTEGER-3),
    x=>x.args[1]=lit(Number.MIN_SAFE_INTEGER+2),
    (_,fn)=>fn.params=['sum'],
    (_,fn)=>fn.params=['sum','sum'],
    (_,fn)=>fn.params=['votes','v'],
    (_,fn)=>fn.params=['sum','_'],
    (_,fn)=>fn.body.right=ref('sum'),
    (_,fn)=>fn.body.right=lit(false),
    (_,fn)=>fn.body.left=ref('v'),
    (_,fn)=>fn.body.op='*',
    (_,fn)=>fn.body.right={op:'call',fn:'count',args:[ref('votes'),{op:'lambda',params:['k'],body:ref('k')}]}
  ].map(change=>{
    const {pair}=foldCases('Points')
    const expr=pair.parent.ends.rows[0].answer.value.fields.score
    change(expr,expr.args[2])
    return pair
  })
}

export const searchNames=['Earliest','Unclaimed','Marked','Locator']
export function searchCases(name) {
  return countCases(name,(ok,lost,answers,missing)=>{
    const held=answers.includes(false)
    const [type,fields]={
      Earliest:['FirstVote',{choice:ok?answers[0]:true,missed:lost,present:ok>0}],
      Unclaimed:['Gap',{first:lost?missing[0]:'none',received:ok}],
      Marked:['Indicator',{code:held?0:-1,missing:lost}],
      Locator:['Selection',{approved:answers.includes(true),label:held?'':'missing',skipped:lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function searchInvalid() {
  const ref=name=>({op:'name',name})
  const lit=value=>({op:'lit',value})
  const call=(fn,...args)=>({op:'call',fn,args})
  const has=call('has',ref('hit'))
  const requireHit=call('require',ref('hit'))
  return [
    x=>x.body=requireHit,
    x=>x.body.else=requireHit,
    x=>x.body.cond={op:'not',operand:has},
    x=>x.body.cond={op:'or',left:has,right:lit(true)},
    x=>x.body={op:'or',left:has,right:requireHit},
    x=>x.body={op:'and',left:requireHit,right:has},
    x=>x.body.then=call('require',x.value),
    x=>x.body.then={op:'let',name:'hit',value:x.value,body:requireHit},
    x=>x.body.cond=call('has',ref('votes')),
    x=>x.body.then=call('require',lit(false)),
    x=>x.body.then.args.push(lit(1)),
    x=>x.body.cond.args=[],
    x=>x.value.args[1].body=lit(0),
    x=>x.value.args[1].params.push('second'),
    x=>x.body.then=ref('hit'),
    x=>x.body={op:'let',name:'seen',value:has,body:requireHit}
  ].map(change=>{
    const {pair}=searchCases('Earliest')
    change(pair.parent.ends.rows[0].answer.value.fields.choice)
    return pair
  })
}

export const optionalNames=['FirstChoice','MissingName','Codes','Defaults']
export function optionalCases(name) {
  return countCases(name,(ok,lost,answers,missing)=>{
    const some=value=>({$some:value})
    const [type,fields]={
      FirstChoice:['DecisionNote',{choice:ok?some(answers[0]):null,missed:lost}],
      MissingName:['MissingNote',{name:lost?some(missing[0]):null,received:ok}],
      Codes:['OptionalCodes',{code:answers.includes(false)?some(0):null,
        label:ok?some(answers[0]?'pass':''):null,skipped:lost}],
      Defaults:['EmptyNote',{blank:some(''),disabled:some(false),missed:some(lost),spare:null,total:ok}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function optionalInvalid() {
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  return [
    f=>f.blank=lit(false),
    f=>f.disabled=lit(0),
    f=>f.missed=lit('0'),
    f=>f.total=lit(null),
    f=>f.spare.extra=true,
    f=>f.missed=lit(Number.MAX_SAFE_INTEGER+1),
    f=>f.spare=lit({$some:0}),
    f=>f.disabled=ref('votes'),
    f=>f.blank=ref('absent'),
    f=>f.missed=optionalCases('FirstChoice').pair.parent.ends.rows[0].answer.value.fields.choice,
    f=>delete f.spare,
    (_,t)=>t.type='???int',
    (_,t)=>t.type='?[]Reviewer',
    (_,t)=>t.type='?Missing',
    (_,t)=>t.type='?',
    (_,t)=>t.type='int'
  ].map(change=>{
    const {pair}=optionalCases('Defaults')
    change(pair.parent.ends.rows[0].answer.value.fields,pair.parent.types.records[1].fields[3])
    return pair
  })
}

export const presenceNames=['Available','Sparse','BlankLabels','Segments']
export function presenceCases(name) {
  return countCases(name,(ok,lost,answers,missing)=>{
    const some=value=>({$some:value})
    const [type,fields]={
      Available:['PanelData',{missing:some(missing),votesCopy:some(answers)}],
      Sparse:['Partial',{missed:lost,scores:answers.map(v=>v?null:some(0))}],
      BlankLabels:['TextData',{labels:answers.map(v=>some(v?'pass':'')),missing:lost?some(missing):null}],
      Segments:['SegmentData',{flags:answers.map(v=>v?null:some(false)),missing:lost,scores:some(answers.map(Number))}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function presenceInvalid() {
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  return [
    (f,t)=>t.type='?[]bool',
    (f,t)=>t.type='[]int',
    (f,t)=>t.type='[]???int',
    (f,t)=>t.type='?[]?int',
    (f,t)=>t.type='[]?Reviewer',
    (f,t)=>t.type='[]?str',
    (f,t)=>t.type='[]?int\n',
    f=>f.scores=lit(null),
    f=>f.scores=ref('votes'),
    f=>f.scores.args[1].body.then=lit(false),
    f=>f.scores.args[1].body.else=lit('0'),
    f=>f.scores.args[1].body.then.extra=true,
    f=>f.scores.args[1].body.cond=lit(0),
    f=>f.scores.args[1].body.else=lit({$some:0}),
    f=>f.scores.args[1].body.else=ref('absent'),
    f=>f.scores.args[1].body.else={op:'/',left:lit(1),right:lit(0)}
  ].map(change=>{
    const {pair}=presenceCases('Sparse')
    change(pair.parent.ends.rows[0].answer.value.fields,pair.parent.types.records[1].fields[1])
    return pair
  })
}

export const layerNames=['TriState','Envelope','Depth','History']
export function layerCases(name) {
  return countCases(name,(ok,lost,answers,missing)=>{
    const some=value=>({$some:value})
    const [type,fields]={
      TriState:['VoteStatus',{choice:ok?some(answers.includes(true)?null:some(false)):null,missed:lost}],
      Envelope:['EnvelopeResult',{first:some(lost?some(missing[0]):null),received:ok}],
      Depth:['LayerCounts',{empty:some(null),found:some(answers.includes(false)?some(0):null),
        missed:some(lost),zero:some(some(0))}],
      History:['HistoryResult',{labels:answers.map(v=>v?null:some(some(''))),missed:lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function layerInvalid() {
  const lit=value=>({op:'lit',value})
  const some=operand=>({op:'some',operand})
  return [
    f=>f.zero=some(some(some(lit(0)))),
    f=>f.zero=some(some(lit(null))),
    f=>f.zero=some(some(lit(false))),
    f=>f.zero=some(lit('0')),
    f=>f.zero=some(lit(Number.MAX_SAFE_INTEGER+1)),
    f=>f.zero=some(lit({$some:0})),
    f=>f.zero.operand.extra=true,
    f=>delete f.zero.operand,
    f=>f.missed=some(lit(null)),
    f=>f.missed=some(some(lit(0))),
    f=>f.empty=some({op:'name',name:'votes'}),
    f=>f.empty=some({op:'name',name:'unknown'}),
    f=>f.found=some(some(f.found.operand)),
    f=>f.zero=some({op:'/',left:lit(1),right:lit(0)}),
    (_,t)=>t.type='???int',
    (_,t)=>t.type='??Reviewer'
  ].map(change=>{
    const {pair}=layerCases('Depth')
    change(pair.parent.ends.rows[0].answer.value.fields,pair.parent.types.records[1].fields[0])
    return pair
  })
}

export const coalesceNames=['DefaultVote','FirstCode','Contact','Outer']
export function coalesceCases(name) {
  return countCases(name,(ok,lost,answers,missing)=>{
    const choice=ok?answers[0]:true
    const [type,fields]={
      DefaultVote:['SelectedVote',{first:choice,missed:lost}],
      FirstCode:['OutcomeCode',{code:answers.includes(false)?0:-1,missing:lost}],
      Contact:['Reach',{label:lost?missing[0]:ok?(choice?'pass':''):'empty',total:ok}],
      Outer:['FallbackNote',{choice,missed:lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function coalesceInvalid() {
  const lit=value=>({op:'lit',value})
  const some=operand=>({op:'some',operand})
  const op=(op,left,right)=>({op,left,right})
  return [
    x=>x.left=lit(0),
    x=>x.left=lit(null),
    x=>x.left={op:'name',name:'votes'},
    x=>x.right=lit(false),
    x=>x.right=lit('0'),
    x=>x.right=lit(null),
    x=>x.right=some(lit(1)),
    x=>x.left=some(x.left),
    x=>x.left=some(some(some(lit(1)))),
    x=>x.right={op:'name',name:'unknown'},
    x=>x.extra=true,
    x=>delete x.right,
    x=>{x.left=some(lit(0));x.right=op('/',lit(1),lit(0))},
    x=>{x.left=some(lit(1));x.right=op('+',lit(Number.MAX_SAFE_INTEGER),lit(1))},
    (x,f)=>f.code=op('/',lit(1),x),
    (x,f)=>f.code=op('+',x,lit(Number.MIN_SAFE_INTEGER))
  ].map(change=>{
    const {pair}=coalesceCases('FirstCode')
    const fields=pair.parent.ends.rows[0].answer.value.fields
    change(fields.code,fields)
    return pair
  })
}

export const equalityNames=['BallotTest','NameTest','CodeTest','NestedTest']
export function equalityCases(name) {
  return countCases(name,(ok,lost,answers,missing)=>{
    const firstNo=answers[0]===false
    const [type,fields]={
      BallotTest:['FlagsResult',{empty:ok===0,firstNo,missing:lost}],
      NameTest:['IdentityResult',{different:missing[0]!=='a',received:ok,selected:missing[0]??'empty'}],
      CodeTest:['CodeFlags',{equal:!firstNo,missing:lost,zero:firstNo}],
      NestedTest:['NestedFlags',{absent:false,inner:ok===0,missing:lost,negative:firstNo}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function equalityInvalid() {
  const lit=value=>({op:'lit',value})
  const some=operand=>({op:'some',operand})
  const ref=name=>({op:'name',name})
  return [
    x=>x.right=lit('a'),
    x=>x.left=lit('a'),
    x=>x.right=some(lit(0)),
    x=>x.right=some(lit(false)),
    x=>x.right=some(x.right),
    x=>x.op='<',
    x=>x.op='>=',
    x=>{x.left=lit(null);x.right=lit(null)},
    x=>{x.left=lit(null);x.right=lit(false)},
    x=>x.right={...lit(null),extra:true},
    x=>{x.left=ref('votes');x.right=ref('absent')},
    (_,b)=>b.cond.op='==',
    (_,b)=>b.cond.left=some(lit('a')),
    (_,b)=>b.cond.right=some(lit('a')),
    (_,b)=>b.else=b.then,
    (_,b)=>b.cond={op:'or',left:b.cond,right:lit(true)}
  ].map(change=>{
    const {pair}=equalityCases('NameTest')
    const fields=pair.parent.ends.rows[0].answer.value.fields
    change(fields.different,fields.selected.body)
    return pair
  })
}

export const sequenceNames=['OrderCheck','Repeats','NoVotes','CountsPair']
export function sequenceCases(name) {
  return countCases(name,(ok,lost,answers)=>{
    const [type,fields]={
      OrderCheck:['Ordering',{backward:ok===2&&answers[0]&&!answers[1],
        forward:ok===2&&!answers[0]&&answers[1],missed:lost}],
      Repeats:['Repetition',{distinct:ok!==1||answers[0],missing:lost,
        twice:ok===2&&!answers[0]&&!answers[1]}],
      NoVotes:['AttendanceLog',{empty:!ok,missing:lost>0,names:[]}],
      CountsPair:['MetricsPair',{counts:[ok,lost],equals:ok===1&&lost===2,same:!answers.includes(false)}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function sequenceInvalid() {
  const lit=value=>({op:'lit',value})
  const items=(...items)=>({op:'list',items})
  const ref=name=>({op:'name',name})
  return [
    x=>x.left=items(),
    x=>x.left=lit(null),
    x=>x.left=lit(false),
    x=>x.left=items(lit(false),lit(0)),
    x=>x.left=items(items(items(lit(true)))),
    x=>x.left=items(lit(null)),
    x=>x.left=items(lit(1.5)),
    x=>x.left=items(ref('unknown')),
    x=>x.left=items(lit(1),{op:'/',left:lit(1),right:lit(0)}),
    x=>x.right.extra=true,
    x=>x.right.items={},
    x=>delete x.right.items,
    x=>x.op='<',
    x=>x.right=ref('absent'),
    (_,f)=>f.names=items(lit(true)),
    (_,f)=>f.names=items(ref('votes'))
  ].map(change=>{
    const {pair}=sequenceCases('NoVotes')
    const fields=pair.parent.ends.rows[0].answer.value.fields
    change(fields.empty,fields)
    return pair
  })
}

export const rowNames=['Partitions','Ragged','LabelsGrid','RowOrder']
export function rowCases(name) {
  const outcome=(ok,lost,answers,missing)=>{
    const yes=answers.reduce((n,x)=>n+Number(x),0)
    const [type,fields]={
      Partitions:['Sections',{missed:lost,rows:[Array(yes).fill(true),Array(ok-yes).fill(false),answers]}],
      Ragged:['Counters',{cells:[[ok,lost],[],[ok+lost]],empty:[]}],
      LabelsGrid:['NamesGrid',{groups:[[],missing,['end','end']],total:ok}],
      RowOrder:['RowFlags',{equal:ok===2&&!answers[0]&&answers[1],missed:lost,swapped:ok!==1||!answers[0]}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  }
  const suite=countCases(name,outcome,true)
  const steps=[
    {do:'feed',event:{kind:'start',request:'root-1',input:{panel:['a']}}},
    {do:'feed',on:'a-1',event:{kind:'answer',input:'clear',request:'editor-1'}},
    {do:'pump',expect:{outcome:outcome(1,0,[true],[])}}
  ]
  suite.cases.push({kind:'test',machine:name,name:name+' equal rows',start_at:1000,steps})
  return suite
}

export function rowInvalid() {
  const lit=value=>({op:'lit',value})
  const items=(...items)=>({op:'list',items})
  const ref=name=>({op:'name',name})
  return [
    rows=>rows[0]=lit(1),
    rows=>rows[1]=items(lit(false)),
    rows=>rows[1]=items(lit('0')),
    rows=>rows[1]=items(lit(null)),
    rows=>rows[1]=items(items(lit(1))),
    rows=>rows[1]=items(items()),
    rows=>rows[1]=ref('votes'),
    rows=>rows[1]=ref('absent'),
    rows=>rows[1].extra=true,
    rows=>rows[1].items={},
    rows=>rows[2].items.push(lit(false)),
    rows=>rows[2].items.push({op:'/',left:lit(1),right:lit(0)}),
    (_,f)=>f.empty=items(lit(0)),
    (_,f)=>f.empty=items(ref('unknown')),
    (_,f,t)=>t.type='[][][]int',
    (_,f,t)=>t.type='[][]Reviewer'
  ].map(change=>{
    const {pair}=rowCases('Ragged')
    const fields=pair.parent.ends.rows[0].answer.value.fields
    change(fields.cells.items,fields,pair.parent.types.records[1].fields[1])
    return pair
  })
}

export const rowOpNames=['Widths','Pruned','Rollup','RowTotals']
export function rowOpCases(name) {
  return countCases(name,(ok,lost,answers)=>{
    const yes=answers.reduce((n,x)=>n+Number(x),0)
    const [type,fields]={
      Widths:['Sizes',{active:lost?2:1,widths:[ok,1,ok]}],
      Pruned:['Clean',{missed:lost,rows:yes?[Array(yes).fill(true),[true]]:[[true]]}],
      Rollup:['Statistics',{counts:[yes,2],missed:lost,positive:yes>0}],
      RowTotals:['Tallies',{missed:lost,totals:[3*yes-ok,1,2]}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function rowOpInvalid() {
  const ref=name=>({op:'name',name})
  const lit=value=>({op:'lit',value})
  const items=(...items)=>({op:'list',items})
  return [
    x=>x.args[0]=ref('votes'),
    x=>x.args[0]=ref('absent'),
    x=>x.args[0]=items(lit(true)),
    x=>x.args[0]=ref('unknown'),
    x=>x.args[0]=items(ref('r')),
    x=>x.args[0].extra=true,
    x=>x.args[1].params=['r'],
    x=>x.args[1].params=['votes'],
    x=>x.args[1].body=ref('r'),
    x=>x.args[1].body=lit(0),
    x=>x.args[1].body={op:'call',fn:'any',args:[ref('r'),{op:'lambda',params:['k'],body:ref('k')}]},
    (_,fn)=>fn.params=['_'],
    (_,fn)=>fn.body=ref('votes'),
    (_,fn)=>fn.body=items(ref('r')),
    (_,fn)=>fn.body=ref('r'),
    (_,fn)=>fn.body=ref('v')
  ].map(change=>{
    const {pair}=rowOpCases('Pruned')
    const fn=pair.parent.ends.rows[0].answer.value.fields.rows.args[0].args[1]
    change(fn.body,fn)
    return pair
  })
}

export const rowSearchNames=['ChosenRow','FirstWide','RowDefault','RowGuard']
export function rowSearchCases(name){
  return countCases(name,(ok,lost,answers,missing)=>{
    const [type,fields]={
      ChosenRow:['SelectionRow',{first:{$some:answers},missed:lost}],
      FirstWide:['WideData',{found:lost>1?{$some:missing}:null,received:ok}],
      RowDefault:['BestRow',{missed:lost,selected:answers.includes(true)?answers:[false,false]}],
      RowGuard:['RowInfo',{firstSize:ok>1?ok:-1,missed:lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function rowSearchInvalid(){
  const ref=name=>({op:'name',name})
  const lit=value=>({op:'lit',value})
  const defaults=[
    x=>x.right=lit(false),
    x=>x.right=ref('absent'),
    x=>x.right.items=[lit(1)],
    x=>x.right.items.push(lit('false')),
    x=>x.left.args[1].body=ref('r'),
    x=>x.left.args[1].body.args[0]=ref('votes'),
    x=>x.left.args[1].body.args[1].params=['r'],
    x=>x.left.args[1].body.args[1].body=lit(1)
  ].map(change=>{
    const {pair}=rowSearchCases('RowDefault')
    change(pair.parent.ends.rows[0].answer.value.fields.selected)
    return pair
  })
  const guards=[
    x=>x.body.cond=lit(true),
    x=>x.body.cond.args=[ref('votes')],
    x=>x.body.cond.args=[x.value],
    x=>x.body.else=x.body.then,
    x=>x.body.then.args=[ref('hit')],
    x=>x.body.then.args[0].args=[ref('absent')],
    x=>x.value.args[1].params=['votes'],
    x=>x.value.args[1].body=lit(1)
  ].map(change=>{
    const {pair}=rowSearchCases('RowGuard')
    change(pair.parent.ends.rows[0].answer.value.fields.firstSize)
    return pair
  })
  return [...defaults,...guards]
}

export const rowFoldNames=['CellTotal','DebitRows','RowConsensus','UnclaimedRows']
export function rowFoldCases(name){
  return countCases(name,(ok,lost,answers)=>{
    const [type,fields]={
      CellTotal:['CellReport',{missed:lost,total:4+2*ok}],
      DebitRows:['DebitReport',{balance:0-answers.filter(Boolean).length,missed:lost}],
      RowConsensus:['ConsensusReport',{missed:lost,ready:answers.includes(true)}],
      UnclaimedRows:['LostReport',{found:lost>1,received:ok}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function rowFoldInvalid(){
  const ref=name=>({op:'name',name})
  const lit=value=>({op:'lit',value})
  const numeric=[
    x=>x.args[1]=lit(Number.MAX_SAFE_INTEGER-2*0xffffffff),
    x=>x.args[1]=lit('3'),
    x=>x.args[1]=lit(false),
    (_,fn)=>fn.params=['r','r'],
    (_,fn)=>fn.params=['votes','r'],
    (_,fn)=>fn.params=['acc','absent'],
    (_,fn)=>fn.body.left=lit(0),
    (_,fn)=>fn.body.op='*',
    (_,fn)=>fn.body.right=ref('acc'),
    (_,fn)=>fn.body.right=ref('r'),
    (_,fn)=>fn.body.right=lit(false),
    (_,fn)=>fn.body.right.args=[ref('unknown')]
  ].map(change=>{
    const {pair}=rowFoldCases('CellTotal')
    const call=pair.parent.ends.rows[0].answer.value.fields.total
    change(call,call.args[2])
    return pair
  })
  const boolean=[
    x=>x.args[1]=lit(0),
    (_,fn)=>fn.body=ref('r'),
    (_,fn)=>fn.body.right.args[0]=ref('votes'),
    (_,fn)=>fn.body.right.args[1].params=['acc']
  ].map(change=>{
    const {pair}=rowFoldCases('RowConsensus')
    const call=pair.parent.ends.rows[0].answer.value.fields.ready
    change(call,call.args[2])
    return pair
  })
  return [...numeric,...boolean]
}

export const rowCompareNames=['ExactRow','MissingRow','TwinRows','PresentRow']
export function rowCompareCases(name){
  return countCases(name,(ok,lost,answers)=>{
    const [type,fields]={
      ExactRow:['ExactReport',{equal:ok===2&&!answers[0]&&answers[1],missed:lost}],
      MissingRow:['MissingReport',{received:ok,size:lost>1?lost:-1}],
      TwinRows:['TwinReport',{different:answers.includes(true)!==(ok>1),missed:lost}],
      PresentRow:['PresentReport',{empty:false,missed:lost,size:ok}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function rowCompareInvalid(){
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  const some=operand=>({op:'some',operand})
  const list=(...items)=>({op:'list',items})
  const comparisons=[
    x=>x.right=ref('votes'),
    x=>x.right=some(ref('absent')),
    x=>x.right=some(lit(true)),
    x=>x.right=some(list(lit(1))),
    x=>x.right=some(list(lit(false),lit(1))),
    x=>x.right=some(list()),
    x=>x.right=some(x.right),
    x=>x.right=some(list(ref('votes'))),
    x=>x.right=some(lit(null)),
    x=>x.right.extra=true,
    x=>x.op='<',
    x=>x.right=list()
  ].map(change=>{
    const {pair}=rowCompareCases('ExactRow')
    change(pair.parent.ends.rows[0].answer.value.fields.equal)
    return pair
  })
  const guards=[
    x=>x.cond.op='!=',
    x=>x.then=x.else,
    x=>x.cond.left=some(ref('votes')),
    x=>x.cond.right=some(ref('votes'))
  ].map(change=>{
    const {pair}=rowCompareCases('PresentRow')
    change(pair.parent.ends.rows[0].answer.value.fields.size.body)
    return pair
  })
  return [...comparisons,...guards]
}

export const emptyListNames=['EmptyDefault','EmptyBranch','EmptyOption','EmptyGrid']
export function emptyListCases(name){
  return countCases(name,(ok,lost,answers,missing)=>{
    const [type,fields]={
      EmptyDefault:['DefaultReport',{missed:lost,selected:answers.includes(true)?answers:[]}],
      EmptyBranch:['BranchReport',{names:ok?missing:[],received:ok}],
      EmptyOption:['OptionReport',{missed:lost,row:ok?{$some:[]}:null}],
      EmptyGrid:['GridReport',{missed:lost,rows:ok?[answers,[]]:[]}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function emptyListInvalid(){
  const lit=value=>({op:'lit',value})
  const list=(...items)=>({op:'list',items})
  const ref=name=>({op:'name',name})
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=emptyListCases(name)
    change(pair.parent.ends.rows[0].answer.value.fields[key])
    return pair
  })
  return [
    ...mutate('EmptyDefault','selected',[
      x=>x.right.extra=true,
      x=>x.right.items={},
      x=>x.right={op:'let',name:'untyped',value:list(),body:ref('votes')},
      x=>x.right=list(lit(0))
    ]),
    ...mutate('EmptyBranch','names',[
      x=>x.else=ref('votes'),
      x=>x.else=lit(null),
      x=>x.else=list(list()),
      x=>{x.cond=lit(true);x.else=list(lit(false))}
    ]),
    ...mutate('EmptyOption','row',[
      x=>x.then.operand=lit(null),
      x=>x.then.operand=list(lit('false')),
      x=>x.then.operand=list(list()),
      x=>x.then.operand.extra=true
    ]),
    ...mutate('EmptyGrid','rows',[
      x=>x.then.items[1]=lit(null),
      x=>x.then.items[1]=list(list()),
      x=>x.then.items[1]=ref('absent'),
      x=>x.else=list(lit(true))
    ])
  ]
}

export const optionalItemNames=['VoteSlots','ScoreSlots','NameSlots','LayerSlots']
export function optionalItemCases(name){
  return countCases(name,(ok,lost,answers,missing)=>{
    const some=value=>({$some:value})
    const [type,fields]={
      VoteSlots:['VoteReport',{missed:lost,slots:[null,some(false),ok?some(answers[0]):null,some(true)]}],
      ScoreSlots:['ScoreReport',{scores:[some(0),null,ok?some(ok):null],total:lost}],
      NameSlots:['NameReport',{names:lost?[some(''),some(missing[0]),null]:[],received:ok}],
      LayerSlots:['LayerReport',{layers:[null,some(null),some(some(0)),some(some(ok))],missed:lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function optionalItemInvalid(){
  const lit=value=>({op:'lit',value})
  const some=operand=>({op:'some',operand})
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=optionalItemCases(name)
    change(pair.parent.ends.rows[0].answer.value.fields[key])
    return pair
  })
  return [
    ...mutate('VoteSlots','slots',[
      x=>x.items[0]=some(lit(null)),
      x=>x.items[1]=some(lit(0)),
      x=>x.items[2]=some(x.items[2]),
      x=>x.items[3]=lit({$some:true}),
      x=>x.extra=true,
      x=>x.items={}
    ]),
    ...mutate('ScoreSlots','scores',[
      x=>x.items[0]=lit(Number.MAX_SAFE_INTEGER+1),
      x=>x.items[1]={op:'list',items:[]},
      x=>x.items[2].else=lit(false),
      x=>x.items[2].then={op:'/',left:lit(1),right:lit(0)}
    ]),
    ...mutate('NameSlots','names',[
      x=>x.else.items.push(lit(0)),
      x=>x.then.items[2]=some(lit(false))
    ]),
    ...mutate('LayerSlots','layers',[
      x=>x.items[0]=some(some(lit(null))),
      x=>x.items[1].operand.extra=true,
      x=>x.items[2]=some(x.items[2]),
      x=>x.items[3]=some(some(lit('0')))
    ])
  ]
}

export const optionalOpNames=['FillVotes','KeepNames','CountVotes','FindGap']
export function optionalOpCases(name){
  return countCases(name,(ok,lost,answers,missing)=>{
    const some=value=>({$some:value})
    const [type,fields]={
      FillVotes:['FillReport',{filled:[false,answers[0]??true],missed:lost}],
      KeepNames:['KeptReport',{kept:lost?[some(missing[0]),some('')]:[some('')],received:ok}],
      CountVotes:['CountReport',{counted:answers[0]?2:1,missed:lost}],
      FindGap:['GapReport',{gap:ok?null:some(null),missed:lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function optionalOpInvalid(){
  const lit=value=>({op:'lit',value})
  const some=operand=>({op:'some',operand})
  const ref=name=>({op:'name',name})
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=optionalOpCases(name)
    const call=pair.parent.ends.rows[0].answer.value.fields[key]
    change(call.args[0].items,call.args[1])
    return pair
  })
  return [
    ...mutate('FillVotes','filled',[
      items=>items[0]=lit(false),
      items=>items[0]=lit(null),
      items=>items[0]=some(lit(0)),
      items=>items[0]=some(items[0]),
      (_,fn)=>fn.body.right=lit('true'),
      (_,fn)=>fn.body=ref('x')
    ]),
    ...mutate('KeepNames','kept',[
      items=>items[1]=some(lit(false)),
      (_,fn)=>fn.body=ref('x'),
      (_,fn)=>fn.body.fn='require'
    ]),
    ...mutate('CountVotes','counted',[
      (_,fn)=>fn.body.op='or',
      (_,fn)=>fn.body=fn.body.right,
      (_,fn)=>fn.body.left.args=[some(lit(true))],
      (_,fn)=>fn.body.right.args=[ref('votes')]
    ]),
    ...mutate('FindGap','gap',[
      (_,fn)=>fn.body.right=lit(false),
      (_,fn)=>fn.body.left=ref('unknown'),
      (_,fn)=>fn.params=['votes']
    ])
  ]
}

export const optionalReduceNames=['AnyVote','AllNames','VoteBalance','VoteParity']
export function optionalReduceCases(name){
  return countCases(name,(ok,lost,answers,missing)=>{
    const [type,fields]={
      AnyVote:['AnyReport',{found:answers[0]===true,missed:lost}],
      AllNames:['AllReport',{clean:missing[0]!=='a',received:ok}],
      VoteBalance:['BalanceReport',{balance:!ok?5:answers[0]?8:3,missed:lost}],
      VoteParity:['ParityReport',{missed:lost,odd:answers[0]!==true}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function optionalReduceInvalid(){
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=optionalReduceCases(name)
    const call=pair.parent.ends.rows[0].answer.value.fields[key]
    change(call,call.args.at(-1))
    return pair
  })
  return [
    ...mutate('AnyVote','found',[
      (_,fn)=>fn.body=fn.body.right,
      (_,fn)=>fn.body.op='or',
      (_,fn)=>fn.body.left.args=[{op:'some',operand:lit(false)}],
      (_,fn)=>fn.body=ref('x')
    ]),
    ...mutate('AllNames','clean',[
      (_,fn)=>fn.body.right=lit('a'),
      (_,fn)=>fn.body=lit(0),
      x=>x.args[0].args[1].body=ref('x')
    ]),
    ...mutate('VoteBalance','balance',[
      x=>x.args[1]=lit(Number.MAX_SAFE_INTEGER),
      x=>x.args[1]=lit(Number.MIN_SAFE_INTEGER),
      (_,fn)=>fn.body.right=ref('acc'),
      (_,fn)=>fn.body.right=ref('x'),
      (_,fn)=>fn.body.right.right.cond.op='or',
      (_,fn)=>fn.body.right.left.then=structuredClone(fn.body.right.right)
    ]),
    ...mutate('VoteParity','odd',[
      (_,fn)=>fn.params=['x','x'],
      (_,fn)=>fn.body=ref('x'),
      (_,fn)=>fn.body.right.right=lit(0)
    ])
  ]
}

export const layerGuardNames=['ReadVote','ReadName','ReadScore','ReadGap']
export function layerGuardCases(name){
  return countCases(name,(ok,lost,answers,missing)=>{
    const [type,fields]={
      ReadVote:['ReadReport',{missed:lost,yes:answers[0]===true}],
      ReadName:['NameRead',{label:missing[0]??'empty',received:ok}],
      ReadScore:['ScoreRead',{missed:lost,score:ok?Number(answers[0]):-1}],
      ReadGap:['GapRead',{matched:!ok,missed:lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function layerGuardInvalid(){
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=layerGuardCases(name)
    const field=pair.parent.ends.rows[0].answer.value.fields[key]
    change(field.body)
    return pair
  })
  return [
    ...mutate('ReadVote','yes',[
      x=>x.left=x.left.left,
      x=>x.left=x.left.right,
      x=>x.left.op='or',
      x=>x.op='or',
      x=>x.left.right.args=[ref('hit')],
      x=>x.left.right.args=[{op:'some',operand:lit(false)}],
      x=>x.right.args=[ref('hit')]
    ]),
    ...mutate('ReadName','label',[
      x=>x.cond.left.op='==',
      x=>x.cond.right.op='==',
      x=>x.cond.op='or',
      x=>x.else=structuredClone(x.then),
      x=>x.then.args=[ref('hit')]
    ]),
    ...mutate('ReadScore','score',[
      x=>x.then.right=lit(false),
      x=>x.then={op:'+',left:x.then,right:lit(1)},
      x=>x.cond=lit(true)
    ]),
    ...mutate('ReadGap','matched',[
      x=>x.op='or'
    ])
  ]
}

export const optionalMapNames=['MapHeads','MapNames','MapScores','MapGap']
export function optionalMapCases(name){
  return countCases(name,(ok,lost,answers,missing)=>{
    const [type,fields]={
      MapHeads:['HeadReport',{heads:[answers[0]??true,false],missed:lost}],
      MapNames:['MappedNames',{kept:missing.filter(s=>s!=='a').map(s=>({$some:s})),received:ok}],
      MapScores:['MappedScores',{missed:lost,passed:answers.filter(Boolean).length}],
      MapGap:['MappedGap',{gap:answers.includes(true)?null:{$some:null},missed:lost}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function optionalMapInvalid(){
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=optionalMapCases(name)
    const call=pair.parent.ends.rows[0].answer.value.fields[key]
    change(call.args[0].args[1],call.args[1])
    return pair
  })
  return [
    ...mutate('MapHeads','heads',[
      fn=>fn.body.args[0]=ref('votes'),
      fn=>fn.body.args[1].params=['r'],
      fn=>fn.body.args[1].body=lit(0),
      fn=>fn.body={op:'some',operand:fn.body},
      (_,fn)=>fn.body.right=lit(0),
      (_,fn)=>fn.body={op:'call',fn:'require',args:[ref('x')]}
    ]),
    ...mutate('MapNames','kept',[
      fn=>fn.body=lit(null),
      fn=>fn.body=ref('s'),
      (_,fn)=>fn.body.right=lit('a'),
      (_,fn)=>fn.body=ref('x')
    ]),
    ...mutate('MapScores','passed',[
      fn=>fn.body.operand.else=lit(false),
      (_,fn)=>fn.body.op='or',
      (_,fn)=>fn.body=fn.body.right,
      (_,fn)=>fn.body.left.args=[{op:'some',operand:lit(1)}]
    ]),
    ...mutate('MapGap','gap',[
      fn=>fn.body.args[0]=ref('absent'),
      (_,fn)=>fn.body.right=lit(false)
    ])
  ]
}

export const optionalEqualityNames=['VoteOrder','NameVacancy','ScoreChange','GapOrder']
export function optionalEqualityCases(name){
  return countCases(name,(ok,lost,answers,missing)=>{
    const [type,fields]={
      VoteOrder:['OrderReport',{exact:ok===2&&!answers[0]&&answers[1],missed:lost}],
      NameVacancy:['VacancyReport',{empty:missing.every(s=>s==='a'),received:ok}],
      ScoreChange:['ChangeReport',{different:ok!==1||answers[0]===true,missed:lost}],
      GapOrder:['GapOrderReport',{missed:lost,same:answers[0]===false}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function optionalEqualityInvalid(){
  const lit=value=>({op:'lit',value})
  const some=operand=>({op:'some',operand})
  const list=(...items)=>({op:'list',items})
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=optionalEqualityCases(name)
    change(pair.parent.ends.rows[0].answer.value.fields[key])
    return pair
  })
  return [
    ...mutate('VoteOrder','exact',[
      x=>x.right=list(lit(false),lit(true)),
      x=>x.right=list(some(lit(0))),
      x=>x.right=list(some(lit('false'))),
      x=>x.right=list(some(some(lit(false)))),
      x=>x.right=list(lit(null)),
      x=>x.right=lit(null),
      x=>x.right.items.push(lit(false)),
      x=>x.op='<'
    ]),
    ...mutate('NameVacancy','empty',[
      x=>x.right=list(),
      x=>{x.right=x.left;x.left=list()},
      x=>x.right.args[1].body=lit(0),
      x=>x.left.args[0].args[1].body=lit(null)
    ]),
    ...mutate('ScoreChange','different',[
      x=>x.right=list(some(lit(false))),
      x=>x.right.items[0].extra=true
    ]),
    ...mutate('GapOrder','same',[
      x=>x.left.items[1]=lit(false),
      x=>x.right.items[1]=some(lit(''))
    ])
  ]
}

export const listJoinNames=['JoinVotes','JoinNames','JoinScores','JoinEmpty']
export function listJoinCases(name){
  return countCases(name,(ok,lost,answers,missing)=>{
    const [type,fields]={
      JoinVotes:['JoinedVotes',{combined:[false,...answers,true],missed:lost}],
      JoinNames:['JoinedNames',{names:[...missing.filter(s=>s!=='a'),'end'],received:ok}],
      JoinScores:['JoinedScores',{missed:lost,total:2+2*answers.filter(Boolean).length-ok}],
      JoinEmpty:['JoinedEmpty',{missed:lost,saved:answers}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function listJoinInvalid(){
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  const items=(...items)=>({op:'list',items})
  const plus=(left,right)=>({op:'+',left,right})
  return [
    x=>x.right=lit(false),
    x=>x.right=lit(null),
    x=>x.right=items(lit(1)),
    x=>x.right=items(lit('false')),
    x=>x.right=items(lit(false),lit(0)),
    x=>x.right=items({op:'some',operand:lit(false)}),
    x=>x.right=items(items(lit(true))),
    x=>x.right=ref('absent'),
    x=>x.right=ref('unknown'),
    x=>x.right.extra=true,
    x=>x.right.items={},
    x=>x.right=plus(items(),items()),
    x=>x.op='-',
    x=>x.left.left=lit(''),
    x=>x.left={op:'let',name:'xs',value:ref('votes'),body:plus(ref('xs'),ref('xs'))},
    x=>x.left={op:'call',fn:'filter',args:[ref('votes'),{op:'lambda',params:['v'],
      body:{op:'==',left:plus(ref('votes'),items()),right:ref('votes')}}]}
  ].map(change=>{
    const {pair}=listJoinCases('JoinVotes')
    change(pair.parent.ends.rows[0].answer.value.fields.combined)
    return pair
  })
}

export const typedJoinNames=['JoinRows','JoinWidths','JoinSlots','JoinLookup']
export function typedJoinCases(name){
  return countCases(name,(ok,lost,answers,missing)=>{
    const some=value=>({$some:value})
    const [type,fields]={
      JoinRows:['RowBundle',{missed:lost,rows:[answers,[false,true],answers]}],
      JoinWidths:['WidthBundle',{received:ok,widths:[lost,1]}],
      JoinSlots:['SlotBundle',{missed:lost,slots:[ok?some(answers[0]):null,some(false)]}],
      JoinLookup:['LookupBundle',{first:some(some(missing[0]??'')),received:ok}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function typedJoinInvalid(){
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  const some=operand=>({op:'some',operand})
  const list=(...items)=>({op:'list',items})
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=typedJoinCases(name)
    change(pair.parent.ends.rows[0].answer.value.fields[key])
    return pair
  })
  return [
    ...mutate('JoinRows','rows',[
      x=>x.right=ref('votes'),
      x=>x.right=list(ref('absent')),
      x=>x.right=list(list(lit(1))),
      x=>x.right=list(list(list(lit(true)))),
      x=>x.right=list(some(lit(false))),
      x=>x.right.items.push(lit(null)),
      x=>x.right.extra=true,
      x=>x.left={op:'+',left:list(),right:list()}
    ]),
    ...mutate('JoinSlots','slots',[
      x=>x.right=list(lit(false)),
      x=>x.right=list(some(lit(1))),
      x=>x.right=list(some(some(lit(true)))),
      x=>x.right=list(lit(null)),
      x=>x.right=list(ref('votes')),
      x=>x.right=list(some(ref('votes'))),
      x=>x.right.items={},
      x=>x.left={op:'+',left:list(),right:list()}
    ])
  ]
}

export const intFoldNames=['SumVotes','DebitVotes','SumJoined','SumCounts']
export function intFoldCases(name){
  return countCases(name,(ok,lost,answers)=>{
    const yes=answers.filter(Boolean).length
    const [type,fields]={
      SumVotes:['SumReport',{missed:lost,total:2+7*yes-3*ok}],
      DebitVotes:['DebitSummary',{balance:20-5*yes,missed:lost}],
      SumJoined:['JoinSummary',{missed:lost,total:3*yes-ok-1}],
      SumCounts:['CountSummary',{total:5+2*(ok+lost)}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export const intFoldInvalid=()=>{
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  const max=Number.MAX_SAFE_INTEGER
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=intFoldCases(name)
    const fold=pair.parent.ends.rows[0].answer.value.fields[key]
    change(fold,fold.args[0])
    return pair
  })
  return [
    ...mutate('SumVotes','total',[
      x=>x.args[1]=lit(max-4*0xffffffff+1),
      x=>x.args[1]=lit(-max+3*0xffffffff-1),
      (_,map)=>map.args[1].body.then=lit(3000000),
      x=>x.args[2].body.right=ref('acc')
    ]),
    ...mutate('DebitVotes','balance',[
      x=>x.args[1]=lit(-max+5*0xffffffff-1),
      (x,filter)=>{x.args[1]=lit(max-2*0xffffffff+1);filter.args[1].body.op='<'},
      (_,filter)=>{filter.args[0].args[1].body.else=lit(-3000000);filter.args[1].body.op='<'},
      (_,filter)=>filter.args[1].body=lit(1)
    ]),
    ...mutate('SumJoined','total',[
      (_,join)=>join.right.items.push(lit(max)),
      (_,join)=>join.right.items.push(lit(-max)),
      (_,join)=>join.left.args[1].body.then=lit(max),
      (_,join)=>join.right.items.push(lit(false))
    ]),
    ...mutate('SumCounts','total',[
      (_,map)=>map.args[1].body.right=lit(max),
      (_,map)=>map.args[0].items.push(lit(max)),
      (_,map)=>map.args[1].body={op:'/',left:lit(1),right:ref('n')},
      x=>x.args[1]=lit(max-6*0xffffffff+1)
    ])
  ]
}

export const listBoundNames=['BranchSum','WidthRatio','CountProduct','BranchRatio']
export function listBoundCases(name){
  return countCases(name,(ok,lost)=>{
    const [type,fields]={
      BranchSum:['BranchSumReport',{missed:lost,total:ok?3:-3}],
      WidthRatio:['RatioReport',{missed:lost,ratio:Math.trunc(60/(ok+1))}],
      CountProduct:['ProductReport',{missed:lost,product:ok?3*ok:0}],
      BranchRatio:['ShareReport',{received:ok,share:lost?6:12}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export const listBoundInvalid=()=>{
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  const filter=source=>({op:'call',fn:'filter',args:[source,{op:'lambda',params:['k'],body:lit(false)}]})
  const max=Number.MAX_SAFE_INTEGER
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=listBoundCases(name)
    change(pair.parent.ends.rows[0].answer.value.fields[key])
    return pair
  })
  return [
    ...mutate('BranchSum','total',[
      x=>x.body.args[1]=lit(max-5),
      x=>x.body.args[1]=lit(-max+7),
      x=>x.value.else.items.push(lit(max)),
      x=>x.value.then.items.push(lit(-max))
    ]),
    ...mutate('WidthRatio','ratio',[
      x=>x.right.args[0].args[0].right.items=[],
      x=>x.right.args[0]=filter(x.right.args[0]),
      x=>x.right.args[0].args[0]=filter(x.right.args[0].args[0]),
      x=>x.right={op:'-',left:x.right,right:lit(1)}
    ]),
    ...mutate('CountProduct','product',[
      x=>x.right=lit(Math.floor(max/3)+1),
      x=>x.right=lit(-Math.floor(max/3)-1),
      x=>{x.op='/';[x.left,x.right]=[x.right,x.left]},
      x=>{x.left.args[0].items.push(ref('votes'));x.right=lit(Math.floor(max/3))}
    ]),
    ...mutate('BranchRatio','share',[
      x=>x.value.then=ref('absent'),
      x=>x.value.else=ref('absent'),
      x=>x.value.else=filter(x.value.else),
      x=>x.body.right.args[0]=filter(ref('names'))
    ])
  ]
}

export const rowBoundNames=['RowRatios','RowSums','RowProducts','RowBranches']
export function rowBoundCases(name){
  return countCases(name,(ok,lost)=>{
    const [type,fields]={
      RowRatios:['RatiosReport',{missed:lost,ratios:[Math.trunc(60/(ok+1)),30]}],
      RowSums:['SumsReport',{missed:lost,sums:[ok-1,9]}],
      RowProducts:['ProductsReport',{products:[lost,lost],received:ok}],
      RowBranches:['ChoicesReport',{missed:lost,ratios:ok?[12,6]:[4]}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export const rowBoundInvalid=()=>{
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  const filter=source=>({op:'call',fn:'filter',args:[source,{op:'lambda',params:['k'],body:lit(false)}]})
  const max=Number.MAX_SAFE_INTEGER
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=rowBoundCases(name)
    change(pair.parent.ends.rows[0].answer.value.fields[key])
    return pair
  })
  return [
    ...mutate('RowRatios','ratios',[
      x=>x.args[0].items[0]=ref('votes'),
      x=>x.args[0].items[1]=ref('votes'),
      x=>x.args[0].items[1]=filter(x.args[0].items[1]),
      x=>x.args[0].items[1].items[0]=lit(1)
    ]),
    ...mutate('RowSums','sums',[
      x=>x.args[0].items[0].items.push(lit(max)),
      x=>x.args[0].items[1].items.push(lit(-max)),
      x=>x.args[1].body.args[1]=lit(max),
      x=>x.args[0].items[1].items[0]=lit(false)
    ]),
    ...mutate('RowProducts','products',[
      x=>x.args[0].right.items[0].items[0]=lit(true),
      x=>x.args[1].body.right=lit(max),
      x=>x.args[1].body.right=lit(-max),
      x=>{x.args[0].right.items[0].items.push(lit('a'),lit('a'));x.args[1].body.right=lit(Math.floor(max/2))}
    ]),
    ...mutate('RowBranches','ratios',[
      x=>x.body.args[0].args[1].body=filter(ref('r')),
      x=>x.value.else.items[0].items[0]=lit(max),
      x=>x.value.then.items[1].items[0]=lit(max),
      x=>x.value.else.items[0]=filter(x.value.else.items[0])
    ])
  ]
}

export const foldResultNames=['SumShare','DebitShare','RowShares','BranchShares']
export function foldResultCases(name){
  return countCases(name,(ok,lost)=>{
    const [type,fields]={
      SumShare:['ShareReport',{missed:lost,share:Math.trunc(60/(ok+3))}],
      DebitShare:['DebitReport',{received:ok,share:Math.trunc(-60/(lost+3))}],
      RowShares:['PartsReport',{missed:lost,shares:[Math.trunc(60/(ok+1)),12]}],
      BranchShares:['WeightReport',{missed:lost,share:ok?12:15}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}
export function foldResultInvalid(){
  const lit=value=>({op:'lit',value})
  const filter=source=>({op:'call',fn:'filter',args:[source,{op:'lambda',params:['k'],body:lit(false)}]})
  const max=Number.MAX_SAFE_INTEGER
  const mutate=(name,key,changes)=>changes.map(change=>{
    const {pair}=foldResultCases(name)
    change(pair.parent.ends.rows[0].answer.value.fields[key])
    return pair
  })
  const unsafeSum=sign=>[
    x=>x.right.args[0]=filter(x.right.args[0]),
    x=>x.right.args[1]=lit(-sign*3),
    x=>x.right.args[1]=lit(sign*max),
    x=>x.right.args[0].items[1]=lit(-2)
  ]
  return [
    ...mutate('SumShare','share',unsafeSum(1)),
    ...mutate('DebitShare','share',unsafeSum(-1)),
    ...mutate('RowShares','shares',[
      x=>x.args[0].items[0]=filter(x.args[0].items[0]),
      x=>x.args[0].items[1]=filter(x.args[0].items[1]),
      x=>x.args[0].items[1].items[0]=lit(max),
      x=>x.args[1].body.right.args[1]=lit(-1)
    ]),
    ...mutate('BranchShares','share',[
      x=>x.value.then=filter(x.value.then),
      x=>x.value.else=filter(x.value.else),
      x=>x.value.else.items[0]=lit(-max),
      x=>x.body.right.args[1]=lit(-4)
    ])
  ]
}

export const matchBoundNames=['FoundShare','CheckedShare','SelectedRow','CheckedRow']
export function matchBoundCases(name){
  return countCases(name,(ok,lost)=>{
    const [type,fields]={
      FoundShare:['FoundReport',{missed:lost,share:ok?20:12}],
      CheckedShare:['CheckedReport',{received:ok,share:lost?-15:0}],
      SelectedRow:['SelectedReport',{missed:lost,share:ok?Math.trunc(60/(ok+1)):15}],
      CheckedRow:['RowReport',{received:ok,share:Math.trunc(60/(lost+3))}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}
export function matchBoundInvalid(){
  const lit=value=>({op:'lit',value})
  const ref=name=>({op:'name',name})
  const mutate=(name,changes)=>changes.map(change=>{
    const {pair}=matchBoundCases(name)
    change(pair.parent.ends.rows[0].answer.value.fields.share)
    return pair
  })
  return [
    ...mutate('FoundShare',[
      x=>x.right.right=lit(0),
      x=>x.right.left.args[0].args[1].body=lit(0),
      x=>x.right.right=lit(false),
      x=>x.right.left={op:'some',operand:{op:'*',left:lit(0),right:{op:'call',fn:'length',args:[ref('votes')]}}}
    ]),
    ...mutate('CheckedShare',[
      x=>x.body.cond=lit(true),
      x=>x.value.args[0].args[1].body=lit(0),
      x=>x.body.then.right.args[0]=ref('absent'),
      x=>x.body.else=x.body.then
    ]),
    ...mutate('SelectedRow',[
      x=>x.body.right.args[0].right={op:'list',items:[]},
      x=>x.body.right.args[0].right=ref('votes'),
      x=>{x.value.args[0].items[0]=ref('votes');x.value.args[1].body.op='<'},
      x=>x.body.right.args[0].right=ref('absent')
    ]),
    ...mutate('CheckedRow',[
      x=>x.body.cond=lit(true),
      x=>x.value.args[0].items[0].items[1]=lit(Number.MAX_SAFE_INTEGER),
      x=>x.value.args[0].items[0].items[1]=lit(0),
      x=>x.body.then.right.args[1]=lit(-3)
    ])
  ]
}

export const predicateBoundNames=['PositiveHit','NegativeHit','FilteredRatios','NonemptyRows']
export function predicateBoundCases(name){
  return countCases(name,(ok,lost)=>{
    const [type,fields]={
      PositiveHit:['PositiveReport',{missed:lost,share:ok?Math.trunc(60/ok):15}],
      NegativeHit:['NegativeReport',{received:ok,share:-30}],
      FilteredRatios:['FilteredReport',{missed:lost,shares:ok?[Math.trunc(60/ok),20]:[20]}],
      NonemptyRows:['NonemptyReport',{missed:lost,shares:ok?[Math.trunc(60/ok),30]:[30]}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}
export function predicateBoundInvalid(){
  const lit=value=>({op:'lit',value})
  const mutate=(name,changes)=>changes.map(change=>{
    const {pair}=predicateBoundCases(name)
    const {share,shares}=pair.parent.ends.rows[0].answer.value.fields
    const search=shares?.args[0]??share?.value??share.right.left
    change(search.args[1],share??shares)
    return pair
  })
  return [
    ...mutate('PositiveHit',[
      fn=>fn.body.op='>=',
      fn=>fn.body={op:'or',left:fn.body,right:lit(true)},
      fn=>fn.body.left={op:'call',fn:'length',args:[{op:'name',name:'absent'}]},
      (_,x)=>x.right.right=lit(0)
    ]),
    ...mutate('NegativeHit',[
      fn=>fn.body.op='or',
      fn=>fn.body.left.op='<=',
      fn=>fn.body.left.right=lit(1),
      fn=>fn.body={op:'not',operand:fn.body}
    ]),
    ...mutate('FilteredRatios',[
      fn=>fn.body.left.left=lit(0),
      fn=>fn.body.op='or',
      fn=>fn.body.left.op='>=',
      fn=>fn.body.left.left=lit(Number.MAX_SAFE_INTEGER)
    ]),
    ...mutate('NonemptyRows',[
      fn=>fn.body.op='==',
      fn=>fn.body.right=lit(1),
      fn=>fn.body.left.args[0].name='absent',
      fn=>fn.body={op:'or',left:lit(true),right:fn.body}
    ])
  ]
}

export const choiceBoundNames=['ChoiceHit','ChoiceDebt','ChoiceFilter','ChoiceRows']
export function choiceBoundCases(name){
  return countCases(name,(ok,lost)=>{
    const [type,fields]={
      ChoiceHit:['ChoiceReport',{missed:lost,share:ok?Math.trunc(60/ok):15}],
      ChoiceDebt:['DebtReport',{received:ok,share:lost===1?-60:lost>=3?Math.trunc(-60/lost):-15}],
      ChoiceFilter:['RangeReport',{missed:lost,shares:ok===1?[60,20]:[20]}],
      ChoiceRows:['GridReport',{missed:lost,shares:ok?[Math.trunc(60/ok),30]:[30]}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}
export function choiceBoundInvalid(){
  const lit=value=>({op:'lit',value})
  const mutate=(name,changes)=>changes.map(change=>{
    const {pair}=choiceBoundCases(name)
    const {share,shares}=pair.parent.ends.rows[0].answer.value.fields
    const search=shares?.args[0]??share?.value??share.right.left
    change(search.args[1].body,share??shares)
    return pair
  })
  return [
    ...mutate('ChoiceHit',[
      x=>x.left.right=lit(0),
      x=>x.right.left=lit(0),
      x=>x.right=lit(true),
      (_,share)=>share.right.right=lit(0)
    ]),
    ...mutate('ChoiceDebt',[
      x=>x.left.right=lit(0),
      x=>x.right.right=lit(0),
      x=>x.left.op='!=',
      x=>x.right.left=lit(-4)
    ]),
    ...mutate('ChoiceFilter',[
      x=>x.left.left.op='>=',
      x=>x.right.right=lit(0),
      x=>x.left.op='or',
      x=>x.right.left={op:'call',fn:'length',args:[{op:'name',name:'absent'}]}
    ]),
    ...mutate('ChoiceRows',[
      x=>x.operand.left.right=lit(0),
      x=>x.operand.right.right=lit(0),
      x=>x.operand.left.op='==',
      x=>x.operand.right.left.args[0].name='absent'
    ])
  ]
}

export const signedBoundNames=['SignedHit','SignedMap','SignedRem','SignedIf']
export function signedBoundCases(name){
  return countCases(name,(ok,lost)=>{
    const d=ok-2
    const [type,fields]={
      SignedHit:['HitReport',{missed:lost,share:Math.trunc(61/(d||-3))}],
      SignedMap:['MapReport',{received:ok,shares:[-5,d,3].filter(Boolean).map(n=>Math.trunc(61/n))}],
      SignedRem:['RemReport',{missed:lost,shares:[-7,d,2].filter(Boolean).map(n=>-13%n)}],
      SignedIf:['SignReport',{received:ok,share:d?Math.trunc(61/d):0}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function signedBoundInvalid(){
  const mutate=(name,changes)=>changes.map(change=>{
    const {pair}=signedBoundCases(name)
    const {share,shares}=pair.parent.ends.rows[0].answer.value.fields
    change(shares?.args[0].args[1].body??share.body?.cond??share.right.left.args[1].body,share??shares)
    return pair
  })
  return [
    ...mutate('SignedHit',[
      x=>x.op='==', x=>x.right.value=1, x=>x.op='>=', (_,s)=>s.right.right.value=0
    ]),
    ...mutate('SignedMap',[
      x=>x.left.op='<=', x=>x.right.op='>=', x=>x.left.right.value=1, x=>x.right.right.value=-1
    ]),
    ...mutate('SignedRem',[
      x=>x.operand.op='!=', x=>x.operand.right.value=1, x=>x.operand.op='<', x=>x.operand.op='>'
    ]),
    ...mutate('SignedIf',[
      x=>x.op='!=', x=>x.right.value=-1, x=>x.op='<', x=>x.op='>'
    ])
  ]
}

export const gapBoundNames=['GapHit','GapMap','GapRem','GapProduct']
export function gapBoundCases(name){
  return countCases(name,(ok,lost)=>{
    const [type,fields]={
      GapHit:['GapResult',{missed:lost,share:Math.trunc(71/(ok===2?3:ok-2))}],
      GapMap:['OffsetReport',{received:ok,shares:[0,ok,4].filter(n=>n!==2).map(n=>Math.trunc(71/(2-n)))}],
      GapRem:['Residues',{missed:lost,shares:[-7,ok-3,2].filter(n=>n!==-1).map(n=>-13%(n+1))}],
      GapProduct:['ProductReport',{received:ok,shares:[0,ok,4].filter(n=>n<=4&&n!==1&&n!==3).map(n=>Math.trunc(71/((n-1)*(n-3))))}]
    }[name]
    return 'answer:'+JSON.stringify({$record:type,fields})
  },true)
}

export function gapBoundInvalid(){
  const mutate=(name,changes)=>changes.map(change=>{
    const {pair}=gapBoundCases(name)
    const {share,shares}=pair.parent.ends.rows[0].answer.value.fields
    const source=shares?.args[0]??share.right.left.left
    change(source.args[1].body,share??shares.args[1].body)
    return pair
  })
  return [
    ...mutate('GapHit',[
      x=>x.op='==', x=>x.right.value=1, (_,s)=>s.right.right.value=1, (_,s)=>s.right.left.right.value=2
    ]),
    ...mutate('GapMap',[
      x=>x.left.op='<=', x=>x.right.op='>=', x=>x.left.right.value=3, (_,s)=>s.right.left.value=1
    ]),
    ...mutate('GapRem',[
      x=>x.operand.op='!=', x=>x.operand.right.value=1, x=>x.operand.op='<', (_,s)=>s.right.right.value=2
    ]),
    ...mutate('GapProduct',[
      x=>x.right.left.right.value=0, x=>x.right.right.right.value=4, x=>x.right.op='or', x=>x.left.right.value=100000000
    ])
  ]
}

export const repeatedNames=['SameDelta','SameSquare','SameUnit','SameResidue']
export function repeatedCases(name){
  return countCases(name,(ok,lost)=>{
    const args=[-4,ok-2,4].filter(n=>n>=-4&&n<=4)
    const values=['SameUnit','SameResidue'].includes(name)?args.filter(Boolean):args
    const shares=values.map(n=>name==='SameSquare'?Math.trunc(73/(1+n*n)):73)
    return 'answer:'+JSON.stringify({$record:name.slice(4)+'Stats',fields:{missed:lost,shares}})
  },true)
}

export function repeatedInvalid(){
  const changes={SameDelta:[-3,-1,1,2],SameSquare:[-2,-1,1,2],SameUnit:[-3,-2,2,3],SameResidue:[-3,-2,2,3]}
  return repeatedNames.flatMap(name=>changes[name].map(value=>{
    const {pair}=repeatedCases(name)
    const divisor=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    const expression=name==='SameUnit'?divisor:divisor.left
    const literal={op:'lit',value}
    expression.right=name==='SameSquare'&&Math.abs(value)===2
      ?{op:'+',left:{op:'name',name:'v'},right:literal}:literal
    return pair
  }))
}

export const offsetNames=['ShiftDelta','ShiftReverse','ShiftSum','ShiftChain']
export function offsetCases(name){
  return countCases(name,(ok,lost)=>{
    const share={ShiftDelta:36,ShiftReverse:-36,ShiftSum:24,ShiftChain:-18}[name]
    const shares=[-4,ok-2,4].filter(n=>n>=-4&&n<=4).map(()=>share)
    return 'answer:'+JSON.stringify({$record:name.slice(5)+'Totals',fields:{missed:lost,shares}})
  },true)
}

export function offsetInvalid(){
  const lit=value=>({op:'lit',value})
  return offsetNames.flatMap(name=>[0,1,2,3].map(index=>{
    const {pair}=offsetCases(name)
    const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    const literal=d.right.left.op==='lit'?d.right.left:d.right.right
    if(index===0) literal.value={ShiftDelta:3,ShiftReverse:5,ShiftSum:2,ShiftChain:-2}[name]
    if(index===1) literal.value=Number.MAX_SAFE_INTEGER
    if(index===2) literal.value=false
    if(index===3) {
      const zero={op:'-',left:{op:'name',name:'v'},right:{op:'name',name:'v'}}
      d.left={op:'/',left:lit(1),right:zero}
      d.right=structuredClone(d.left)
    }
    return pair
  }))
}

export const affineNames=['ScaleDelta','ScaleReverse','ScaleSum','ScaleChain']
export function affineCases(name){
  return countCases(name,(ok,lost)=>{
    const share={ScaleDelta:36,ScaleReverse:-24,ScaleSum:18,ScaleChain:-14}[name]
    const shares=[-4,ok-2,4].filter(n=>n>=-4&&n<=4).map(()=>share)
    return 'answer:'+JSON.stringify({$record:name.slice(5)+'Series',fields:{missed:lost,shares}})
  },true)
}

export function affineInvalid(){
  return affineNames.flatMap(name=>[0,1,2,3].map(index=>{
    const {pair}=affineCases(name)
    const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    const [factor,root,term,zero]={
      ScaleDelta:[d.right.right,4,d.left.right.right,0],
      ScaleReverse:[d.right.right.left,6,d.right.left,3],
      ScaleSum:[d.right.left,-3,d.left.left.right,0],
      ScaleChain:[d.right.left.right,11,d.right.right,-3]
    }[name]
    if(index===0) term.value=zero
    else factor.value=[null,root,Number.MAX_SAFE_INTEGER,false][index]
    return pair
  }))
}

export const linearNames=['LinearOrder','LinearExpand','LinearSigns','LinearProduct']
export function linearCases(name){
  return countCases(name,(ok,lost)=>{
    const share={LinearOrder:36,LinearExpand:-24,LinearSigns:18,LinearProduct:-14}[name]
    const shares=[-4,ok-2,4].filter(n=>n>=-4&&n<=4).map(()=>share)
    return 'answer:'+JSON.stringify({$record:name.slice(6)+'Series',fields:{missed:lost,shares}})
  },true)
}

export function linearInvalid(){
  return linearNames.flatMap(name=>[0,1,2,3].map(index=>{
    const {pair}=linearCases(name)
    const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    if(index===0) d.left.right.value=0
    if(index===1) d.left.right.value=false
    if(index===2) d.left.right={op:'+',left:{op:'lit',value:Number.MAX_SAFE_INTEGER},right:{op:'lit',value:1}}
    if(index===3) {
      d.op='-'
      d.right=structuredClone(d.left)
    }
    return pair
  }))
}

export const quadNames=['QuadDist','QuadDiff','QuadSquare','QuadMixed']
export function quadCases(name){
  return countCases(name,(ok,lost)=>{
    const share={QuadDist:36,QuadDiff:24,QuadSquare:18,QuadMixed:14}[name]
    const shares=[-4,ok-2,4].filter(n=>n>=-4&&n<=4).map(()=>share)
    return 'answer:'+JSON.stringify({$record:name.slice(4)+'Report',fields:{missed:lost,shares}})
  },true)
}

export function quadInvalid(){
  const lit=value=>({op:'lit',value})
  return quadNames.flatMap(name=>[0,1,2,3].map(index=>{
    const {pair}=quadCases(name)
    const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    if(index===0) d.left.right.value=0
    if(index===1) d.left.right.value=false
    if(index===2) d.left.left={op:'*',left:d.left.left,right:lit(Number.MAX_SAFE_INTEGER)}
    if(index===3) d.right={op:'+',left:d.right,right:lit(d.left.right.value)}
    return pair
  }))
}

export const dependentNames=['PairDelta','PairReverse','PairScaled','PairSkew']
export function dependentCases(name){
  return countCases(name,(ok,lost)=>{
    const a=94906265n
    const shares=[-4,-3,-2,-1,0,1,2,3,4,ok-2].filter(n=>n>=-4&&n<=4).map(n=>{
      const v=BigInt(n)
      const delta=v*v-a*a
      return Number({PairDelta:delta,PairReverse:-delta,PairScaled:4n*v*v-a*a,PairSkew:delta+v+a}[name])
    })
    return 'answer:'+JSON.stringify({$record:name.slice(4)+'Products',fields:{missed:lost,shares}})
  },true)
}

export function dependentInvalid(){
  return dependentNames.flatMap(name=>[0,1,2,3].map(index=>{
    const {pair}=dependentCases(name)
    const product=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body
    const replace=value=>JSON.parse(JSON.stringify(product),(_,v)=>v===94906265?value:v)
    if(index===0) Object.assign(product,replace(name==='PairSkew'?94906267:94906266))
    if(index===1) Object.assign(product,replace(false))
    if(index===2) Object.assign(product,replace(Number.MAX_SAFE_INTEGER))
    if(index===3) product.right=JSON.parse(JSON.stringify(product.right),(_,v)=>
      v?.op==='name'&&v.name==='v'?{op:'lit',value:name==='PairReverse'?4:-4}:v)
    return pair
  }))
}

export const rootNames=['RootOdd','RootSplit','RootRatio','RootReverse']
export function rootCases(name,ratioOffset=1n){
  return countCases(name,(ok,lost)=>{
    const shares=[-4,-3,-2,-1,0,1,2,3,4,ok-2].filter(n=>n>=-4&&n<=4).map(n=>{
      const v=BigInt(n)
      return Number({RootOdd:73n/((2n*v+1n)*(v+5n)),RootSplit:73n/((3n*v-1n)*(2n*v+3n)),
        RootRatio:(v+17n)/(2n*v+ratioOffset),RootReverse:(3n*v-8n)/(1n-3n*v)}[name])
    })
    return 'answer:'+JSON.stringify({$record:name.slice(4)+'Roots',fields:{missed:lost,shares}})
  },true)
}

export function rootInvalid(){
  return rootNames.flatMap(name=>[-1,0,1,2].map(root=>{
    const {pair}=rootCases(name)
    const divisor=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    if(name==='RootOdd') divisor.left.right.value=-2*root
    if(name==='RootSplit') divisor.right.right.value=-2*root
    if(name==='RootRatio') divisor.right.value=-2*root
    if(name==='RootReverse') divisor.left.value=3*root
    return pair
  }))
}

export const divisorNames=['DivFixed','DivRemainder','DivCount','DivSigned']
export function divisorCases(name,offset=1n){
  return countCases(name,(ok,lost)=>{
    const shares=[-4,-3,-2,-1,0,1,2,3,4,ok-2].filter(n=>n>=-4&&n<=4).map(n=>{
      const v=BigInt(n),d=2n*v+offset
      return Number({DivFixed:17n/d,DivRemainder:-17n%d,DivCount:(BigInt(ok)+17n)/d,
        DivSigned:(BigInt(ok)-17n)%(2n-5n*v)}[name])
    })
    return 'answer:'+JSON.stringify({$record:name.slice(3)+'Divisor',fields:{missed:lost,shares}})
  },true)
}

export function divisorInvalid(){
  return divisorNames.flatMap(name=>[-4,-1,0,4].map(root=>{
    const {pair}=divisorCases(name)
    const divisor=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    if(name==='DivSigned') divisor.left.value=5*root
    else divisor.right.value=-2*root
    return pair
  }))
}

export const residueNames=['ModSquare','ModSign','ModConsecutive','ModTwo']
export function residueCases(name,squareOffset=2n){
  return countCases(name,(ok,lost)=>{
    const shares=[-4,-3,-2,-1,0,1,2,3,4,ok-2].filter(n=>n>=-4&&n<=4).map(n=>{
      const v=BigInt(n),u=BigInt(ok%5)
      return Number({ModSquare:17n/(v*v-squareOffset),ModSign:-17n%(3n-v*v),
        ModConsecutive:(BigInt(ok)+17n)/(v*(v+1n)-1n),ModTwo:(BigInt(ok)-17n)%(v*v+u*u-3n)}[name])
    })
    return 'answer:'+JSON.stringify({$record:name.slice(3)+'Modulus',fields:{missed:lost,shares}})
  },true)
}

export function residueInvalid(){
  return residueNames.flatMap(name=>[0,1,2,3].map(v=>{
    const {pair}=residueCases(name)
    const divisor=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    const literal=name==='ModSign'?divisor.left:divisor.right
    literal.value=name==='ModConsecutive'?v*(v+1):v*v
    return pair
  }))
}

export const discNames=['DiscPlus','DiscMinus','DiscNeg','DiscReverse']
export function discCases(name,sign=[1,-1,1,-1][discNames.indexOf(name)],inverse=discNames.indexOf(name)>=2,op=['/','%','%','/'][discNames.indexOf(name)]){
  return countCases(name,(ok,lost)=>{
    const shares=[-4,-3,-2,-1,0,1,2,3,4,ok-2].filter(n=>n>=-4&&n<=4).map(n=>{
      const v=BigInt(n),d=(2n*v*v+BigInt(sign)*3n*v-12n)*(inverse?-1n:1n)
      return Number(op==='/'?(v+17n)/d:(v+17n)%d)
    })
    return 'answer:'+JSON.stringify({$record:name.slice(4)+'Disc',fields:{missed:lost,shares}})
  },true)
}

export function discInvalid(){
  return discNames.flatMap((name,i)=>[-4,-1,0,4].map(v=>{
    const {pair}=discCases(name)
    const divisor=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    const literal=i>=2?divisor.left:divisor.right
    literal.value=v*(2*v+(i%2?-3:3))
    return pair
  }))
}

export const domainNames=['DomainPlus','DomainMinus','DomainNeg','DomainReverse']
export function domainCases(name,sign=[1,-1,1,-1][domainNames.indexOf(name)],inverse=domainNames.indexOf(name)>=2,op=['/','%','%','/'][domainNames.indexOf(name)]){
  return countCases(name,(ok,lost)=>{
    const shares=[-4,-3,-2,-1,0,1,2,3,4,ok-2].filter(n=>n>=-4&&n<=4&&(!inverse||n!==sign)).map(n=>{
      const v=BigInt(n),d=(2n*v*v+BigInt(sign)*3n*v-(inverse?5n:35n))*(inverse?-1n:1n)
      return Number(op==='/'?(v+17n)/d:(v+17n)%d)
    })
    return 'answer:'+JSON.stringify({$record:name.slice(6)+'Domain',fields:{missed:lost,shares}})
  },true)
}

export function domainInvalid(){
  return domainNames.flatMap((name,i)=>[-4,i%2?1:-1,0,4].map(v=>{
    const {pair}=domainCases(name)
    const divisor=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    const literal=i>=2?divisor.left:divisor.right
    literal.value=v*(2*v+(i%2?-3:3))
    return pair
  }))
}

export const finiteNames=['FinitePlus','FiniteMinus','FiniteNeg','FiniteReverse']
export function finiteCases(name){
  const i=finiteNames.indexOf(name)
  return countCases(name,(ok,lost)=>{
    const shares=[-4,-3,-2,-1,0,1,2,3,4,ok-2].filter(n=>n>=-4&&n<=4).map(n=>{
      const v=BigInt(n),r=BigInt(ok%3)
      const d=[v**3n-29n,v**4n-21n,13n-v*v-r,22n-v**3n-r][i]
      return Number(i===0||i===3?(v+17n)/d:(v+17n)%d)
    })
    return 'answer:'+JSON.stringify({$record:name.slice(6)+'Finite',fields:{missed:lost,shares}})
  },true)
}

export function finiteInvalid(){
  return finiteNames.flatMap((name,i)=>[0,1,2,4].map(v=>{
    const {pair}=finiteCases(name)
    const divisor=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    const literal=i>=2?divisor.left:divisor.right
    literal.value=v**[3,4,2,3][i]+(i>=2?v%3:0)
    return pair
  }))
}

export const productNames=['ProductSquare','ProductCube','ProductFourth','ProductReverse']
export function productCases(name){
  const i=productNames.indexOf(name)
  return countCases(name,(ok,lost)=>{
    const shares=[-4,-3,-2,-1,0,1,2,3,4,ok-2].filter(n=>n>=-4&&n<=4).map(n=>{
      const v=BigInt(n),r=BigInt(ok%3+lost%2)
      const d=[v*v+r-13n,v**3n+r-19n,30n-v**4n-r-v%2n,14n-v*v-r-v%2n][i]
      return Number(i%2?(v+17n)%d:(v+17n)/d)
    })
    return 'answer:'+JSON.stringify({$record:name.slice(7)+'Product',fields:{missed:lost,shares}})
  },true)
}

export function productInvalid(){
  return productNames.flatMap((name,i)=>[0,1,2,4].map(v=>{
    const {pair}=productCases(name)
    const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    const literal=i>=2?d.left:d.right
    literal.value=v**[2,3,4,2][i]+(i>=2?v%2:0)
    return pair
  }))
}

export const truncNames=['TruncRemainder','TruncDivision','TruncSigned','TruncReverse']
export function truncCases(name){
  const i=truncNames.indexOf(name)
  return countCases(name,(ok,lost)=>{
    const shares=[-4,-3,-2,-1,0,1,2,3,4,ok-2].filter(n=>n>=-4&&n<=4).map(n=>{
      const v=BigInt(n)
      const d=[v-v%3n-1n,v+v/2n-2n,-1n-(v-v%(-3n)),-2n-(v-v/(-2n))][i]
      return Number(i%2?(v+17n)%d:(v+17n)/d)
    })
    return 'answer:'+JSON.stringify({$record:name.slice(5)+'Trunc',fields:{missed:lost,shares}})
  },true)
}

export function truncInvalid(){
  return truncNames.flatMap((name,i)=>[-4,-1,0,4].map(v=>{
    const {pair}=truncCases(name)
    const d=pair.parent.ends.rows[0].answer.value.fields.shares.args[1].body.right
    const literal=i>=2?d.left:d.right
    literal.value=i%2?v+Math.trunc(v/2):v-v%3
    return pair
  }))
}
