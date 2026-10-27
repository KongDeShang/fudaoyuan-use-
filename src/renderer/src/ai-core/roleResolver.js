/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 角色与指代解析（v2.7.1 · B1）。
 *
 * 先分清“谁在说、对谁说、说谁”，再做业务路由。
 * 这里不猜业务事实：只负责把显式上下文能确定的指代替换掉，
 * 缺对象时返回一个明确的 missing，让上层只追问一次。
 */

import { clarificationFor, resolveQuestionContext } from './contextResolution'
import { extractStudentName } from './studentQuery'

const CLASS_REF = /(?:我们|咱们|我|本|这个|该)班(?:级|里)?|班里/g
const MY_CLASS_SCOPE = /我的班|我带的班|我班|我带班/
const CLASS_OWNER_REF = /你们班|你的班|你的班级|你带的班|你们班级/
const STUDENT_REF = /这个学生|这名学生|该生|那个学生|那名学生|(?<!其)他(?!人|们)|(?<!其)她(?!人|们)/g
const MY_STUDENT_SCOPE = /我的学生|我带的学生|我这边的学生|我的学生里|我学生/
const COLLAB_REF = /我们一起|我们俩|咱们一起|你和我/
const ASSISTANT_HISTORY_REF = /你刚才说|你刚才提到|你刚才回答|你之前说|你说的/
const USER_HISTORY_REF = /我刚才问|我刚才说|我上次问|我之前问|我刚才提|咱们刚才看|还记得.*(?:问|说)/
const META_QUESTION = /这句话是什么意思|什么意思|还记得|你刚才说|我刚才问/
const HISTORY_CONTENT_QUESTION = /你刚才说的那个人是谁|你刚才说的是谁|我刚才问的.*(?:班级|班).*(?:哪个|是什么|是啥)|你刚才说.+(?:吗|么)|咱们刚才看的是哪个学生|还记得.*(?:问|说)/

/** @param {any} store */
function knownClasses(store) {
  return [...new Set((/** @type {any[]} */ (store?.students) || []).map(s => s && s.class).filter(Boolean))]
    .map(String)
    .sort((a, b) => b.length - a.length)
}

/** @param {any} store */
function knownStudents(store) {
  return [...new Set((/** @type {any[]} */ (store?.students) || []).map(s => s && s.name).filter(Boolean))]
    .map(String)
    .sort((a, b) => b.length - a.length)
}

/**
 * @param {any} q
 * @param {any} store
 */
function findClass(q, store) {
  return knownClasses(store).find(c => q.includes(c)) || ''
}

/**
 * 纠正句里“最后真正要查的人”优先于句中先出现的旧对象。
 * 只在明确出现纠正标记时启用，不影响普通的多人对比。
 * @param {any} q
 * @param {any} store
 */
function findCorrectedStudent(q, store) {
  const names = knownStudents(store)
  if (names.length < 2) return null
  const escaped = names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const patterns = [
    new RegExp(`(?:不是|先不查|先不看|不看)\\s*(${escaped})\\s*[，,；;]?\\s*(?:而是|是|换成|改成|要查|查|看|问)\\s*(${escaped})`),
    new RegExp(`(?:之前|刚才)(?:问|查|看|说)的?是\\s*(${escaped})[\\s\\S]*?(?:现在|改成|换成)(?:问|查|看|要)?\\s*(${escaped})`),
    new RegExp(`(?:查到|说的是)\\s*(${escaped})[\\s\\S]*?(?:换成|改成|现在查|现在问)\\s*(${escaped})`),
    new RegExp(`(?:我说的是|我要查|我问的是)\\s*(${escaped})[\\s\\S]*?不是\\s*(${escaped})`)
  ]
  for (const re of patterns) {
    const m = q.match(re)
    if (!m) continue
    const swapped = /我说的是|我要查|我问的是/.test(m[0])
    const keep = swapped ? m[1] : m[2]
    const drop = swapped ? m[2] : m[1]
    return { keep, drop }
  }
  return null
}

/** @param {any} message */
function messageText(message) {
  if (!message || typeof message !== 'object') return ''
  return String(message.content || message.shown || message.authority || '')
}

/**
 * 从上一条真正提到对象的会话消息里承接。
 *
 * 最近一条提到对象的消息如果同时出现多个候选，视为“仍不明确”，
 * 不再向更早消息里翻，避免把一次多人对比误接成其中某一个人。
 * @param {any} history
 * @param {any} store
 * @param {any} kind
 */
export function previousObject(history, store, kind) {
  const values = kind === 'class' ? knownClasses(store) : knownStudents(store)
  if (!values.length) return { value: '', message: null }
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const raw = messageText(history[i])
    if (!raw) continue
    const visible = protectQuotes(raw).text
    const hits = values.filter(v => visible.includes(v))
    if (hits.length === 1) return { value: hits[0], message: history[i] }
    if (hits.length > 1) return { value: '', message: null }
  }
  return { value: '', message: null }
}

/** @param {any} text */
function protectQuotes(text) {
  /** @type {string[]} */
  const parts = []
  const protectedText = String(text || '').replace(
    /```[\s\S]*?```|`[^`\n]*`|“[^”]*”|「[^」]*」|『[^』]*』|‘[^’]*’/g,
    (m) => {
      const token = `\u0000Q${parts.length}\u0000`
      parts.push(m)
      return token
    }
  )
  return { text: protectedText, parts }
}

/**
 * @param {any} text
 * @param {string[]} parts
 */
function restoreQuotes(text, parts) {
  let out = String(text || '')
  for (let i = 0; i < parts.length; i += 1) {
    out = out.split(`\u0000Q${i}\u0000`).join(parts[i])
  }
  return out
}

/**
 * @param {string} question
 * @param {{context?:Record<string, any>, store?:Record<string, any>, history?:Array<any>}} [opts]
 */
export function analyzeRoles(question, opts = {}) {
  const original = String(question || '').trim()
  const context = opts.context || {}
  const store = opts.store || {}
  const history = Array.isArray(opts.history) ? opts.history : []
  const protectedQ = protectQuotes(original)
  const visible = protectedQ.text
  const className = String(context.className || '').trim()
  const studentName = String(context.studentName || '').trim()
  const explicitClass = findClass(visible, store)
  const correction = findCorrectedStudent(visible, store)
  const explicitStudent = correction ? correction.keep : extractStudentName(visible, store?.students || [])
  const hasClassRef = CLASS_REF.test(visible) || MY_CLASS_SCOPE.test(visible)
  CLASS_REF.lastIndex = 0
  const hasStudentRef = STUDENT_REF.test(visible)
  STUDENT_REF.lastIndex = 0
  const hasClassOwnerRef = CLASS_OWNER_REF.test(visible)
  const hasMyStudentScope = MY_STUDENT_SCOPE.test(visible)
  const hasCollabRef = COLLAB_REF.test(visible)
  const assistantHistoryRef = ASSISTANT_HISTORY_REF.test(visible)
  const userHistoryRef = USER_HISTORY_REF.test(visible)
  const isMeta = META_QUESTION.test(visible)
  const hasAssistantHistory = history.some(m => m && (m.role === 'assistant' || m.role === 'model'))
  const hasUserHistory = history.some(m => m && m.role === 'user')
  const previousClass = previousObject(history, store, 'class')
  const previousStudent = previousObject(history, store, 'student')

  const reasons = []
  const missing = []
  const references = []

  if (explicitClass) references.push({ type: 'class', value: explicitClass, source: 'explicit' })
  if (hasClassRef && className) references.push({ type: 'class', value: className, source: 'context' })
  else if (hasClassRef && previousClass.value) references.push({ type: 'class', value: previousClass.value, source: 'history' })
  else if (hasClassRef) missing.push('class')

  if (explicitStudent) references.push({ type: 'student', value: explicitStudent, source: correction ? 'correction' : 'explicit' })
  else if (hasStudentRef && studentName) references.push({ type: 'student', value: studentName, source: 'context' })
  else if (hasStudentRef && previousStudent.value) references.push({ type: 'student', value: previousStudent.value, source: 'history' })
  else if (hasStudentRef) missing.push('student')

  if (hasClassOwnerRef) {
    missing.push('class-owner')
    reasons.push('“你们班/你的班”不能直接解释成 AI 有班级')
  }
  if ((assistantHistoryRef || userHistoryRef) && !correction) {
    const which = assistantHistoryRef ? 'assistant' : 'user'
    const hasHistory = which === 'assistant' ? hasAssistantHistory : hasUserHistory
    if (!hasHistory) missing.push('history')
    references.push({ type: 'history', value: which, source: hasHistory ? 'history' : 'missing' })
    reasons.push(which === 'assistant' ? '指向上一轮助手回答' : '指向上一轮用户问题')
  }
  if (isMeta && !hasAssistantHistory && !hasUserHistory) {
    missing.push('intent')
    reasons.push('是在询问引用/历史内容，不是直接业务查询')
  }
  if (hasCollabRef) reasons.push('“我们/你和我”是协作关系，不是班级')
  if (correction) reasons.push(`用户纠正了对象：${correction.drop} → ${correction.keep}`)

  // 我的学生/我带的学生是用户的工作范围，不要求当前选中班级。
  const uniqMissing = [...new Set(missing)]
  let normalized = visible
  const resolvedClass = hasClassRef ? (className || previousClass.value) : ''
  if (resolvedClass) {
    normalized = normalized
      .replace(CLASS_REF, resolvedClass)
      .replace(/(?:我的班)/g, resolvedClass)
  }
  const resolvedStudent = explicitStudent || (hasStudentRef ? studentName || previousStudent.value : '')
  if (correction) {
    for (const name of knownStudents(store)) {
      if (name !== correction.keep) normalized = normalized.split(name).join('')
    }
  }
  if (resolvedStudent) {
    normalized = normalized.replace(STUDENT_REF, resolvedStudent)
    STUDENT_REF.lastIndex = 0
  }
  normalized = resolveQuestionContext(normalized, {
    ...context,
    className: resolvedClass || context.className,
    studentName: resolvedStudent || context.studentName
  }).question
  normalized = restoreQuotes(normalized, protectedQ.parts)

  const historyKind = assistantHistoryRef ? 'assistant' : (userHistoryRef ? 'user' : '')
  const historyObject = historyKind === 'assistant'
    ? (previousStudent.value
      ? { kind: 'student', value: previousStudent.value, message: previousStudent.message }
      : (previousClass.value ? { kind: 'class', value: previousClass.value, message: previousClass.message } : null))
    : (previousClass.value
      ? { kind: 'class', value: previousClass.value, message: previousClass.message }
      : (previousStudent.value ? { kind: 'student', value: previousStudent.value, message: previousStudent.message } : null))

  return {
    speaker: 'user',
    addressee: 'assistant',
    normalized,
    missing: uniqMissing,
    missingOne: uniqMissing[0] || '',
    references,
    reasons,
    hasMyStudentScope,
    hasCollabRef,
    historyRef: historyKind,
    historyObject,
    historyQuestion: HISTORY_CONTENT_QUESTION.test(visible)
  }
}

/** 角色层专属追问。
 * @param {any} missing
 */
export function roleClarificationFor(missing) {
  if (missing === 'class-owner') return '你是指你带的班吗？'
  if (missing === 'history') return '我这边没有找到上一条对应内容。你是指哪位学生，还是哪件事？'
  if (missing === 'intent') return '这句是在引用或确认上一轮内容吧？你想问引用本身，还是让我按当前对象查？'
  return clarificationFor(missing)
}
