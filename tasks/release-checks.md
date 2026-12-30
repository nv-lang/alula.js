# Release checks for Alula.js

Base: `731235ff482b176968b6008f8a4964670d35b93c`. See the [SDK convention](../CONVENTION.md).

## Scope

Build one candidate from a clean commit. Compare it with the retained
release even when both archives have the same npm name and version.
Keep the existing package and native CLI checks available independently.
Leave the interpreter, public entry points and supported formats unchanged.

## Acceptance

- Record the source commits and SHA-256 digests of the installed archives.
  Reject a mismatched reference before installing it.
- Carry an in-flight Move across installations and back. Verify the effect
  count after a retry, rejection of foreign checkpoints and continued work
  on the original tree. Demonstrate failure on duplicate application.
- Exercise installed ES modules in Chromium, Firefox and WebKit. Record the
  engine versions, decisions and restored state. A missing engine fails.
- Compare loading, decisions, restore and retained session memory on the
  same machine. Record environment, inputs, warmup and repeated measurements.
  Show that a deliberately slower candidate fails.
- Run the pinned CLI matrix and installed tests without skips. Submit
  evidence for independent acceptance before merging into the release branch.

## Candidate for independent review

Run `npm run verify:release` as described in the README. Inspect `inputs.json`
and `package.json` in the output directory for provenance and reproducibility.
Check `rollback.json` for exactly one host write in each direction on every
Move version. A replay of pending work can apply again. The negative control
disables operation ID deduplication and must detect the second write.
Inspect `chromium.json`, `firefox.json` and `webkit.json` separately.

The performance comparison alternates the order of the two consumers.
After three warmup rounds it records all nine pairs. Six pairs above the
budget fail that metric. The initial local budgets are 35% for parsing
and loading Task, 20% each for a decision and for parsing, resuming and
confirming Move, and 15% for retained JS heap per pending Move after GC.
Module import and fixture I/O are excluded. These measurements cover the
0.38 fixtures on the host in the report. They are not latency guarantees.

## Next acceptance round — compatibility and endurance

Release base `d1b9ec91`, clean source references `206df51`.
Run all three checks against one installed candidate. Retain the package
digest, CLI identity, exact inputs, measurements and reproduction commands.

- Probe a supplied Alula compiler separately from strict release pins.
  Compare real generated trees, results and refusals. An unknown format
  must fail even when the executable reports a familiar version.
- Compare at least 2,000 deterministic generated scenarios with the native
  interpreter. Include restarts, invalid inputs and enough context to replay
  a single discrepancy. Reject missing or truncated native results.
- Run at least two million transitions. Measure live heap after warmup and
  GC, validate checkpoints across process termination, and check that retries
  do not duplicate host writes.
- Prove each check fails on an injected fault. Keep runtime code, CLI pins,
  package exports and the supported format matrix unchanged.

### Acceptance evidence

Run the release command from the README with the accepted archive from
`d1b9ec91` and an additional compiler when reviewing a preview. Require the
same generated case digest for both runs. Check `upstream.tags` against
`upstream.json` and keep the original snapshot for offline replay.
Verify new, moved and deleted tags plus incomplete and duplicate native
results on disposable copies. The measured heap fails if the last three
samples' median exceeds the first three by more than the larger of 4 MiB
and 5% of the starting median, or if the fitted slope exceeds 16 KiB per
100,800 transitions. Exclude three warmup series and the leak control.

## Failure reduction and overlapping deployments

Base `98746343795676d82d527c22bc370cdd85c32a68`. Keep format 0.39 closed.
Use isolated installed packages and real processes. No runtime API changes.

1. Reduce a generated failing trace automatically, preserving the same
   discrepancy. Recompute expectations after deletions and verify that
   removing any remaining single command loses that discrepancy.
2. Keep two installed SDKs running together. Exchange pending and completed
   Move and Note checkpoints in both directions. Verify stale and foreign
   records, host write counts and continued use after rollback.
3. Race independent writers from the same revision. Terminate before commit
   and after commit before acknowledgment. Reopen storage, verify state and
   committed effects, then retry. Prove the checks detect a broken guard.

Record inputs, evidence and limitations. Independently review and rerun
against the release archive before local integration and worker cleanup.

## Delivery, storage recovery and compiler assessment

Base `c2d42a40692327644237a5e30c86e9ade170bb8f`. Preserve the API, strict CLI
pins and supported formats. Use isolated installed SDKs and local fixtures.

- Persist an outgoing action and its checkpoint together. Interrupt delivery
  after the receiver commits but before the acknowledgment arrives. Restart
  with the other SDK, retry the same ID and verify exactly one stored effect.
  Refuse a different payload under the same ID.
- Detect damaged records and unsafe fallback. Preserve originals, restore
  a verified backup and replay committed work through the other SDK. Refuse
  gaps, corrupt backups and mismatched trees without dispatching effects.
- Assess a supplied CLI separately. Compare the real emitted format, tree
  shape, content and SDK acceptance across the retained corpus. Distinguish
  version labels, serialization drift and semantic changes. Never enable
  an unreviewed format automatically.

Record reproducible failure inputs, independent fault controls and explicit
limits. Submit the archive, bundle and logs for review before local merge.

## Local acceptance criteria for this batch

- Compare every installed file with the archive for its role, including
  when package version strings match.
- Require both directions of HTTP retry, one stored operation and four
  writes in the receiver with its guard disabled.
- Require 16 journal cases across retained session versions and four
  prefix repairs on 0.38. Keep originals intact. Require six refusals per
  case and byte equality of each repaired journal.
- Require eight diagnostic controls, seven exact compiler outputs and
  expected loader results before native behavior and generated cases.
  Retain failure reports independently of release success.

## Application rollout and outage acceptance

Base 9b3d9919b90ed873208d0da129f98a5c13eb41e4. Preserve SDK exports,
supported formats and exact CLI pins. Exercise the accepted NovaUI
497db13d4bf55339a32208f7799cbc856e31950e consumer in checkout and npm
layouts. Verify a durable backlog over a sustained outage, restart,
lost replies and eventual drain. Rehearse a staged upgrade in an isolated
directory, automatically return to the last verified installation on
failure and demonstrate that previous state and effects survive. Require
deliberate faults, explicit coverage and independent release evidence.
No production switching, publishing or automatic format admission.

Follow-up to 7d2b289. Require an absolute path for each SDK before the
first switch. Preserve the probe error when CLI metadata is unavailable.
Check both invalid arguments and the successful absolute-path rehearsal.
