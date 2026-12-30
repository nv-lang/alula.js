import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadChat} from 'alula/chat'

const source=()=>JSON.parse(readFileSync(new URL('./chat/chat.alula.json',import.meta.url)))
const message={kind:'signal',name:'user_message',input:'x'}

test('a restart cannot silently drop or duplicate a pending send',()=>{
  const factory=loadChat(source())
  const machine=factory.create({startAt:1000})
  machine.accept(message)
  const save=()=>JSON.parse(JSON.stringify(machine.checkpoint()))
  const inflated=save()
  inflated.live.attempts[0][1]++
  assert.throws(()=>factory.restore(inflated),TypeError)
  const pending=save()
  assert.deepEqual(factory.restore(pending).snapshot().queue,['send agent-1'])
  const lost=save()
  lost.live.queue=[]
  assert.throws(()=>factory.restore(lost),TypeError)
  const doubled=save()
  doubled.live.queue.push({...doubled.live.queue[0]})
  assert.throws(()=>factory.restore(doubled),TypeError)
  machine.dispatch()
  const stale=save()
  stale.live.queue=pending.live.queue
  assert.throws(()=>factory.restore(stale),TypeError)
  const recovered=factory.restore(save())
  recovered.dispatch()
  assert.deepEqual(recovered.snapshot().sent,['agent-1'])
})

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
  const altered=resumed.checkpoint()
  altered.live.outcome='answer:unexpected'
  assert.throws(()=>factory.restore(altered),TypeError)
})
