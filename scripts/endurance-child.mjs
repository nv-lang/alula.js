// Host process for verify-endurance. One step runs in one process. The
// journal is the ledger of committed host writes; the completed checkpoint
// is written only after the ledger line is durable.
import {closeSync, openSync, readFileSync, writeFileSync, writeSync, fsyncSync} from 'node:fs'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const say = value => process.stdout.write(JSON.stringify(value) + '\n')
// Wait for the parent. It either ends stdin or kills this process.
const hold = () => new Promise(resolve => {
  process.stdin.resume()
  process.stdin.on('end', resolve)
})
const [dir, treeFile, foreignFile, journal, saved, out, id, step, mode] = process.argv.slice(2)

function commit(answer) {
  const fd = openSync(journal, 'a')
  try {
    writeSync(fd, JSON.stringify({id, answer, pid: process.pid}) + '\n')
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

try {
  const require = createRequire(join(dir, 'package.json'))
  const {loadSession} = await import(pathToFileURL(require.resolve('alula/session')).href)
  const factory = loadSession(JSON.parse(readFileSync(treeFile, 'utf8')))
  if (step === 'open') {
    const run = factory.create()
    run.transition('drop', 'card')
    writeFileSync(out, JSON.stringify(run.checkpoint()))
    say({step: 'saved', pid: process.pid})
    await hold()
  } else if (step === 'commit') {
    // The pending record still selects the confirm row. This process
    // is killed after the durable write and before any checkpoint.
    const run = factory.resume(JSON.parse(readFileSync(saved, 'utf8')))
    const result = run.transition('confirm')
    if (result.status !== 'applied') throw new Error('confirm returned ' + result.status)
    commit(result.snapshot.answer)
    say({step: 'effect', pid: process.pid})
    await hold()
  } else {
    const run = factory.resume(JSON.parse(readFileSync(saved, 'utf8')))
    const result = run.transition('confirm')
    if (result.status !== (step === 'replay' ? 'ignored' : 'applied')) {
      throw new Error('confirm returned ' + result.status)
    }
    const committed = readFileSync(journal, 'utf8').split('\n').filter(Boolean)
      .map(line => JSON.parse(line)).filter(line => line.id === id).length
    // Only the ledger tells whether this operation already reached the
    // host. A retry that ignores it is the injected fault.
    const dedup = mode !== '--no-dedup'
    const skipped = dedup && committed > 0
    if (result.status === 'applied' && !skipped) commit(result.snapshot.answer)
    const foreign = loadSession(JSON.parse(readFileSync(foreignFile, 'utf8')))
    const point = JSON.parse(readFileSync(saved, 'utf8'))
    let refused = 0
    for (const attempt of [() => foreign.resume(point),
      () => factory.resume({...point, state: 'Missing'}),
      () => factory.resume({...point, profile: 'alula/session/0'})]) {
      try { attempt() } catch (error) { if (!(error instanceof TypeError)) throw error; refused++ }
    }
    if (step !== 'replay') writeFileSync(out, JSON.stringify(run.checkpoint()))
    say({step: 'done', status: result.status, answer: result.snapshot.answer, skipped, refused,
      pid: process.pid})
  }
} catch (error) {
  say({step: 'failed', error: String(error?.stack ?? error)})
  process.exitCode = 7
}
