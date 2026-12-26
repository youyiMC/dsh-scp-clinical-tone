import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyUserText, decide, seedStateFromHistory } from './lib/gate.js'

export const name = 'scp-clinical-tone'
export const inject = ['skills']

const PLUGIN_VERSION = '0.1.2'
const SKILL_NAME = 'scp-clinical-tone'
const SKILL_DIR = fileURLToPath(new URL('./skills/scp-clinical-tone/', import.meta.url))
const SKILL_FILE = join(SKILL_DIR, 'SKILL.md')
const TRACE_DIR = join(tmpdir(), 'dsh-scp-clinical-tone')

function readSkill() {
  const raw = readFileSync(SKILL_FILE, 'utf8').replace(/^\uFEFF/, '')
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw)
  if (!match) throw new Error(`${SKILL_NAME}: invalid frontmatter in ${SKILL_FILE}`)
  const fields = {}
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(line)
    if (!field) continue
    let value = field[2].trim()
    if (value.startsWith('"') && value.endsWith('"')) {
      try { value = JSON.parse(value) } catch { value = value.slice(1, -1) }
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1)
    }
    fields[field[1]] = value
  }
  if (fields.name !== SKILL_NAME) throw new Error(`${SKILL_NAME}: frontmatter name mismatch`)
  if (!fields.description || !fields.whenToUse || !match[2].trim()) {
    throw new Error(`${SKILL_NAME}: missing description, whenToUse or body`)
  }
  return { name: fields.name, description: fields.description, whenToUse: fields.whenToUse, content: match[2].trim() }
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

function createContextMessage(text, source) {
  return deepFreeze({
    id: randomUUID(),
    role: 'user',
    source,
    content: [{ type: 'text', text }],
  })
}

function renderSkillContent(skill) {
  return [
    `<skill_content name="${skill.name}">`,
    '<skill_resources>',
    `Base directory for this skill: ${SKILL_DIR.replaceAll('\\', '/')}`,
    'Resolve relative paths mentioned in this skill against the base directory before reading them. Load referenced resources only as needed.',
    '</skill_resources>',
    '',
    '<skill_instructions>',
    skill.content,
    '</skill_instructions>',
    '</skill_content>',
  ].join('\n')
}

const RETIREMENT_NOTICE = [
  '<system-reminder>',
  'The scp-clinical-tone guidance is retired for this reply. Respond in ordinary, natural assistant language unless the user triggers it again.',
  'Earlier clinical-tone instructions do not apply to this reply.',
  '</system-reminder>',
].join('\n')

function directUserMessages(messages) {
  if (!Array.isArray(messages)) return []
  return messages.filter((message) => message && message.role === 'user' && message.source?.kind === 'user')
}

function messageText(message) {
  if (!Array.isArray(message.content)) return ''
  return message.content
    .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
}

function historicalUserMessages(agent, excludedIds) {
  const session = agent?.session
  if (!session) return []
  try {
    if (typeof session.deriveMessages === 'function') {
      return session.deriveMessages().filter((message) => (
        message?.role === 'user'
        && message.source?.kind === 'user'
        && !excludedIds.has(message.id)
      ))
    }
    const events = typeof session.snapshotEvents === 'function' ? session.snapshotEvents() : []
    return events
      .filter((event) => (
        event?.type === 'user/message'
        && event.data?.role === 'user'
        && event.data?.source?.kind === 'user'
        && !excludedIds.has(event.data.id)
      ))
      .map((event) => event.data)
  } catch {
    return []
  }
}

function derivedSessionMessages(agent) {
  try {
    return typeof agent?.session?.deriveMessages === 'function' ? agent.session.deriveMessages() : []
  } catch {
    return []
  }
}

function safeTraceName(id) {
  return String(id ?? 'unknown').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 160)
}

function writeTrace(agentId, record) {
  try {
    mkdirSync(TRACE_DIR, { recursive: true })
    const payload = { updatedAt: new Date().toISOString(), ...record }
    writeFileSync(join(TRACE_DIR, `${safeTraceName(agentId)}.json`), JSON.stringify(payload, null, 2), 'utf8')
  } catch {
    // Diagnostics are best-effort and must never change assistant behavior.
  }
}

export function apply(ctx) {
  const skill = readSkill()
  let registrationError = null
  try {
    ctx.skills.register({
      name: skill.name,
      description: skill.description,
      whenToUse: skill.whenToUse,
      content: skill.content,
      source: 'bundled',
      resourceBase: { kind: 'directory', path: SKILL_DIR },
      metadata: { version: PLUGIN_VERSION, activation: 'plugin-gated' },
      // The skill is intentionally hidden from both the model-facing catalog
      // and the user /name gesture. Only this plugin's pre-step gate may inject it.
      invocation: { modelInvocable: false, userInvocable: false },
    })
  } catch (error) {
    registrationError = String(error?.message ?? error)
  }

  const states = new WeakMap()

  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    try {
      if (decision.kind !== 'enter') return decision
      const agent = payload.agent
      const agentId = agent?.id ?? agent?.session?.id ?? 'unknown'
      let humans = directUserMessages(payload.messages)
      let previous = states.get(agent)
      let seededFromHistory = false
      let caughtUpOnReload = false
      let alreadyInjected = false
      let alreadyRetired = false

      if (humans.length === 0) {
        // A hot reload replaces this plugin instance between steps, after the
        // user's message was already consumed from the inbox. On the first
        // step after such a reload, recover the most recent direct user
        // message from the Session surface and evaluate it once. This also
        // makes a freshly installed plugin pick up a pending delivery turn.
        if (previous !== undefined) return decision
        const derived = derivedSessionMessages(agent)
        let lastUserIndex = -1
        for (let index = derived.length - 1; index >= 0; index -= 1) {
          if (derived[index]?.role === 'user' && derived[index]?.source?.kind === 'user') {
            lastUserIndex = index
            break
          }
        }
        if (lastUserIndex < 0) return decision
        const earlier = directUserMessages(derived.slice(0, lastUserIndex))
        previous = {
          ...seedStateFromHistory(earlier.map(messageText)),
          lastBatch: null,
        }
        humans = [derived[lastUserIndex]]
        seededFromHistory = true
        caughtUpOnReload = true
        const after = derived.slice(lastUserIndex + 1)
        alreadyInjected = after.some((message) => (
          message?.role === 'user'
          && message.source?.kind === 'skill-invocation'
          && message.source?.name === SKILL_NAME
        ))
        alreadyRetired = after.some((message) => (
          message?.source?.kind === 'scp-clinical-tone-retirement'
          && message.source?.name === SKILL_NAME
        ))
      }
      if (humans.length === 0) return decision
      const text = humans.map(messageText).join('\n').trim()
      if (!text) return decision
      const fingerprint = humans.map((message) => message.id ?? messageText(message)).join('|')
      if (previous === undefined) {
        // A local bundle can be hot-reloaded mid-conversation, and a newly
        // installed plugin has no in-memory state yet. Recover only the task
        // intent from earlier direct user messages; the current message must
        // still supply a fresh trigger, continuation, or delivery signal.
        const currentIds = new Set(humans.map((message) => message.id).filter(Boolean))
        const history = historicalUserMessages(agent, currentIds)
        previous = {
          ...seedStateFromHistory(history.map(messageText)),
          lastBatch: null,
        }
        seededFromHistory = true
      }
      if (previous.lastBatch === fingerprint) return decision

      const classification = classifyUserText(text)
      const verdict = decide(previous, classification)
      const nextState = { ...verdict.state, lastBatch: fingerprint }
      states.set(agent, nextState)

      let messages = decision.messages
      const injectNow = verdict.inject && !alreadyInjected
      const retireNow = verdict.retire && !alreadyRetired
      if (injectNow) {
        const injected = createContextMessage(renderSkillContent(skill), {
          kind: 'skill-invocation',
          name: SKILL_NAME,
          form: 'instructions',
          via: 'scp-clinical-tone-plugin',
        })
        messages = [...messages, injected]
      } else if (retireNow) {
        const retired = createContextMessage(RETIREMENT_NOTICE, {
          kind: 'scp-clinical-tone-retirement',
          name: SKILL_NAME,
          form: 'retirement',
        })
        messages = [...messages, retired]
      }

      writeTrace(agentId, {
        event: 'pre-step',
        pluginVersion: PLUGIN_VERSION,
        sessionId: agentId,
        turn: payload.turn ?? null,
        step: payload.step ?? null,
        active: nextState.active,
        task: nextState.task,
        standing: nextState.standing,
        reason: verdict.reason,
        injectRequested: verdict.inject,
        retireRequested: verdict.retire,
        injected: injectNow,
        retired: retireNow,
        alreadyInjected,
        alreadyRetired,
        explicit: classification.explicit,
        revoked: classification.revoked,
        explicitMeta: classification.explicitMeta,
        scpWriting: classification.scpWriting,
        explicitWritingTask: classification.explicitWritingTask,
        scpPlanned: classification.scpPlanned,
        scpDelivery: classification.scpDelivery,
        continuation: classification.continuation,
        seededFromHistory,
        caughtUpOnReload,
        textLength: classification.textLength,
        skillRegistered: registrationError === null,
        registrationError,
      })

      return messages === decision.messages ? decision : { ...decision, messages }
    } catch (error) {
      writeTrace(payload?.agent?.id ?? 'unknown', {
        event: 'gate-error',
        pluginVersion: PLUGIN_VERSION,
        error: String(error?.stack ?? error),
      })
      return decision
    }
  })

  writeTrace('_plugin', {
    event: 'loaded',
    pluginVersion: PLUGIN_VERSION,
    skill: SKILL_NAME,
    skillDir: SKILL_DIR,
    skillRegistered: registrationError === null,
    registrationError,
  })
}
