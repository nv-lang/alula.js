// Resolve public entry points from a real consumer, never the source checkout
// or a package inherited from a parent directory.
import assert from 'node:assert/strict'
import {readFileSync, realpathSync} from 'node:fs'
import {createRequire} from 'node:module'
import {join, sep} from 'node:path'
import {pathToFileURL} from 'node:url'

export async function installedSDK(directory) {
  const root = realpathSync(directory)
  const pkg = join(root, 'node_modules', 'alula')
  const require = createRequire(join(root, 'package.json'))
  const {name, version} = JSON.parse(readFileSync(join(pkg, 'package.json')))
  assert.equal(name, 'alula')
  async function entry(specifier) {
    const file = realpathSync(require.resolve(specifier))
    assert.ok(file.startsWith(pkg + sep), specifier + ' resolved outside installed SDK')
    return import(pathToFileURL(file))
  }
  const {load, loadDecision, start} = await entry('alula')
  const {loadSession} = await entry('alula/session')
  const {assertContract} = await entry('alula/contract')
  return {version, load, loadDecision, start, loadSession, assertContract}
}

// Older baseline packages intentionally have no local profile.
export async function installedLocal(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/local'))
  assert.equal(file,join(root,'node_modules/alula/src/local.mjs'))
  return import(pathToFileURL(file))
}

export async function installedOperation(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/operation'))
  assert.equal(file,join(root,'node_modules/alula/src/operation.mjs'))
  return import(pathToFileURL(file))
}

export async function installedChat(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/chat'))
  assert.equal(file,join(root,'node_modules/alula/src/chat.mjs'))
  return import(pathToFileURL(file))
}

export async function installedAdmission(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/admission'))
  assert.equal(file,join(root,'node_modules/alula/src/admission.mjs'))
  return import(pathToFileURL(file))
}

export async function installedEcho(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/echo'))
  assert.equal(file,join(root,'node_modules/alula/src/echo.mjs'))
  return import(pathToFileURL(file))
}

export async function installedVariants(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/variants'))
  assert.equal(file,join(root,'node_modules/alula/src/variants.mjs'))
  return import(pathToFileURL(file))
}

export async function installedRetry(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/retry'))
  assert.equal(file,join(root,'node_modules/alula/src/retry.mjs'))
  return import(pathToFileURL(file))
}
export async function installedKeeper(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/keeper'))
  assert.equal(file,join(root,'node_modules/alula/src/keeper.mjs'))
  return import(pathToFileURL(file))
}
export async function installedVerdict(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/verdict'))
  assert.equal(file,join(root,'node_modules/alula/src/verdict.mjs'))
  return import(pathToFileURL(file))
}
export async function installedLenses(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/lenses'))
  assert.equal(file,join(root,'node_modules/alula/src/lenses.mjs'))
  return import(pathToFileURL(file))
}
export async function installedGate(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/gate'))
  assert.equal(file,join(root,'node_modules/alula/src/gate.mjs'))
  return import(pathToFileURL(file))
}
export async function installedPausable(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/pausable'))
  assert.equal(file,join(root,'node_modules/alula/src/pausable.mjs'))
  return import(pathToFileURL(file))
}
export async function installedNested(directory) {
  const root = realpathSync(directory)
  const file = realpathSync(createRequire(join(root,'package.json')).resolve('alula/nested'))
  assert.equal(file,join(root,'node_modules/alula/src/nested.mjs'))
  return import(pathToFileURL(file))
}
