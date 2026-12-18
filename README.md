# Alula.js

A browser and Node.js interpreter for compiled Alula machine/2 JSON.
The initial profile covers the task transitions used in NovaUI Kanban.
The reference is nova-alula 0.34.1. Reject unsupported constructs explicitly.
No DOM, network, source evaluation or implicit host actions in the interpreter.

The public entry point src/index.mjs exports load(tree) returning a decision
function and start(phase, event) constructing its input. See fixtures/kanban.
Run node --test with Node 24.
