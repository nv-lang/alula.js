import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadChat} from 'alula/chat'

const source=()=>JSON.parse(readFileSync(new URL('./chat/chat.alula.json',import.meta.url)))
const message={kind:'signal',name:'user_message',input:'x'}

test('a different silence interval survives restart one tick before expiry',()=>{
  const tree=source()
  tree.constants.find(c=>c.name==='СРОК_БЕЗДЕЙСТВИЯ').value.value=17
  const factory=loadChat(tree)
  const live=factory.create({startAt:1000})
  live.feed(message)
  live.advance(16)
  live.pump()
  assert.equal(live.snapshot().state,'Awaiting')
  const saved=JSON.parse(JSON.stringify(live.checkpoint()))
  assert.throws(()=>loadChat(source()).restore(saved),TypeError)
  const resumed=factory.restore(saved)
  resumed.advance(1)
  resumed.pump()
  const result=resumed.snapshot()
  assert.equal(result.state,'Failed')
  assert.equal(result.outcome,'refusal:Timeout')
  assert.deepEqual(result.cancelled,['agent-1'])
  assert.equal(live.snapshot().state,'Awaiting')
})
