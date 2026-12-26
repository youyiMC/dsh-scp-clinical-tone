import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../index.js'

function fixture() {
  let registered = null
  let listener = null
  const ctx = {
    skills: {
      register(skill) {
        registered = skill
        return () => {}
      },
    },
    on(name, handler) {
      if (name === 'agent/pre-step') listener = handler
      return () => {}
    },
  }
  apply(ctx)
  return { get registered() { return registered }, get listener() { return listener } }
}

let agentCounter = 0
function agent() {
  agentCounter += 1
  return { id: `scp-tone-test-${process.pid}-${Date.now()}-${agentCounter}` }
}

function userMessage(text, id = `user-${Math.random().toString(36).slice(2)}`) {
  return Object.freeze({
    id,
    role: 'user',
    source: { kind: 'user' },
    content: [{ type: 'text', text }],
  })
}

function nextWith(messages) {
  return async () => ({ kind: 'enter', messages })
}

test('plugin registers a hidden runtime skill and gates injection by direct user text', async () => {
  const f = fixture()
  assert.equal(f.registered.name, 'scp-clinical-tone')
  assert.equal(f.registered.invocation.modelInvocable, false)
  assert.equal(f.registered.invocation.userInvocable, false)
  assert.match(f.registered.content, /激活门|触发规则/)
  assert.doesNotMatch(f.registered.content, /^---/)

  const a = agent()
  const plain = [userMessage('今天天气怎么样？')]
  let decision = await f.listener({ agent: a, messages: plain, turn: 1, step: 1 }, nextWith(plain))
  assert.equal(decision.messages.length, 1)

  const article = [userMessage('请翻译下面这篇英文 SCP 文档：\n\nItem #: SCP-0000\n\nObject Class: Euclid')]
  decision = await f.listener({ agent: a, messages: article, turn: 2, step: 1 }, nextWith(article))
  assert.equal(decision.messages.length, 2)
  const injected = decision.messages[1]
  assert.equal(injected.role, 'user')
  assert.equal(injected.source.kind, 'skill-invocation')
  assert.equal(injected.source.name, 'scp-clinical-tone')
  assert.match(injected.content[0].text, /<skill_content name="scp-clinical-tone">/)
  assert.match(injected.content[0].text, /准确且必要的专业术语/)
  assert.match(injected.content[0].text, /references\/loading-index\.md/)
  assert.ok(Object.isFrozen(injected))

  const again = await f.listener({ agent: a, messages: article, turn: 2, step: 2 }, nextWith(article))
  assert.equal(again.messages.length, 1, 'same batch is never injected twice')

  const toolsOnly = [Object.freeze({ id: 'tool-1', role: 'user', source: { kind: 'tool-result-reminder' }, content: [{ type: 'text', text: '请翻译 SCP 文档' }] })]
  const toolDecision = await f.listener({ agent: a, messages: toolsOnly, turn: 2, step: 3 }, nextWith(toolsOnly))
  assert.equal(toolDecision.messages.length, 1, 'non-user source cannot trigger')
})

test('a later ordinary turn receives a retirement notice instead of more style', async () => {
  const f = fixture()
  const a = agent()
  const first = [userMessage('请用临床腔解释这条规则。')]
  const activated = await f.listener({ agent: a, messages: first, turn: 1, step: 1 }, nextWith(first))
  assert.equal(activated.messages.length, 2)
  assert.equal(activated.messages[1].source.kind, 'skill-invocation')

  const ordinary = [userMessage('顺便问一下，今天天气怎么样？')]
  const retired = await f.listener({ agent: a, messages: ordinary, turn: 2, step: 1 }, nextWith(ordinary))
  assert.equal(retired.messages.length, 2)
  assert.equal(retired.messages[1].source.kind, 'scp-clinical-tone-retirement')
  assert.match(retired.messages[1].content[0].text, /retired/)
  assert.doesNotMatch(retired.messages[1].content[0].text, /准确且必要的专业术语/)
})

test('a hot-reloaded plugin reconstructs announced SCP task intent from session history', async () => {
  const f = fixture()
  const announcement = userMessage('我会给你一篇英语SCP文档，让你进行翻译来看效果。', 'prior-announcement')
  const deliveryText = '已经放了一篇SCP-9016到目录下，注意其中有一段授权/引用代码因为中分独有所以已经被我手翻了。'
  const delivery = userMessage(deliveryText, 'delivery')
  const a = { id: `scp-tone-history-${process.pid}-${Date.now()}`, session: { deriveMessages: () => [announcement, delivery] } }
  const decision = await f.listener({ agent: a, messages: [delivery], turn: 9, step: 1 }, nextWith([delivery]))
  assert.equal(decision.messages.length, 2)
  assert.equal(decision.messages[1].source.kind, 'skill-invocation')
  assert.match(decision.messages[1].content[0].text, /<skill_content name="scp-clinical-tone">/)
})

test('a reload after the message left the inbox catches up once on the pending delivery turn', async () => {
  const f = fixture()
  const announcement = userMessage('我会给你一篇英语SCP文档，让你进行翻译来看效果。', 'prior-announcement')
  const delivery = userMessage('已经放了一篇SCP-9016到目录下，注意其中有一段授权/引用代码因为中分独有所以已经被我手翻了。', 'delivery')
  const a = { id: `scp-tone-catchup-${process.pid}-${Date.now()}`, session: { deriveMessages: () => [announcement, delivery] } }
  const decision = await f.listener({ agent: a, messages: [], turn: 9, step: 29 }, nextWith([]))
  assert.equal(decision.messages.length, 1)
  assert.equal(decision.messages[0].source.kind, 'skill-invocation')
  assert.match(decision.messages[0].content[0].text, /<skill_content name="scp-clinical-tone">/)
  const again = await f.listener({ agent: a, messages: [], turn: 9, step: 30 }, nextWith([]))
  assert.equal(again.messages.length, 0, 'catch-up must not inject again later in the same turn')
})
