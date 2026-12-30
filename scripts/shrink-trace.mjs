// Reduce a failing trace to a trace where every remaining command is needed.
// `reproduces(commands)` receives a fresh array and returns true only when the
// candidate shows the original discrepancy, as a boolean or a promise of one.
// The caller owns that identity: a candidate with any other failure is false.
// Deletions go in fixed order, so the same trace and predicate give the same result.
export async function reduceTrace(commands, reproduces) {
  if (!Array.isArray(commands)) throw new TypeError('commands must be an array')
  const keeps = async candidate => {
    const verdict = await reproduces(candidate)
    if (typeof verdict !== 'boolean') throw new TypeError('reproduces must return a boolean')
    return verdict
  }
  let kept = commands.slice()
  if (!await keeps(kept)) throw new Error('Trace does not reproduce')
  // Delete coarse blocks first. A successful single deletion can make an
  // earlier command redundant, so restart the final pass after each success.
  for (let size = Math.max(1, Math.floor(kept.length/2)); size; size = Math.floor(size/2)) {
    for (let start=0; start<kept.length;) {
      const candidate = kept.toSpliced(start,size)
      if (await keeps(candidate)) {
        kept = candidate
        if (size === 1) start = 0
      } else start += size
    }
  }
  return kept
}
