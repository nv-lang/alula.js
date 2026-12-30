import test from 'node:test'
import assert from 'node:assert/strict'
const {makeCodec}=await import(new URL('./chat-data.mjs',import.meta.resolve('alula/chat')))

// The `types` of the 0.38 chat example (ChatSession): one record beside the built-in FailCode.
const chatTypes = {records: [{name: 'agent_chunk', fields: [{name: 'content', type: 'str'}]}]}
const chat = () => makeCodec(chatTypes)
const decode = (types, type, value) => makeCodec(types).decode(type, value)

test('ChatSession values: str, int>=0, []str, agent_chunk and ?FailCode in the core JSON form', () => {
  const codec = chat()
  assert.equal(codec.decode('str', ''), '')
  assert.equal(codec.decode('str', 'Привет, как дела? Ёжик, щётка, 日本'), 'Привет, как дела? Ёжик, щётка, 日本')
  assert.equal(codec.decode('int>=0', 30000), 30000)
  assert.equal(codec.decode('int>=0', 0), 0)
  assert.deepEqual(codec.decode('[]str', ['agent-1']), ['agent-1'])
  assert.deepEqual(codec.decode('[]str', []), [])
  assert.equal(codec.decode('?FailCode', null), null)
  assert.deepEqual(codec.decode('?FailCode', {$some: {$variant: 'FailCode', name: 'Timeout'}}), {$some: {$variant: 'FailCode', name: 'Timeout'}})
  const chunk = {$record: 'agent_chunk', fields: {content: 'Hel'}}
  assert.deepEqual(codec.decode('agent_chunk', chunk), chunk)
  // The core leaves `fields` out of a fieldless value and reads an empty `fields` the same.
  for (const value of [{$variant: 'FailCode', name: 'StoppedByHuman'}, {$variant: 'FailCode', name: 'StoppedByHuman', fields: {}}])
    assert.deepEqual(codec.decode('FailCode', value), {$variant: 'FailCode', name: 'StoppedByHuman'})
})

test('decode returns a fresh copy and leaves the input untouched', () => {
  const chunk = {$record: 'agent_chunk', fields: {content: 'Hel'}}
  const input = {$some: [chunk]}
  const out = chat().decode('?[]agent_chunk', input)
  assert.deepEqual(out, input)
  assert.notEqual(out, input)
  assert.notEqual(out.$some[0], chunk)
  out.$some[0].fields.content = 'lo'
  assert.equal(chunk.fields.content, 'Hel')
})

test('records, variants with fields, nested collections and nested optionals', () => {
  const types = {records: [
    {name: 'box', fields: [{name: 'items', type: '[]agent_chunk'}, {name: 'table', type: '{str: []int}'},
      {name: 'note', type: '??str'}, {name: 'flags', type: '[]("a" | "b")'}]},
    {name: 'agent_chunk', fields: [{name: 'content', type: 'str'}]}],
    variants: [{name: 'Verdict', cases: [{name: 'Score', fields: [{name: 'score', type: 'int>=0'}]}, {name: 'Unsure'}]},
      {name: 'Mode', cases: [{name: 'A'}, {name: 'B'}], values: [['A', 'alpha'], ['B', 'beta']]}]}
  const chunk = content => ({$record: 'agent_chunk', fields: {content}})
  const box = {$record: 'box', fields: {items: [chunk('a')], table: {k: [1, 2]}, note: {$some: {$some: 'x'}}, flags: ['b']}}
  assert.deepEqual(decode(types, 'box', box), box)
  assert.deepEqual(decode(types, '?box', {$some: box}), {$some: box})
  assert.deepEqual(decode(types, '??box', {$some: null}), {$some: null})
  assert.throws(() => decode(types, '?box', {$some: null}), TypeError)
  assert.deepEqual(decode(types, '?Mode', {$some: {$variant: 'Mode', name: 'B'}}), {$some: {$variant: 'Mode', name: 'B'}})
  assert.deepEqual(decode(types, 'Verdict', {$variant: 'Verdict', name: 'Score', fields: {score: 4}}),
    {$variant: 'Verdict', name: 'Score', fields: {score: 4}})
  assert.deepEqual(decode(types, 'Verdict', {$variant: 'Verdict', name: 'Unsure', fields: {}}), {$variant: 'Verdict', name: 'Unsure'})
  assert.deepEqual(decode(types, '[]Verdict', []), [])
  assert.deepEqual(decode(types, '{Mode: []box}', {$dict: [[{$variant: 'Mode', name: 'A'}, []]]}),
    {$dict: [[{$variant: 'Mode', name: 'A'}, []]]})
  assert.deepEqual(decode(types, '{int: str}', {$dict: [[1, 'a']]}), {$dict: [[1, 'a']]})
  assert.deepEqual(decode(types, '?("a" | "b")', {$some: 'a'}), {$some: 'a'})
})

test('values outside the type throw TypeError without coercion', () => {
  const codec = chat()
  const types = {records: [{name: 'agent_chunk', fields: [{name: 'content', type: 'str'}]}]}
  for (const [type, value] of [
    ['str', 1], ['str', null], ['bool', 'true'],
    ['int>=0', -1], ['int>=0', 1.5], ['int>=0', '30000'], ['int', null],
    ['[]str', 'agent-1'], ['[]str', ['agent-1', 1]], ['[]str', {}],
    ['?FailCode', 'Timeout'], ['?FailCode', {$variant: 'FailCode', name: 'Timeout'}],
    ['?FailCode', {some: {$variant: 'FailCode', name: 'Timeout'}}], ['?FailCode', {$some: null, extra: 1}],
    ['?FailCode', {$some: {$variant: 'FailCode', name: 'TotallyNew'}}], ['?FailCode', {$some: {$variant: 'Mode', name: 'Timeout'}}],
    ['FailCode', 'Timeout'], ['FailCode', {$variant: 'FailCode', name: 'TotallyNew'}],
    ['agent_chunk', {content: 'x'}], ['agent_chunk', {$record: 'agent_chunk', fields: {content: 'x', extra: 1}}],
    ['agent_chunk', {$record: 'agent_chunk', fields: {content: 1}}],
    ['nope', null], ['', null],
    ['{str: int}', {a: 'b'}], ['{str: int}', {$dict: [['a', 1], ['a', 2]]}], ['{str: int}', {$dict: [['a']]}],
    ['{int: int}', {1: 2}], ['"a" | "b"', 'c'], ['[]("a" | "b")', ['c']]
  ]) assert.throws(() => codec.decode(type, value), TypeError, type + ' ' + JSON.stringify(value))
  for (const value of [{content: 'x'}, {$record: 'box', fields: {content: 'x'}}, {$record: 'agent_chunk', fields: {}}])
    assert.throws(() => decode({records: [{name: 'agent_chunk', fields: [{name: 'content', type: 'str'}]}]}, 'agent_chunk', value), TypeError)
  for (const value of [1n, undefined, NaN, {get kind() {assert.fail('getter ran')}}, [,,], new Date()])
    assert.throws(() => codec.decode('[]str', value), TypeError)
})

test('a bad declaration of types is refused by makeCodec', () => {
  for (const types of [[], 'str', {x: 1}, {records: {}}, {records: [{name: 'str'}]},
    {records: [{name: 'A', fields: []}, {name: 'A', fields: []}]}, {records: [{name: '?A', fields: []}]},
    {records: [{name: 'FailCode', fields: []}]}, {records: [{name: 'A', fields: [{name: 'x', type: 'nope'}]}]},
    {variants: [{name: 'V', cases: []}]}, {variants: [{name: 'V', cases: [{name: 'a'}, {name: 'a'}]}]},
    {variants: [{name: 'V', cases: [{name: 'a'}], values: [['b', 'x']]}]},
    {variants: [{name: 'V', cases: [{name: 'a', fields: [{name: 'x', type: 'str'}]}], values: [['a', 'x']]}]},
    {records: [{name: 'A', fields: []}], variants: [{name: 'A', cases: [{name: 'a'}]}]}])
    assert.throws(() => makeCodec(types), TypeError, JSON.stringify(types))
  assert.deepEqual(makeCodec(undefined).decode('?FailCode', null), null)
  assert.deepEqual(makeCodec({}).decode('[]str', []), [])
})
