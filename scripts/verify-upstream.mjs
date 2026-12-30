// Read refs only. Never fetch objects, install a release or change a pin.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import known from './alula-tags.json' with {type:'json'}

const repo = 'https://github.com/nv-lang/nova-alula.git'
const [snapshot, ...extra] = process.argv.slice(2)
try {
  assert.equal(extra.length, 0, 'Expected at most one saved git ls-remote --tags file')
  const raw = snapshot ? readFileSync(snapshot) :
    execFileSync('git', ['ls-remote', '--tags', repo], {timeout: 30000, env: {...process.env, GIT_TERMINAL_PROMPT:'0'}})
  if (process.env.ALULA_RECORD_TAGS)
    writeFileSync(process.env.ALULA_RECORD_TAGS, raw, {flag:'wx'})
  const direct = new Map(), peeled = new Map()
  for (const line of raw.toString().trimEnd().split(/\r?\n/)) {
    const match = /^([0-9a-f]{40})\trefs\/tags\/([^\s^]+)(\^\{\})?$/.exec(line)
    assert.ok(match, 'Malformed tag record')
    const [, sha, tag, suffix] = match
    const version = /^v(\d+)\.(\d+)\.\d+(?:[-+].+)?$/.exec(tag)
    if (!version || (+version[1] === 0 && +version[2] < 34)) continue
    const refs = suffix ? peeled : direct
    assert.ok(!refs.has(tag), 'Duplicate ref for ' + tag)
    refs.set(tag, sha)
  }
  for (const tag of peeled.keys()) assert.ok(direct.has(tag), 'Orphan peeled ref for ' + tag)
  const changes = []
  for (const tag of new Set([...Object.keys(known), ...direct.keys()])) {
    const expected = known[tag] ?? null
    const actual = peeled.get(tag) ?? direct.get(tag) ?? null
    if (expected !== actual) changes.push({tag, expected, actual,
      reason: !actual ? 'missing' : !expected ? 'new' : 'moved'})
  }
  const ok = changes.length === 0
  console.log(JSON.stringify({ok, repo, input: snapshot ?? 'live', checked: direct.size,
    sha256: createHash('sha256').update(raw).digest('hex'), changes}))
  if (!ok) process.exitCode = 1
} catch (error) {
  console.log(JSON.stringify({ok:false, repo, error:error.message}))
  process.exitCode = 1
}
