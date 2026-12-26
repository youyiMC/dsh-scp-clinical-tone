/**
 * Deterministic activation gate for the SCP clinical-tone plugin.
 *
 * This module is deliberately dependency-free. It classifies only direct user
 * text. Tool results, injected skill content, catalog reminders and other
 * plugin messages must never be passed here.
 */

const ZH_CLINICAL = String.raw`(?:临床腔(?:调|风格)?|临床语气)`
const EN_CLINICAL = String.raw`clinical\s+tone`
const CLINICAL = String.raw`(?:${ZH_CLINICAL}|${EN_CLINICAL})`

const WRITE_ACTION_SRC = String.raw`(?:撰写|起草|改写|重写|润色|修改|编辑|校对|修订|翻译|改译|扩写|精简|写(?!作|法|手|字|真|得)|改(?:一下|成|写|为)|译(?:成|为|一下|文)|翻(?:译|成|一下))(?!建议|意见|方法|技巧|规则|原则|教程|指南|问题|需求|要求|记录|历史|趋势|要点|难点|经验|心得|能力|水平|工作|任务|服务)`
const WRITE_ACTION = new RegExp(WRITE_ACTION_SRC, 'i')

// ---------------------------------------------------------------------------
// Explicit request: "use clinical tone for this reply"
// ---------------------------------------------------------------------------

const NEGATIVE_CLINICAL = [
    String.raw`(?:不要|别|不用|不再|停止|取消|禁止|不需要|无需|无须|不必|不要求|放弃)(?:再|继续)?\s*(?:使用|用|采用|保持|按|按照|写成|写成?|改成|改为|翻译成|译成|转成|显得|搞得像|写得像|这么|那么)?\s*${CLINICAL}`,
    String.raw`(?:不要|别|不用|不再|停止|取消|禁止|不需要|无需|无须|不必|不要求|放弃)[^。！？\n]{0,10}?(?:把|将)[^。！？\n]{0,12}?(?:改成|改为|写成|翻译成|译成|转成|变得?|处理成|搞得像|写得像)\s*${CLINICAL}`,
    String.raw`${CLINICAL}\s*(?:不用了|不要了|停止|取消|算了|去掉|撤掉)`,
    String.raw`(?:恢复|换回|用回|改回|回到)[^。！？\n]{0,12}?(?:正常|普通|日常|自然)(?:的)?(?:助手)?(?:语气|口吻|回答|对话|语言|风格)`,
    String.raw`\b(?:stop|quit|drop|disable|remove|no\s+longer|don't|do\s+not|dont)\b[^.\n]{0,32}\bclinical\s+tone\b`,
    String.raw`\b(?:back\s+to|return\s+to|switch\s+back\s+to|revert\s+to)\b[^.\n]{0,18}\b(?:normal|ordinary|regular|neutral)\b[^.\n]{0,12}\b(?:tone|voice|style|language)\b`,
  ]
  .map((source) => new RegExp(source, 'i'))

const META_CLINICAL = [
  new RegExp(
    String.raw`(?:什么是|啥是|何谓|如何|怎么|怎样|为什么|为何|要不要|该不该|有何|有什么区别|区别|定义|含义|概念|起源|历史|原则|规则|技巧|方法|教程|讲解|介绍|讨论|评价|分析|研究|解释(?:一下)?|聊聊|说说)[^。！？\n]{0,24}${CLINICAL}`,
    'i',
  ),
  new RegExp(
    String.raw`${CLINICAL}[^。！？\n]{0,24}(?:是什么|什么意思|啥意思|的含义|的定义|怎么写|怎么用|如何用|如何写|为什么|为何|有哪些|有什么|有啥|有何|含义|定义|特点|优缺点|好处|坏处|价值|意义|教程|讲解|例子)`,
    'i',
  ),
  /\b(?:what\s+is|what's|how\s+(?:to|do|does)|why|explain|describe|discuss|tell\s+me\s+about|guide\s+to|rules?\s+of|principles?\s+of|difference\s+between|meaning\s+of)\b[^.\n]{0,80}\bclinical\s+tone\b/i,
  /\bclinical\s+tone\b[^.\n]{0,32}\b(?:meaning|rules?|principles?|guide|examples?|definition|vs\.?|versus|tips?)\b/i,
]

const ZH_REQUEST_WORDS = String.raw`(?:请(?:你)?|麻烦(?:你)?|拜托(?:你)?|求求|求你|帮我|帮忙|能否|能不能|可不可以|可否|可以帮我|可以帮忙|可以给我|能帮我|能给我|希望你?能?|需要你|我要你|给我|为我|劳驾|必须|务必|全程|全文|整篇|一律|统一|都给我)`
const ZH_STYLE_VERB = String.raw`(?:继续用|继续使用|全程用|全程使用|改用|换成|改成|改为|写成|写得|翻译成|译成|改写为|转成|转为|用|使用|采用|按|按照|以|保持|保留|沿用)`

const EXPLICIT_REQUEST = [
  // 请用临床腔解释 / 能不能用临床腔写 / 全程必须使用临床腔 / 帮我写得临床腔一点
  new RegExp(`${ZH_REQUEST_WORDS}[^。！？\\n]{0,20}${ZH_STYLE_VERB}\\s*(?:成|为)?\\s*${CLINICAL}`, 'i'),
  // 用临床腔写…… / 临床腔写…… / 请临床腔回答……（句首或分句起首的直接指令）
  new RegExp(`(?:^|[，,。；;：:\\s])(?:请|务必|直接|改为|改用|换成|接下来|下面|现在)?\\s*(?:用|使用|采用|按|按照|以|保持|保留|沿用)?\\s*${CLINICAL}\\s*(?:来)?(?:写(?!作|法|手|字|得)|改写|重写|润色|翻译|改译|起草|编辑|校对|修订|回答|解释|回复|输出|处理|改一下|写一下|翻译一下)`, 'i'),
  // “能用临床腔写一段示例吗？”——位于句首的请求式问句。
  new RegExp(`^\\s*(?:能|可以|能否|能不能|可否|可不可以)\\s*(?:用|使用|采用|按|按照|以)?\\s*${CLINICAL}[^。！？\\n]{0,24}?(?:写(?!作)|改写|重写|润色|翻译|解释|回答|回复|输出|示例)`, 'i'),
  // 把这段翻译成临床腔 / 改写成临床腔
  new RegExp(`(?:把|将)[^。！？\\n]{0,32}?(?:翻译成|译成|改写成|改写为|改成|改为|换成|转成|转为)\\s*${CLINICAL}`, 'i'),
  // “不要堆术语，保持临床腔。”——只是要求沿用风格的直接祈使。
  new RegExp(`(?:^|[，,。；;\\n])\\s*(?:请)?(?:保持|继续使用|继续用|沿用)\\s*${CLINICAL}\\s*(?:[。.!！]?$|[，,]\\s*(?:不要|别|继续|照|按))`, 'i'),
  // “以后所有回答都用临床腔。” / “所有回复一律使用 clinical tone。”
  new RegExp(`(?:所有|任何|每次|一律|全部)[^。！？\\n]{0,10}(?:回答|回复|输出|内容)[^。！？\\n]{0,12}(?:都|一律|必须)?[^。！？\\n]{0,8}(?:用|使用|采用|保持|按|按照)\\s*${CLINICAL}`, 'i'),
  // English: use/write/translate ... in clinical tone, with a request marker.
  /\b(?:please|can\s+you|could\s+you|would\s+you|will\s+you|i(?:'d| would)\s+like\s+you\s+to|i\s+want\s+you\s+to|i\s+need\s+you\s+to|make\s+sure(?:\s+to)?|remember\s+to|must|need\s+to)\b[^.\n!?]{0,60}\bclinical\s+tone\b/i,
  // English imperative at clause start: "Write this in clinical tone."
  /(?:^|[.!?]\s+)(?:use|write|draft|rewrite|translate|render|respond|reply|answer|edit|polish|adopt|apply|keep|maintain|continue\s+in)\b[^.\n!?]{0,60}\bclinical\s+tone\b/i,
  // Terse "clinical tone, please." / "Clinical tone only."
  /^\s*(?:clinical\s+tone|in\s+clinical\s+tone)\s*(?:,?\s*please)?\s*[.!。！]?\s*$/i,
]

const GLOBAL_STANDING = [
  /(?:以后|今后|从现在(?:起|开始)|此后)[^。！？\n]{0,24}(?:所有|任何|每次|一律|全部)[^。！？\n]{0,8}(?:回答|回复|输出|内容|对话)/i,
  /(?:所有|任何|每次|一律|全部)[^。！？\n]{0,8}(?:回答|回复|输出|内容)[^。！？\n]{0,16}(?:都|一律|必须)?[^。！？\n]{0,12}(?:临床腔|clinical\s+tone)/i,
  /\b(?:from\s+now\s+on|for\s+all\s+(?:future\s+)?(?:answers?|responses?|replies?)|in\s+all\s+future\s+(?:answers?|responses?|replies?)|always\s+(?:answer|respond|reply))\b[^.\n]{0,60}\bclinical\s+tone\b/i,
]

// ---------------------------------------------------------------------------
// Automatic SCP writing / editing detection
// ---------------------------------------------------------------------------

const ZH_POLITE = String.raw`(?:请(?:你)?|麻烦(?:你)?|拜托(?:你)?|求求(?:你)?|求你|帮我|帮忙|能否|能不能|可不可以|可否|可以帮我|可以帮忙|可以给我|能帮我|能给我|希望你能|想请你|想让你|需要你|我要你|给我|为我|劳驾)`
const ZH_START_PREFIX = String.raw`(?:请(?:你)?|麻烦(?:你)?|拜托(?:你)?|求求?|帮我|帮忙|能否|能不能|可不可以|可否|可以帮我|可以帮忙|可以给我|能帮我|能给我|希望你能|想请你|想让你|需要你|我要你|给我|为我|给|为|劳驾|你帮我|你(?:来|帮我|给我)?|接下来|下面|现在|这次|本次|直接|先|来|快|马上|立刻|请先|继续|接着|再|然后|顺便|把|将)`

const ZH_POLITE_REQUEST = new RegExp(`${ZH_POLITE}[^。！？\\n]{0,36}${WRITE_ACTION_SRC}`, 'i')
const ZH_START_REQUEST = new RegExp(
  `^\\s*${ZH_START_PREFIX}?\\s*[，,]?\\s*(?:把|将)?\\s*[，,]?\\s*(?:这|那|下面|以下|上面|这里)?\\s*[，,]?\\s*(?:用|使用|采用|按|按照|以)?\\s*[，,]?\\s*${WRITE_ACTION_SRC}`,
  'i',
)
// “把下面这篇英文 SCP 文档翻译成中文” / “这有一篇 SCP，翻译一下”
const ZH_BA_REQUEST = new RegExp(`^\\s*(?:请|麻烦|帮我|帮忙)?\\s*(?:把|将)[^。！？\\n]{0,48}?${WRITE_ACTION_SRC}`, 'i')
const ZH_PRESENT_REQUEST = new RegExp(
  `^\\s*(?:这|那|下面|以下|上面)(?:是|有|给)?[^。！？\\n]{0,24}(?:SCP|基金会)[^。！？\\n]{0,28}?${WRITE_ACTION_SRC}`,
  'i',
)
// “给 SCP-XXXX 写一段描述” / “SCP 文档翻译成中文”
const ZH_OBJECT_START_REQUEST = new RegExp(
  `^\\s*(?:(?:请|麻烦|帮我|帮忙|给|为|替|对)\\s*)?(?:SCP|基金会)[^。！？\\n]{0,30}?${WRITE_ACTION_SRC}`,
  'i',
)

const EN_WRITE = /\b(?:write|draft|rewrite|re-?write|edit|revise|proofread|polish|translate|localize|rephrase|render)\b/i
const EN_REQUEST = new RegExp(
  String.raw`(?:\b(?:please|can\s+you|could\s+you|would\s+you|will\s+you|i(?:'d| would)\s+like\s+you\s+to|i\s+want\s+you\s+to|i\s+need\s+you\s+to|help\s+me\s+(?:to\s+)?)\b[^.\n!?]{0,48}\b(?:write|draft|rewrite|re-?write|edit|revise|proofread|polish|translate|localize|rephrase|render)\b|\b(?:write|draft|rewrite|re-?write|edit|revise|proofread|polish|translate|localize|rephrase|render)\b[^.\n!?]{0,48}\b(?:please|help\s+me)\b|^\s*(?:please\s+)?(?:write|draft|rewrite|re-?write|edit|revise|proofread|polish|translate|localize|rephrase|render)\b)`,
  'i',
)

const ZH_META_NEAR_ACTION = new RegExp(
  String.raw`(?:如何|怎么|怎样|为什么|为何|教我|告诉我如何|告诉我怎么|讲讲|讲解|解释如何|解释一下如何)[^。！？\n]{0,10}${WRITE_ACTION_SRC}|${WRITE_ACTION_SRC}[^。！？\n]{0,16}(?:如何|怎么|怎样|为什么|为何|的技巧|的方法|的原则|的规则|的教程|的指南|的要点|的难点|的建议|的评价|的看法|的经验|的心得|有哪些|有什么|有多难|难不难|难吗|值不值得|是否值得)`,
  'i',
)
const EN_META_NEAR_ACTION = /\b(?:how\s+to|how\s+do\s+(?:you|i)|how\s+can\s+(?:i|you)|tips?\s+(?:on|for)|guide\s+to|best\s+way\s+to|rules?\s+(?:for|of)|principles?\s+of|why\s+(?:should|do|does))\b[^.\n]{0,48}\b(?:write|draft|rewrite|edit|revise|polish|translate|render)\b/i
const MODAL_DISCUSSION = /(?:可以|能够|会|应|应该|需要|值得|适合|是不是|是否|为何|为什么|如何|怎么|怎样)[^。！？\n]{0,12}?(?:用来?|被|能|可以)?(?:写(?!作)|改写|润色|翻译|修改|编辑|校对|修订)/i

const SCP_MENTION = /\bSCP\b|基金会/i
const SCP_OBJECT = /\bSCP\b|基金会|SCP\s*[-–—]\s*(?:\d+|[Xx]{2,})/i
// A user can announce a forthcoming SCP writing task before sending the text.
// This is remembered as intent but does not activate the style until the text
// is actually requested or delivered.
const SCP_PLANNED = /(?:我会|我将|待会|一会儿|稍后|等一下|接下来|之后|马上)[^。！？\n]{0,60}(?:SCP|基金会)[^。！？\n]{0,60}(?:翻译|改译|改写|改写|重写|润色|修改|编辑|校对|修订|撰写|起草|写(?!作|法|手|字|得))/i
// A follow-up to an established SCP task may only announce where the source
// was placed ("已经放了一篇 SCP-9016 到目录下"). The surrounding delivery verbs
// are checked narrowly so ordinary mentions of files do not activate style.
const DELIVERY_SIGNAL = /(?:已经|已)?\s*(?:放|传|存|发|贴|上传|保存|下载)(?:了|好|完|进|到|在|于)?[^。！？\n]{0,40}?(?:到|在|进|于)?[^。！？\n]{0,12}?(?:目录|文件夹|附件|聊天|对话|这里|下面)|原文[^。！？\n]{0,16}?(?:在|放|存|传)[^。！？\n]{0,16}?(?:目录|文件夹|附件|这里)/i

function cleanText(raw) {
  return String(raw ?? '').replace(/\r\n?/g, '\n').trim()
}

/**
 * Pure textual classification. Continuation depends on prior task state and
 * is handled by decide().
 */
export function classifyUserText(raw) {
  const text = cleanText(raw)
  const clinicalMentioned = new RegExp(CLINICAL, 'i').test(text)
  const revoked = NEGATIVE_CLINICAL.some((re) => re.test(text))
  const explicitMeta = clinicalMentioned && META_CLINICAL.some((re) => re.test(text))
  const explicit = !revoked && clinicalMentioned && !explicitMeta && EXPLICIT_REQUEST.some((re) => re.test(text))
  const globalStanding = explicit && GLOBAL_STANDING.some((re) => re.test(text))

  const hasWriteAction = WRITE_ACTION.test(text)
  const politeRequest = ZH_POLITE_REQUEST.test(text)
  const startRequest = ZH_START_REQUEST.test(text) || ZH_BA_REQUEST.test(text) || ZH_PRESENT_REQUEST.test(text) || ZH_OBJECT_START_REQUEST.test(text)
  const enRequest = EN_WRITE.test(text) && EN_REQUEST.test(text)
  const nearMeta = ZH_META_NEAR_ACTION.test(text) || EN_META_NEAR_ACTION.test(text)
  const scpMention = SCP_MENTION.test(text)
  const scpObject = SCP_OBJECT.test(text)
  const scpPlanned = !revoked && SCP_PLANNED.test(text)
  const scpDelivery = !revoked && DELIVERY_SIGNAL.test(text)

  // Direct request first; a bare "write SCP..." with no request marker and a
  // nearby how-to/meta phrase is a discussion, not an editing task.
  let scpWriting = false
  if (!revoked && scpMention && (hasWriteAction || EN_WRITE.test(text))) {
    if (politeRequest || enRequest) {
      scpWriting = true
    } else if (startRequest && !nearMeta && !MODAL_DISCUSSION.test(text)) {
      scpWriting = true
    }
  }

  // Explicit clinical requests for non-SCP writing may also start a task that
  // a short "continue" can resume. Non-writing explanations do not persist.
  const explicitWritingTask = explicit && (hasWriteAction || EN_WRITE.test(text))

  return {
    textLength: text.length,
    explicit,
    revoked,
    explicitMeta,
    scpWriting,
    scpMention,
    scpObject,
    scpPlanned,
    scpDelivery,
    hasWriteAction,
    explicitWritingTask,
    globalStanding,
    continuation: isContinuation(text),
  }
}

const ZH_CONTINUATION = /^\s*(?:(?:好(?:的)?|行|可以|嗯|对)[，,。\s]*)?(?:请)?(?:继续|接着|往下|下一段|下一节|下一条|下一部分|再(?:翻译|翻|译|写|改|润色|校对|修改|编辑)(?:一下)?|把第.{0,8}(?:段|节|部分|条)|剩下的|剩余的|其余|照这样|按这个继续)/i
const EN_CONTINUATION = /^\s*(?:please\s+)?(?:continue|go\s+on|keep\s+going|proceed|next\s+(?:section|paragraph|part|chunk)|resume)\b/i

export function isContinuation(raw) {
  const text = cleanText(raw)
  return ZH_CONTINUATION.test(text) || EN_CONTINUATION.test(text)
}

/**
 * Apply one claimed human message batch to the per-session gate state.
 * A turn with no direct user text (for example a tool-result continuation)
 * must not call this function and must keep the existing state unchanged.
 */
export function decide(prev, classification) {
  const previous = prev ?? { active: false, task: null, standing: false }
  const c = classification
  let state = { active: false, task: previous.task ?? null, standing: previous.standing === true }
  let reason = 'not-triggered'
  let inject = false
  let retire = false

  if (c.revoked) {
    state = { active: false, task: null, standing: false }
    reason = 'revoked'
    retire = previous.active === true
  } else if (c.explicit) {
    state.active = true
    state.standing = previous.standing === true || c.globalStanding === true
    if (c.scpWriting) state.task = 'scp'
    else if (c.explicitWritingTask) state.task = 'explicit-writing'
    reason = c.scpWriting ? 'explicit-scp' : 'explicit-clinical'
    inject = true
  } else if (c.scpWriting) {
    state = { active: true, task: 'scp', standing: previous.standing === true }
    reason = 'scp-writing'
    inject = true
  } else if (state.standing) {
    state.active = true
    reason = 'explicit-standing'
    inject = true
  } else if (state.task !== null && (c.continuation || (state.task === 'scp' && c.scpDelivery))) {
    state.active = true
    reason = c.continuation ? `continuation-${state.task}` : 'scp-delivery'
    inject = true
  } else {
    state.active = false
    reason = 'not-triggered'
    retire = previous.active === true
  }

  return { state, reason, inject, retire }
}

/**
 * Reconstruct only the task intent (never an active style) from earlier direct
 * user messages when the Host reloaded the plugin mid-conversation. The gate
 * still requires a fresh trigger or a delivery/continuation signal to inject.
 */
export function seedStateFromHistory(rawTexts) {
  let state = { active: false, task: null, standing: false }
  for (const raw of (rawTexts ?? []).slice(-8)) {
    const c = classifyUserText(raw)
    if (c.revoked) {
      state = { active: false, task: null, standing: false }
      continue
    }
    if (c.explicit && c.globalStanding) state.standing = true
    if (c.scpWriting || c.scpPlanned) {
      state.task = 'scp'
    } else if (c.explicit && c.explicitWritingTask && state.task === null) {
      state.task = 'explicit-writing'
    }
  }
  return state
}
