import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyUserText, decide, seedStateFromHistory } from '../lib/gate.js'

const classify = (text) => classifyUserText(text)
const initial = { active: false, task: null, standing: false }

test('ordinary chat and plugin development do not trigger', () => {
  for (const text of [
    '今天天气怎么样？',
    '帮我看一下这个 JavaScript 报错。',
    '把这段 Python 代码重构一下。',
    '解释一下临床腔为什么反对堆术语。',
    '审一下这篇稿子的临床腔问题。',
    '写得专业、冷静一点。',
    '为什么写 SCP 要用临床腔？',
    '如何润色这篇 SCP 文档？',
    'SCP 写作很难，有什么技巧？',
    '我想学怎么写 SCP。',
    '如何写 SCP 才自然？',
    '这篇 SCP 的临床腔问题怎么写？',
  ]) {
    const c = classify(text)
    assert.equal(c.explicit, false, `explicit: ${text}`)
    assert.equal(c.scpWriting, false, `scpWriting: ${text}`)
    const d = decide(initial, c)
    assert.equal(d.inject, false, `inject: ${text}`)
  }
})

test('the plugin-development message that installed this plugin is not a writing request', () => {
  const text = '现在把skills写进插件，出一个插件来调试，我已经装了一个Wikidot插件来读写Wikidot语法，我会给你一篇英语SCP文档，让你进行翻译来看效果。'
  const c = classify(text)
  assert.equal(c.explicit, false)
  assert.equal(c.scpWriting, false)
  assert.equal(c.continuation, false)
  assert.equal(decide(initial, c).inject, false)
})

test('explicit clinical-tone requests are recognised in Chinese and English', () => {
  for (const text of [
    '请用临床腔解释这条规则。',
    '用临床腔写这段。',
    '能不能用临床腔写一段示例？',
    '请用 clinical tone 写一段示例。',
    '帮我写得临床腔一点。',
    '把这段翻译成临床腔。',
    '这段请全程使用临床腔。',
    '不要堆术语，保持临床腔。',
    '能用临床腔写一段示例吗？',
    'Please write this paragraph in a clinical tone.',
    'Write this paragraph in clinical tone.',
    'Can you answer in clinical tone?',
    'Clinical tone, please.',
  ]) {
    const c = classify(text)
    assert.equal(c.explicit, true, `explicit: ${text}`)
    assert.equal(c.revoked, false, `revoked: ${text}`)
  }
})

test('mentions and questions about clinical tone are not requests to use it', () => {
  for (const text of [
    '临床腔是什么意思？',
    '如何用临床腔写作？',
    '解释一下临床腔为什么反对堆术语。',
    'Can you explain how to write SCP documents in clinical tone?',
    'What is clinical tone?',
    'Can you explain clinical tone?',
    'The clinical tone of this document is poor.',
  ]) {
    const c = classify(text)
    assert.equal(c.explicit, false, `explicit: ${text}`)
  }
})

test('revoking clinical tone is not an activation', () => {
  for (const text of [
    '不要用临床腔了，恢复普通语气。',
    '别再使用临床腔。',
    'Please stop using clinical tone.',
    'Back to a normal tone, please.',
  ]) {
    const c = classify(text)
    assert.equal(c.revoked, true, `revoked: ${text}`)
    assert.equal(c.explicit, false, `explicit: ${text}`)
  }
})

test('SCP writing and editing trigger without an explicit clinical-tone request', () => {
  for (const text of [
    '帮我润色这段 SCP 正文。',
    '把下面这篇英文 SCP 文档翻译成中文，保留 Wikidot 语法。',
    '请翻译以下英文 SCP 文档。',
    '翻译一下这篇 SCP。',
    '把这篇 SCP 译成中文。',
    '下面这篇 SCP 请帮我翻译成中文。',
    '这有一篇 SCP 文档，翻译成中文。',
    '给 SCP-XXXX 写一段描述。',
    '起草一篇新的 SCP 条目。',
    '改写 SCP-173 的收容程序。',
    '修改这段基金会文档的措辞。',
    'Please translate the following SCP document into Chinese.',
    'Could you rewrite this SCP entry?',
    'Translate this SCP article into Chinese.',
  ]) {
    const c = classify(text)
    assert.equal(c.scpWriting, true, `scpWriting: ${text}`)
    const d = decide(initial, c)
    assert.equal(d.inject, true, `inject: ${text}`)
    assert.equal(d.state.task, 'scp')
  }
})

test('non-SCP writing does not inherit clinical tone automatically', () => {
  for (const text of [
    '帮我润色这段产品文案。',
    '请把这篇小说翻译成中文。',
    '写一篇关于春天的散文。',
    'Please rewrite this product description.',
  ]) {
    const c = classify(text)
    assert.equal(c.scpWriting, false, `scpWriting: ${text}`)
    assert.equal(c.explicit, false, `explicit: ${text}`)
    assert.equal(decide(initial, c).inject, false)
  }
})

test('SCP task persists for direct continuations but retires for an ordinary follow-up', () => {
  const first = classify('请翻译这篇英文 SCP 文档。')
  const one = decide(initial, first)
  assert.equal(one.inject, true)
  assert.equal(one.state.active, true)
  const cont = classify('继续，下一段也翻译。')
  const two = decide(one.state, cont)
  assert.equal(two.inject, true)
  assert.equal(two.state.active, true)
  assert.equal(two.reason, 'continuation-scp')
  const off = classify('顺便问一下，今天天气怎么样？')
  const three = decide(two.state, off)
  assert.equal(three.inject, false)
  assert.equal(three.retire, true)
  assert.equal(three.state.active, false)
})

test('explicit clinical request applies only to that reply unless made global', () => {
  const requested = decide(initial, classify('请用临床腔解释这条规则。'))
  assert.equal(requested.inject, true)
  assert.equal(requested.reason, 'explicit-clinical')
  const next = decide(requested.state, classify('那今天天气怎么样？'))
  assert.equal(next.inject, false)
  assert.equal(next.retire, true)

  const standing = decide(initial, classify('以后所有回答都用临床腔。'))
  assert.equal(standing.inject, true)
  assert.equal(standing.state.standing, true)
  const later = decide(standing.state, classify('那今天天气怎么样？'))
  assert.equal(later.inject, true)
  assert.equal(later.reason, 'explicit-standing')
})

test('revocation or switching to another style retires an active instruction', () => {
  const active = decide(initial, classify('请用临床腔写这段示例。'))
  const revoked = decide(active.state, classify('不要用临床腔了，恢复正常语气。'))
  assert.equal(revoked.inject, false)
  assert.equal(revoked.retire, true)
  assert.deepEqual(revoked.state, { active: false, task: null, standing: false })
})

test('a document delivery in an announced SCP translation task resumes that task', () => {
  const announcement = '我会给你一篇英语SCP文档，让你进行翻译来看效果。'
  const delivery = '已经放了一篇SCP-9016到目录下，注意其中有一段授权/引用代码因为中分独有所以已经被我手翻了。'
  const a = classify(announcement)
  assert.equal(a.scpPlanned, true)
  assert.equal(a.scpWriting, false)
  assert.equal(decide(initial, a).inject, false, 'a mere announcement does not impose tone on the acknowledgement')
  const seeded = seedStateFromHistory([announcement])
  assert.equal(seeded.task, 'scp')
  assert.equal(seeded.active, false)
  const d = classify(delivery)
  assert.equal(d.scpDelivery, true)
  assert.equal(d.scpWriting, false)
  const verdict = decide(seeded, d)
  assert.equal(verdict.inject, true)
  assert.equal(verdict.reason, 'scp-delivery')
  assert.equal(verdict.state.active, true)
})

test('a file-location message without an SCP task remains ordinary', () => {
  for (const text of ['文件已经放到目录下了。', '把参考资料放在文件夹里了。']) {
    const c = classify(text)
    assert.equal(c.explicit, false)
    assert.equal(c.scpWriting, false)
    assert.equal(decide(initial, c).inject, false)
  }
})
