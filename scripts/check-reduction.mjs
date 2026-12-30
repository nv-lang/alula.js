// End-to-end control. Break only a disposable copy of the public session export.
// A shorter, different failure (row 98) must not replace the target (row 99).
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const [consumer,cli] = process.argv.slice(2)
const dir = mkdtempSync(join(tmpdir(),'Alula reduction '))
try {
  const pkg = join(dir,'node_modules/alula')
  cpSync(join(consumer,'node_modules/alula'),pkg,{recursive:true})
  const file = join(pkg,'package.json')
  const manifest = JSON.parse(readFileSync(file))
  const original = manifest.exports['./session']
  manifest.exports['./session'] = './control.mjs'
  writeFileSync(file, JSON.stringify(manifest))
  writeFileSync(join(pkg,'control.mjs'), `
    import {loadSession as load} from ${JSON.stringify(original)}
    function wrap(run) {
      return {...run, transition(...args) {
        const result = run.transition(...args)
        if (result.from === 'Review' && args[0] === 'confirm')
          return {...result, row: result.snapshot.answer ? 99 : 98}
        return result
      }}
    }
    export function loadSession(tree) {
      const f = load(tree)
      return {...f, create:()=>wrap(f.create()), resume:p=>wrap(f.resume(p))}
    }
  `)
  const diff = fileURLToPath(new URL('./verify-diff.mjs',import.meta.url))
  const result = spawnSync(process.execPath,[diff,dir,cli,'1592598566','2'],{encoding:'utf8',timeout:30000})
  assert.equal(result.status,1,result.stderr)
  const {ok,reduction,reductionError} = JSON.parse(result.stdout)
  assert.equal(ok,false)
  assert.ok(reduction?.oneMinimal,reductionError ?? result.stdout)
  assert.deepEqual(reduction.signature.actual,['Review',99,'applied'])
  assert.deepEqual(reduction.signature.expected,['Review',1,'applied'])
  assert.ok(reduction.originalCommands > reduction.remainingCommands)
  assert.deepEqual(reduction.scenario.steps.slice(1).map(s=>s.event.name),['edit','send','confirm'])
  // The shortened case remains legal on the unmodified native machine.
  const path = join(dir,'case.alula.test.json')
  writeFileSync(path,JSON.stringify(reduction.scenario))
  const tree = fileURLToPath(new URL('../test/native-session/fixtures/note/note.alula.json',import.meta.url))
  const native = spawnSync(cli,['run',tree,path],{encoding:'utf8',timeout:10000})
  assert.equal(native.status,0,native.stderr+native.stdout)
  assert.equal(native.stdout.trim(),'ok')
  console.log(JSON.stringify({ok:true,reduction}))
} finally {
  rmSync(dir,{recursive:true,force:true})
}
