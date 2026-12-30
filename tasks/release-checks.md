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
