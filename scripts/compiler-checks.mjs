import {corpus} from './compiler-corpus.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')

// Diagnose changes before the strict checks stop on the first incompatibility.
export function verifyCompiler(check, app, compiler, identity, label = '') {
  let digestOfCases
  for (const stage of ['assess', 'probe', 'diff']) {
    const result = check(label + stage, '--expose-gc', 'scripts/verify-' + stage + '.mjs', app, compiler)
    assert.equal(result.ok, true)
    if (stage === 'assess') {
      assert.equal(result.cli.sha256, identity.sha256)
      assert.deepEqual(result.trees.map(t=>t.name), corpus.map(t=>t.name))
      assert.ok(result.trees.every(t=>t.bytesEqual && t.mismatch.length===0))
      assert.equal(result.controls.length, 8)
      assert.ok(result.controls.every(t=>t.detected))
    } else if (stage === 'probe') {
      assert.equal(result.cli.sha256, identity.sha256)
      assert.equal(result.trees.length, 7)
      assert.equal(result.decisions.kanban, 36)
    } else {
      assert.equal(result.scenarios, 2400)
      assert.equal(result.refused, 160)
      assert.ok(result.distinctSignalSequences >= 2000)
      assert.match(result.digest, /^[0-9a-f]{64}$/)
      digestOfCases = result.digest
    }
    assert.equal(digest(readFileSync(compiler)), identity.sha256, 'CLI changed during verification')
  }
  return digestOfCases
}
