// Restore a damaged journal prefix into a different file. Never fall back
// to the longest readable prefix. The head is pinned outside the store.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installedSDK} from './installed-sdk.mjs'

const seal=bytes=>createHash('sha256').update(bytes).digest('hex')
const lines=rows=>rows.join('\n')+'\n'

// Verify sequence and predecessor links over the original serialized rows.
function chain(rows,pin) {
  assert.equal(rows.length,pin.revision,'missing tail')
  let link=null
  const records=rows.map((row,i)=>{
    const record=JSON.parse(row)
    assert.equal(record.seq,i+1,'gap')
    assert.equal(record.prev,link,'broken link')
    link=seal(row)
    return record
  })
  assert.equal(link,pin.head,'wrong head')
  return records
}

function scenario(writer,reader,name) {
  const tree=JSON.parse(readFileSync('test/native-session/fixtures/038/'+name+'.json'))
  const inputs=name==='move'?[['drop','A'],['cancel'],['drop','B'],['confirm']]
    :[['edit','A'],['send'],['cancel'],['edit','B'],['send'],['confirm']]
  const live=writer.loadSession(tree).create()
  let prev=null
  const rows=inputs.map((input,i)=>{
    assert.equal(live.transition(...input).status,'applied')
    const row=JSON.stringify({seq:i+1,prev,input,checkpoint:live.checkpoint()})
    prev=seal(row)
    return row
  })
  const backup=lines(rows.slice(0,2))
  const pin={head:prev,revision:rows.length,backup:seal(backup),count:2}
  const dir=mkdtempSync(join(tmpdir(),'Alula prefix '))
  const original=join(dir,'journal'),saved=join(dir,'backup'),output=join(dir,'restored')
  const read=file=>readFileSync(file,'utf8')
  function recover() {
    const prefix=read(saved)
    assert.equal(seal(prefix),pin.backup,'wrong backup')
    const raw=read(original)
    assert.ok(raw.endsWith('\n'),'torn record')
    const rows=[...prefix.trimEnd().split('\n'),...raw.slice(0,-1).split('\n').slice(pin.count)]
    const records=chain(rows,pin)
    const factory=reader.loadSession(tree)
    const session=factory.resume(records[pin.count-1].checkpoint)
    for(const row of records.slice(pin.count)) {
      assert.equal(session.transition(...row.input).status,'applied')
      assert.deepEqual(session.checkpoint(),row.checkpoint)
    }
    assert.equal(session.snapshot().answer,'B')
    writeFileSync(output,lines(rows),{flag:'wx'})
  }
  try {
    const damaged=rows.with(0,'{bad')
    const faults=[
      [backup,lines(damaged.slice(0,-1)),/missing tail/],
      [backup,lines(damaged).slice(0,-4),/torn record/],
      [backup+' ',lines(damaged),/wrong backup/],
      [backup,lines(damaged.with(2,rows[1])),/gap/],
      [backup,lines(damaged.with(2,rows[2]+' ')),/broken link/],
      [backup,lines(damaged.with(-1,rows.at(-1)+' ')),/wrong head/]
    ]
    for(const [copy,raw,reason] of faults) {
      writeFileSync(saved,copy)
      writeFileSync(original,raw)
      assert.throws(recover,reason)
      assert.ok(!existsSync(output))
      assert.equal(read(original),raw)
      assert.equal(read(saved),copy)
    }
    writeFileSync(original,lines(damaged))
    recover()
    assert.equal(read(original),lines(damaged))
    assert.equal(read(saved),backup)
    assert.equal(read(output),lines(rows))
    return {name,pin,refusals:faults.length,identical:true}
  } finally {rmSync(dir,{recursive:true,force:true})}
}

try {
  const [a,b]=await Promise.all(process.argv.slice(2).map(installedSDK))
  const scenarios=['move','note'].flatMap(name=>[
    {direction:'upgrade',...scenario(a,b,name)},
    {direction:'rollback',...scenario(b,a,name)}
  ])
  console.log(JSON.stringify({ok:true,scenarios}))
} catch(error) {
  console.log(JSON.stringify({ok:false,error:error.stack}))
  process.exitCode=1
}
