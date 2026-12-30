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
  // Remove blocks, halving their size until single commands. After a removal the
  // next block slides into the same place. A single removal starts over, because
  // a predicate need not be monotonic: a deleted command can free an earlier one.
  // The last pass tries every single command and removes nothing, which is the
  // proof of 1-minimality. The trace is never emptied.
  for (let size = Math.max(1, kept.length >> 1); ; size >>= 1) {
    let start = 0
    while (start < kept.length) {
      const end = Math.min(kept.length, start + size)
      if (start > 0 || end < kept.length) {
        const candidate = kept.slice(0, start).concat(kept.slice(end))
        if (await keeps(candidate)) {
          kept = candidate
          if (size === 1 && start > 0) start = 0
          continue
        }
      }
      start = end
    }
    if (size === 1) break
  }
  return kept
}
