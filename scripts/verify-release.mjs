// Run from a clean Git checkout. Only a successful run writes release.json.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const npm = process.env.npm_execpath
const [previous, destination, ...extra] = process.argv.slice(2)
assert.ok(previous && destination && !extra.length, 'npm run verify:release -- PREVIOUS.tgz NEW_REPORT_DIR')
assert.ok(npm && basename(npm) === 'npm-cli.js', 'Run through npm')
assert.equal(process.versions.node.split('.')[0], '24')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const pin = JSON.parse(readFileSync(join(root, 'scripts/release-baseline.json')))
const oldBytes = readFileSync(previous)
assert.equal(digest(oldBytes), pin.sha256, 'Previous archive differs from the accepted release')
const env = {...process.env}
for (const key of ['PLAYWRIGHT_ROOT', 'ALULA_CLI', 'ALULA_CLI_035', 'ALULA_CLI_036', 'ALULA_CLI_037', 'ALULA_CLI_038']) {
  assert.ok(env[key], key + ' is required')
  env[key] = realpathSync(env[key])
}
delete env.ALULA_RECORD_TAGS
const legacyBytes = env.ALULA_LEGACY_ARCHIVE ? readFileSync(env.ALULA_LEGACY_ARCHIVE) : null
if (legacyBytes) assert.equal(digest(legacyBytes), pin.legacy.sha256, 'Unexpected legacy SDK archive')
const preview = env.ALULA_CLI_CANDIDATE ? realpathSync(env.ALULA_CLI_CANDIDATE) : null
const tagsFile = env.ALULA_TAGS_FILE ? realpathSync(env.ALULA_TAGS_FILE) : null
const playwright = JSON.parse(readFileSync(join(env.PLAYWRIGHT_ROOT, 'node_modules/playwright/package.json')))
assert.equal(playwright.version, pin.playwright, 'Use the pinned Playwright toolchain')

function run(cwd, command, args, options = {}) {
  const {log, ...settings} = options
  const result = spawnSync(command, args, {cwd, env, timeout: 240000, maxBuffer: 16 * 1024 ** 2, ...settings})
  if (log && result.stdout) writeFileSync(join(output, log), result.stdout)
  if (result.status===1 && ['diff.json','candidate-diff.json'].includes(log) && result.stdout?.length) {
    const {reduction} = JSON.parse(result.stdout)
    if (reduction?.oneMinimal) save(log.replace('.json','.minimal.alula.test.json'),reduction.scenario)
  }
  if (log === 'browsers.json' && result.stdout?.length) {
    const {browsers} = JSON.parse(result.stdout)
    for (const name of ['chromium', 'firefox', 'webkit'])
      save(name + '.json', browsers[name] ?? {ok: false, error: 'Missing result'})
  }
  if (result.stderr?.length) process.stderr.write(result.stderr)
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(args.join(' ') + ' failed\n' + String(result.stdout).slice(-4000))
  return result.stdout
}
const git = (...args) => run(root, 'git', args).toString().trim()
assert.equal(git('status', '--porcelain'), '', 'Release checks require a clean checkout')
const commit = git('rev-parse', 'HEAD')
const output = resolve(destination)
mkdirSync(output)
const save = (name, data) => writeFileSync(join(output, name), JSON.stringify(data, null, 2) + '\n')
const space = mkdtempSync(join(tmpdir(), 'alula release '))
const source = join(space, 'source')
const node = (cwd, ...args) => run(cwd, process.execPath, args).toString()
function check(name, ...args) {
  console.error('Checking ' + name)
  const raw = run(source, process.execPath, args, {log: name + '.json'})
  const result = JSON.parse(raw)
  return result
}
function install(role, file) {
  const app = join(space, role)
  mkdirSync(app)
  writeFileSync(join(app, 'package.json'), '{"private":true,"type":"module"}')
  node(app, npm, 'install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
    '--no-save', '--package-lock=false', file)
  return app
}

try {
  mkdirSync(source)
  run(source, 'tar', ['-xf', '-'], {input: run(root, 'git', ['archive', '--format=tar', commit])})
  assert.equal(check('tag-controls', 'scripts/check-upstream.mjs').ok, true)
  env.ALULA_RECORD_TAGS = join(output, 'upstream.tags')
  const upstream = check('upstream', 'scripts/verify-upstream.mjs', ...(tagsFile ? [tagsFile] : []))
  delete env.ALULA_RECORD_TAGS
  assert.equal(upstream.ok, true)
  const old = join(space, 'previous.tgz')
  writeFileSync(old, oldBytes)
  const cli = Object.fromEntries(Object.keys(env).filter(k => /^ALULA_CLI(_03[5-8])?$/.test(k))
    .map(k => [k, {version: run(source, env[k], ['version']).toString().trim(), sha256: digest(readFileSync(env[k]))}]))
  if (preview) cli.ALULA_CLI_CANDIDATE = {
    version: run(source, preview, ['version']).toString().trim(), sha256: digest(readFileSync(preview))
  }
  console.error('Checking source tests')
  const tests = run(source, process.execPath, ['--test', '--test-reporter=tap'], {log: 'source.tap'}).toString()
  for (const key of ['fail', 'skipped', 'cancelled', 'todo'])
    assert.match(tests, new RegExp('^# ' + key + ' 0\\r?$', 'm'))
  const passed = Number(tests.match(/^# pass (\d+)/m)?.[1])
  assert.ok(passed > 0)
  const pkg = check('package', 'scripts/verify-package.mjs')
  const [packed] = JSON.parse(node(source, npm, 'pack', '--json', '--offline', '--ignore-scripts',
    '--pack-destination', output))
  const candidate = join(output, basename(packed.filename))
  assert.equal(digest(readFileSync(candidate)), pkg.sha256, 'Delivered archive differs from the tested package')
  const provenance = {legacy: legacyBytes ? pin.legacy : null, previous: {commit: pin.commit, sha256: pin.sha256},
    upstream, candidate: {commit, sha256: pkg.sha256}, node: process.version, npm: node(root, npm, '-v').trim(),
    playwright: playwright.version, hostValidationFlag: env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS ?? null, cli}
  save('inputs.json', provenance)
  const priorApp = install('prior', old)
  const app = install('current', candidate)
  function verifyCompiler(label, compiler, identity) {
    let digestOfCases
    for (const stage of ['probe', 'diff']) {
      const result = check(label + stage, '--expose-gc', 'scripts/verify-' + stage + '.mjs', app, compiler)
      assert.equal(result.ok, true)
      if (stage === 'probe') {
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
  const cases = verifyCompiler('', env.ALULA_CLI_038, cli.ALULA_CLI_038)
  if (preview) assert.equal(verifyCompiler('candidate-', preview, cli.ALULA_CLI_CANDIDATE), cases)
  const endurance = check('endurance', '--expose-gc', 'scripts/verify-endurance.mjs', app)
  assert.equal(endurance.ok, true)
  assert.ok(endurance.transitions >= 2000000)
  assert.equal(endurance.leakControl.detected, true)
  assert.equal(endurance.interruption.duplicateWriteDetected, true)
  assert.equal(check('reduction', 'scripts/check-reduction.mjs', app, env.ALULA_CLI_038).ok,true)
  const checks = {}
  for (const stage of ['shrink','overlap','race']) {
    const result = check(stage, 'scripts/verify-' + stage + '.mjs', priorApp, app)
    assert.equal(result.ok, true, stage)
    checks[stage] = result
  }
  assert.equal(checks.shrink.traces.length,12)
  assert.equal(checks.overlap.exchanges.length,16)
  assert.equal(checks.overlap.parallel,64)
  assert.equal(checks.race.scenarios.length,6)
  assert.deepEqual(checks.race.controls.map(c=>c.name).sort(),['broken-cas','split-effect','stale-overwrite'])
  assert.ok(checks.race.controls.every(c=>c.detected))
  if (legacyBytes) {
    const file = join(space, 'legacy.tgz')
    writeFileSync(file, legacyBytes)
    const legacy = install('legacy', file)
    const overlap = check('legacy-overlap', 'scripts/verify-overlap.mjs', legacy, app, '--legacy')
    assert.equal(overlap.ok, true)
    assert.equal(overlap.exchanges.length,8)
    assert.deepEqual(overlap.unsupported.sort(),['move-0.37','move-0.38','note-0.37','note-0.38'])
  }
  const rollback = check('rollback', 'scripts/verify-rollback.mjs', priorApp, app)
  assert.equal(rollback.ok, true)
  env.ALULA_PACKAGE_ROOT = join(app, 'node_modules/alula')
  const browsers = check('browsers', 'scripts/verify-browsers.mjs')
  for (const name of ['chromium', 'firefox', 'webkit']) {
    assert.equal(browsers.browsers[name]?.ok, true, name)
  }
  assert.equal(browsers.ok, true)
  const performance = check('performance', '--expose-gc', 'scripts/verify-performance.mjs', priorApp, app)
  assert.equal(performance.ok, true)
  assert.equal(digest(readFileSync(candidate)), pkg.sha256)
  const report = {...provenance, cases, transitions:endurance.transitions, sourceTests: passed, installedTests: pkg.tests}
  save('release.json', report)
  console.log(JSON.stringify(report))
} finally {
  rmSync(space, {recursive: true, force: true})
}
