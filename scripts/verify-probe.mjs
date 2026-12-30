// Audit one supplied Alula compiler against the SDK installed in a consumer.
// The executable, its version and its digest are inputs, never release pins.
// Its trees must reproduce the retained 0.38 corpus, which the SDK loads
// through the public exports of the installed package only.
// node --expose-gc scripts/verify-probe.mjs ABS_CONSUMER_DIR ABS_CLI
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {accessSync,constants,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {dirname,isAbsolute,join,relative,sep} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'

const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
const format='0.38'
class Refusal extends Error {
  constructor(code,detail) {
    super(code)
    this.code=code
    this.detail=detail
  }
}
const need=(code,condition,detail) => {
  if (!condition) throw new Refusal(code,detail)
}
const sha256=bytes => createHash('sha256').update(bytes).digest('hex')
const inside=(path,folder) => {
  const rel=relative(folder,path)
  return rel!=='' && !rel.startsWith('..'+sep) && rel!=='..' && !isAbsolute(rel)
}
const sameTree=(a,b) => isDeepStrictEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)))

const report={ok:false,node:process.version,format,checks:0}
let cli,work,pass=0
const checked=(condition,code,detail) => {
  need(code,condition,detail)
  pass++
}
try {
  need('usage',process.argv.length===4,'node scripts/verify-probe.mjs ABS_CONSUMER_DIR ABS_CLI')
  ;[report.consumer,cli]=[process.argv[2],process.argv[3]].map(arg => {
    need('absolute_path',isAbsolute(arg),arg)
    return realpathSync(arg)
  })
  // The SDK comes from the installed package, resolved as that consumer does.
  const stat=statSync(cli)
  accessSync(cli,constants.X_OK)
  checked(stat.isFile(),'cli_not_file',cli)
  const bytes=readFileSync(cli)
  report.cli={path:cli,size:bytes.length,sha256:sha256(bytes)}
  const require=createRequire(join(report.consumer,'package.json'))
  const entry=name => {
    const path=realpathSync(require.resolve(name))
    checked(inside(path,report.consumer),'sdk_outside_consumer',name+' resolves to '+path)
    checked(!inside(path,root),'sdk_from_source',name+' resolves into the source tree '+path)
    return path
  }
  const paths={alula:entry('alula'),session:entry('alula/session'),contract:entry('alula/contract')}
  const sdk=await Promise.all(Object.values(paths).map(path => import(pathToFileURL(path).href)))
  const {load,loadDecision,start}=sdk[0],{loadSession}=sdk[1]
  const pkg=JSON.parse(readFileSync(join(dirname(paths.alula),'..','package.json'),'utf8'))
  report.sdk={name:pkg.name,version:pkg.version,entries:Object.values(paths)}
  const run=(args,cwd) => {
    const r=spawnSync(cli,args,{cwd,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024})
    need('cli_crash',!r.error,String(r.error))
    return r
  }
  const version=run(['version'])
  checked(version.status===0,'cli_version_failed',version.stderr+version.stdout)
  const identity=/^alula\s+(\S+)\s+\((?:Алула|Alula)\s+([^)]+)\)\s*$/.exec(version.stdout)
  checked(identity,'cli_version_unparsed',version.stdout.trim())
  Object.assign(report.cli,{release:identity[1],language:identity[2]})
  checked(identity[2]===format,'cli_format','the executable reads Alula '+identity[2]+', not '+format)
  checked(run(['--help']).status===0,'cli_help_failed','alula --help')

  work=mkdtempSync(join(tmpdir(),'alula probe '))
  const read=(file,encoding) => readFileSync(join(root,file),encoding)
  const compile=(name,src,ref) => {
    cpSync(join(root,src),join(work,name+'.alula.md'))
    const out=join(work,name+'.alula.json'),r=run(['compile',name+'.alula.md','-o',out,'--force'],work)
    checked(r.status===0,'compile_failed',name+': '+(r.stderr+r.stdout).trim())
    const generated=readFileSync(out),retained=read(ref)
    need(generated.length>0,'compile_empty',name)
    let tree
    try { tree=JSON.parse(generated) } catch (error) { throw new Refusal('compile_not_json',name+': '+error.message) }
    checked(tree.kind==='machine'&&tree.alula_version===format,'compile_format',
      name+' is '+tree.kind+' '+tree.alula_version)
    checked(sameTree(tree,JSON.parse(retained)),'tree_differs',name+' differs from '+ref)
    checked(generated.equals(retained),'bytes_differ',name+' differs in bytes from '+ref)
    return {name,source:src,retained:ref,bytes:generated.length,sha256:sha256(generated),retainedSha256:sha256(retained),tree}
  }
  const ref='test/native-session/fixtures/'+format.replace('.','')+'/'
  const corpus=[
    {name:'task',src:'test/kanban038/task.alula.md',ref:'test/kanban038/task.alula.json'},
    {name:'mixed',src:'test/kanban038/mixed.alula.md',ref:'test/kanban038/mixed.alula.json'},
    {name:'mirror',src:'test/kanban038/mirror.alula.md',ref:'test/kanban038/mirror.json'},
    {name:'move',src:'fixtures/move/move.alula.md',ref:ref+'move.json'},
    {name:'note',src:'test/native-session/fixtures/note/note.alula.md',ref:ref+'note.json'},
    {name:'choose',src:'test/admission/fixtures-038/choose.alula.md',ref:'test/admission/fixtures-038/choose.json'},
    {name:'flags',src:'test/admission/fixtures-038/flags.alula.md',ref:'test/admission/fixtures-038/flags.json'}
  ].map(item => compile(item.name,item.src,item.ref))
  const byName=Object.fromEntries(corpus.map(item => [item.name,item]))
  report.trees=corpus.map(({tree,...item}) => item)

  // Every loader rejects an unknown format and an unsupported construct.
  const loaders=[load,loadDecision,loadSession]
  const refuses=(fn,value) => {
    try { fn(value) } catch (error) { return error instanceof TypeError }
    return false
  }
  const unknown=['0.33','0.39','0.38.0','1.0','38','x','',null]
  const profiles={task:'decision',mixed:'decision',mirror:'decision',choose:'decision',move:'session',note:'session'}
  const relabelled={}
  for (const {name,tree} of corpus) {
    if (name==='flags') {
      for (const fn of loaders) checked(refuses(fn,tree),'flags_loaded',fn.name+' accepted flags')
      continue
    }
    const own=profiles[name]==='session' ? [loadSession] : [load,loadDecision]
    for (const fn of own) checked(fn(tree).describe?.().alula_version===format||fn===load,'describe_format',name+' '+fn.name)
    for (const label of unknown) {
      relabelled[label]=true
      for (const fn of loaders) checked(refuses(fn,{...tree,alula_version:label}),'unknown_format_loaded',
        fn.name+' accepted '+name+' relabelled '+JSON.stringify(label))
    }
  }
  need(isDeepStrictEqual(start('Todo','Start'),{phase:{$variant:'Phase',name:'Todo'},input_event:{$variant:'InputEvent',name:'Start'}}),
    'start_shape',JSON.stringify(start('Todo','Start')))
  report.refusals={unknownLabels:Object.keys(relabelled),flags:true}

  // Native scenarios run on the generated trees, decisions beside the SDK.
  const native=join(work,'native')
  mkdirSync(native)
  const scenarios=[
    ['move','test/native-session/fixtures/move',['cancel','empty','lifecycle','other-state','unicode']],
    ['note','test/native-session/fixtures/note',['empty-note','self-loop']],
    ['choose','test/admission/fixtures-038',['empty-available','empty-full','waiting-full','waiting-available']]
  ]
  let expected=0
  for (const [name,folder,tests] of scenarios) {
    cpSync(join(work,name+'.alula.json'),join(native,name+'.alula.json'))
    for (const test of tests) { cpSync(join(root,folder,test+'.alula.test.json'),join(native,test+'.alula.test.json')); expected++ }
  }
  const suite=run(['test',native,'-v'])
  const lines=suite.stdout.trim().split(/\r?\n/)
  checked(suite.status===0,'native_tests_failed',(suite.stderr+suite.stdout).trim().slice(-4000))
  checked(lines.at(-1)===expected+' of '+expected+' tests passed'&&lines.filter(l => l.startsWith('ok ')).length===expected,
    'native_count',lines.at(-1))
  report.native={tests:expected,summary:lines.at(-1)}
  const {pairs}=JSON.parse(read('test/data/kanban-matrix.json'))
  const ends={Todo:'Queue',InProgress:'Work',Done:'Finish',Deny:'Reject'}
  let decisions=0
  for (const name of ['task','mixed','mirror']) {
    const tree=byName[name].tree,decide=loadDecision(tree),machine=join(work,name+'.alula.json'),test=join(work,'pair.alula.test.json')
    for (const {phase,event,decision} of pairs) {
      const input=start(phase,event),answer={$variant:'Decision',name:decision}
      need(isDeepStrictEqual(load(tree)(input),answer)&&isDeepStrictEqual(decide({phase,input_event:event}),answer),
        'decision_differs',name+' '+phase+' '+event)
      writeFileSync(test,JSON.stringify({kind:'test',machine:'Task',name:phase+' '+event,start_at:1000,steps:[
        {do:'feed',event:{kind:'start',input},expect:{state:ends[decision],outcome:'answer:'+JSON.stringify(answer),open:[],sent:[]}}]}))
      const r=run(['run',machine,test],work)
      checked(r.status===0&&r.stdout.trim()==='ok','native_decision_differs',
        name+' '+phase+' '+event+': '+(r.stderr+r.stdout).trim().slice(-800))
      decisions++
    }
    // The same run with a wrong expectation must differ: a run that cannot
    // fail proves nothing about the executable behind it.
    writeFileSync(test,JSON.stringify({kind:'test',machine:'Task',name:'wrong',start_at:1000,steps:[
      {do:'feed',event:{kind:'start',input:start('Todo','Start')},expect:{state:'Finish',outcome:'answer:wrong',open:[],sent:[]}}]}))
    const wrong=run(['run',machine,test],work)
    checked(wrong.status===1&&wrong.stdout.trim()!=='ok','run_cannot_fail',name+': '+(wrong.stderr+wrong.stdout).trim().slice(-800))
  }
  const choose=loadDecision(byName.choose.tree)
  for (const name of ['empty-available','empty-full','waiting-full','waiting-available']) {
    const {event,expect}=JSON.parse(read('test/admission/fixtures-038/'+name+'.alula.test.json')).steps[0]
    const {backlog,capacity}=event.input
    need('answer:'+JSON.stringify(choose({backlog:backlog.name,capacity:capacity.name}))===expect.outcome,
      'admission_differs',name)
    decisions++
  }
  checked(refuses(choose,{backlog:'Waiting'}),'admission_input_accepted','decide({backlog})')
  report.decisions={kanban:pairs.length*3,admission:4,wrongExpectations:3,checked:decisions}

  // A pending record crosses the retained and the generated tree in both directions.
  const crossed=[]
  for (const [name,signal,value] of [['move','drop','карточка 🪁'],['note','edit','']]) {
    const old=loadSession(JSON.parse(read(byName[name].retained))),fresh=loadSession(byName[name].tree)
    const run0=old.create()
    run0.feed(signal,value)
    if (name==='note') run0.feed('send')
    const saved=JSON.parse(JSON.stringify(run0.checkpoint()))
    const upgraded=fresh.resume(saved)
    checked(isDeepStrictEqual(upgraded.snapshot(),run0.snapshot()),'resume_differs',name)
    const done=upgraded.transition('confirm')
    checked(done.status==='applied'&&done.snapshot.answer===value,'confirm_differs',name+' '+JSON.stringify(done))
    const again=old.resume(JSON.parse(JSON.stringify(upgraded.checkpoint()))).transition('confirm')
    checked(again.status==='ignored','duplicate_effect',name+' '+JSON.stringify(again))
    const edited=JSON.parse(read(byName[name].retained))
    edited.title='Edited'
    checked(refuses(factory => factory.resume(saved),loadSession(edited)),'foreign_checkpoint_accepted',name)
    crossed.push(name)
  }
  report.sessions={crossed,ignoredRepeat:true}

  // The compiler refuses a broken source and an unknown command.
  const broken=join(work,'broken.alula.md')
  writeFileSync(broken,'# Машина: Broken\n\n- machine: Broken\n- alula_version: '+format+'\n|лишняя строка\n')
  const bad=run(['compile','broken.alula.md','-o','broken.alula.json','--force'],work)
  checked(bad.status===1,'broken_source_accepted',(bad.stderr+bad.stdout).trim().slice(-800))
  const nonsense=run(['nonsense'])
  checked(nonsense.status===2,'unknown_command_accepted',(nonsense.stderr+nonsense.stdout).trim().slice(-800))
  // A source of a version the executable does not read is refused without a tree.
  writeFileSync(join(work,'header.alula.md'),read('fixtures/move/move.alula.md','utf8').replace(/alula_version: [^\n]+/,'alula_version: 0.99'))
  const header=run(['compile','header.alula.md','-o','header.alula.json','--force'],work)
  checked(header.status===1&&!existsSync(join(work,'header.alula.json')),'unknown_source_accepted',
    (header.stderr+header.stdout).trim().slice(-800))
  Object.assign(report.refusals,{unknownSource:true,brokenSource:true,unknownCommand:true})
  report.checks=pass
  report.ok=true
} catch (error) {
  report.ok=false
  report.reason={code:error instanceof Refusal ? error.code : 'internal',detail:String(error.detail ?? error.stack ?? error).slice(0,4000)}
  report.checks=pass
  process.exitCode=1
} finally {
  if (work) rmSync(work,{recursive:true,force:true})
  console.log(JSON.stringify(report,null,2))
}
