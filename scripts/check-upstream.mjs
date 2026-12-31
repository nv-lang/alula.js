// Exercise the actual CLI with offline Git fixtures, including peeled refs.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import tags from './alula-tags.json' with {type:'json'}

const dir = mkdtempSync(join(tmpdir(), 'Alula refs '))
const probe = fileURLToPath(new URL('./verify-upstream.mjs', import.meta.url))
const sha = 'a'.repeat(40)
const row = (tag, id=sha) => id+'\trefs/tags/'+tag
const refs = Object.entries(tags).map(([tag,id]) => row(tag,id))
const base = refs.filter(ref => !ref.endsWith('/v0.38.0'))
const lines = [...base, row('v0.38.0'), row('v0.38.0^{}',tags['v0.38.0'])]
const checked = []
function check(name, data, reason) {
  const file = join(dir,'refs')
  writeFileSync(file, data.join('\r\n')+'\r\n')
  const result = spawnSync(process.execPath,[probe,file],{encoding:'utf8',timeout:10000})
  const report = JSON.parse(result.stdout)
  assert.equal(result.status, reason ? 1 : 0, name)
  assert.equal(report.ok, !reason, name)
  if (reason instanceof RegExp) assert.match(report.error, reason)
  else assert.deepEqual(report.changes.map(c=>c.reason), reason ? [reason] : [])
  checked.push(name)
}
try {
  check('lightweight', refs)
  check('annotated', [...lines].reverse())
  const older = lines.filter(ref=>!ref.endsWith('/v0.39.0'))
  check('published-039',[...older,row('v0.39.0'),row('v0.39.0^{}',tags['v0.39.0'])])
  check('moved-039',[...older,row('v0.39.0')],'moved')
  check('missing-039',older,'missing')
  check('next-minor',[...lines,row('v0.40.0')],'new')
  check('patch', [...lines,row('v0.38.1')], 'new')
  check('preview', [...lines,row('v0.39.0-rc.1')], 'new')
  check('major', [...lines,row('v1.0.0')], 'new')
  check('retargeted', [...lines.slice(0,-1),row('v0.38.0^{}')], 'moved')
  check('deleted', lines.slice(1), 'missing')
  check('duplicate', [...lines,lines[0]], /Duplicate/)
  check('orphan', [...lines,row('v0.40.0^{}')], /Orphan/)
  check('truncated', [...lines, 'bad'], /Malformed/)
  console.log(JSON.stringify({ok:true,checked}))
} finally {
  rmSync(dir,{recursive:true,force:true})
}
