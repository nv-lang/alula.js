// Inputs are the pinned or freshly packed SDK archives used by the runner.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

export function checkInstallation(app, archive) {
  const temp = mkdtempSync(join(tmpdir(), 'Alula package comparison '))
  let files = 0
  function compare(source, target) {
    const stat = lstatSync(source)
    const actual = lstatSync(target)
    if (stat.isDirectory()) {
      assert.ok(actual.isDirectory(), target)
      const entries = readdirSync(source).sort()
      assert.deepEqual(readdirSync(target).sort(), entries, target)
      for (const entry of entries) compare(join(source,entry), join(target,entry))
    } else {
      assert.ok(stat.isFile() && actual.isFile(), target)
      assert.ok(readFileSync(source).equals(readFileSync(target)), 'Installed bytes differ at ' + target)
      files++
    }
  }
  try {
    execFileSync('tar', ['-xzf', archive, '-C', temp])
    compare(join(temp,'package'), join(app,'node_modules','alula'))
    assert.ok(files > 0)
    return files
  } finally {
    rmSync(temp,{recursive:true,force:true})
  }
}
