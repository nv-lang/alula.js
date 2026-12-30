// One long-lived consumer process for verify-overlap. It owns exactly one
// installed SDK and answers the host over IPC. It executes the records the
// host selects and never decides which record is current.
import {installedSDK} from './installed-sdk.mjs'

const [directory] = process.argv.slice(2)
const sdk = await installedSDK(directory)
const factories = new Map()
const say = value => process.send(value)

// Answer on a later turn so that several requests can wait in one process.
process.on('message', message => setImmediate(() => {
  const {id, op} = message
  try {
    if (op === 'stop') {
      process.exit(0)
    } else if (op === 'load') {
      const factory = sdk.loadSession(message.tree)
      factories.set(message.key, factory)
      say({id, ok: true, value: factory.describe()})
    } else if (op === 'step') {
      let factory = factories.get(message.key)
      if (message.revision) factory = sdk.loadSession({...message.tree, revision: message.tree.revision + 1})
      if (!factory) throw new TypeError('unknown tree ' + message.key)
      const run = message.checkpoint ? factory.resume(message.checkpoint) : factory.create()
      const result = message.signal ? run.transition(message.signal, message.input) : null
      say({id, ok: true, value: {status: result?.status ?? null, from: result?.from ?? null,
        snapshot: run.snapshot(), checkpoint: run.checkpoint()}})
    } else {
      throw new TypeError('unknown op ' + op)
    }
  } catch (error) {
    say({id, ok: false, error: {name: error.name, message: error.message}})
  }
}))
process.on('disconnect', () => process.exit(0))
