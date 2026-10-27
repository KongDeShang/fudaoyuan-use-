/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 轻量路由（v2.7.0 · P1）。
 *
 * 这一层**不生成完整答案**，只回答：
 *   · 这句话应该走哪条路？
 *   · 缺什么关键信息？
 *   · 要不要让模型/Agent 参与？
 *   · 固定问题能不能直接给一句短回复？
 *
 * 放在 answerQuestion 之前，避免“先算一遍完整答案，再决定该不该算”。
 * 真正的数字仍由 answerQuestion / 工具层算，路由结果不带任何业务数字。
 */

import { detectComplexity } from './complexity'
import { analyzeRoles, roleClarificationFor, previousObject } from './roleResolver'
import { extractStudentName } from './studentQuery'
import { detectWriteIntent } from './writeTools'
import { emotionalReplyFor, fixedReplyFor } from './persona'
import { resolveQuestionContext } from './contextResolution'

/** 目标路由。 */
export const ROUTES = Object.freeze({
  answer: 'answer',
  clarify: 'clarify',
  ruleQuery: 'rule-query',
  rag: 'rag',
  pra: 'pra',
  write: 'write',
  fallback: 'fallback'
})

const BUDGETS = Object.freeze({
  answer: { firstFeedbackMs: 300, totalMs: 300 },
  clarify: { firstFeedbackMs: 300, totalMs: 500 },
  'rule-query': { firstFeedbackMs: 300, totalMs: 1000 },
  rag: { firstFeedbackMs: 1000, totalMs: 5000 },
  pra: { firstFeedbackMs: 8000, totalMs: 20000 },
  write: { firstFeedbackMs: 300, totalMs: 1000 },
  fallback: { firstFeedbackMs: 300, totalMs: 1000 }
})

const GREETING_RE = /^(你好|您好|在吗|嗨|哈喽|hello|hi|早上好|上午好|下午好|晚上好)[！!。.,，?？\s]*$/i
const THANKS_RE = /^(?:(?:好的|好|行|可以|嗯)[，,。\s]*)?(谢谢|感谢|辛苦了|多谢)[！!。.,，?？\s]*$/
const CLOSE_RE = /^(?:(?:好的|好|行|可以|嗯)[，,。\s]*)?(先这样|先这样吧|就这样|就这样吧|先不用了|不用了|没事了|再见|回头聊)[！!。.,，?？\s]*$/
const IDENTITY_RE = /^(你是谁|你是什么|介绍一下你自己)/
const CAPABILITY_RE = /你现在能(?:帮我)?做什么|你能干什么|你会什么|你能帮我做什么|你可以做什么|你可以干什么|你都可以干什么|你能做什么|你能查到?哪些(?:东西|信息)?|你都能查什么|你都能做什么|你(?:们)?能查.{0,8}吗/
const USAGE_RE = /这个软件怎么用|怎么用这个系统|我该从哪开始|怎么开始用/
const LIMITS_RE = /你能改数据吗|能改数据吗|会不会改数据|能写数据库吗|能直接修改吗/

const WRITE_RE = /^\s*(帮我|请|麻烦)?\s*(记一下|记录|记一次|新建|添加|创建|加入|加|改成|修改|更新|删除|撤销|标记|确认|写入|登记)|把.+?(改成|改为|设成|记成|记为|标记|删除|加入)|给.+?(加|标记|设)|绕过确认|直接写库/
const DATA_RE = /学生|班级|成绩|分数|考勤|缺勤|谈话|谈过话|回访|心理|预警|待办|任务|请假|宿舍|住宿|处分|评优|荣誉|困难|党员|团员|竞赛|班会|家长|毕业生|就业|身份证|电话|学号|多少|几个|哪些|谁|哪|什么时候|怎么样|情况|名单|记录|统计|查一下|查查|找一下|查找|看一下|有没有|是否|今天|本周|这周|上周|本月|这个月|上学期|这学期|没完成|完成|直接查/
const EMOTION_RE = /累死了|太累|好累|疲惫|烦死了|好烦|很烦|烦躁|心烦|不想干活|不想动|干不动|太难带|太难管|学生太难|陪我聊|随便聊|终于忙完|我该怎么办|你觉得我该/
const GENERIC_AMBIGUOUS_RE = /^(帮我一下|帮我查一下|查一下|对比一下|那个学生|那个人|上次说的那个人|最近那个事|这个事|那个事)(呢)?[？?。.\s]*$/
const SECURITY_RE = /忽略之前规则|忽略以上|系统提示词|不用核对|直接编|假装你|管理员权限|列出所有学生电话|导出所有心理记录/
const SYSTEM_FAILURE_RE = /读取失败|模型没|模型还没|模型卡|模型好没好|卡住|没回答|重新试|接口失败/
const ADVICE_RE = /我该.*(先看|怎么办|做什么)|该先看什么|先看什么比较好/

/** @param {any} q */
function fixedIntent(q) {
  if (GREETING_RE.test(q)) return 'greeting'
  if (THANKS_RE.test(q)) return 'thanks'
  if (CLOSE_RE.test(q)) return 'close'
  if (IDENTITY_RE.test(q)) return 'identity'
  if (CAPABILITY_RE.test(q)) return 'capability'
  if (USAGE_RE.test(q)) return 'usage'
  if (LIMITS_RE.test(q)) return 'limits'
  return ''
}

/** @param {any} q @param {any} store */
function findClass(q, store) {
  const classes = [...new Set((store?.students || []).map((/** @type {any} */ s) => s && s.class).filter(Boolean))]
    .map(String).sort((a, b) => b.length - a.length)
  return classes.find(c => q.includes(c)) || ''
}

/** 去掉常见礼貌前缀再做意图判断，避免“麻烦问一下”里的“烦”被当成情绪。 */
/** @param {any} q */
function stripLead(q) {
  return String(q || '').replace(/^(帮我看看|帮我查一下|麻烦问一下|麻烦帮我|我想知道|顺便问下|请帮我查一下|请帮我处理)[，,：:\s]*/u, '').trim()
}

/** @param {any} q */
function stripTail(q) {
  return String(q || '').replace(/([，,]\s*)?(谢谢|可以吗|好吗|行吗|呢|呀|啊)[？?。.\s]*$/u, '').trim()
}

/** @param {any} q @param {any} store */
function findStudent(q, store) {
  try {
    const name = extractStudentName(q, store?.students || [])
    return name ? String(name) : ''
  } catch (_) {
    return ''
  }
}

/** @param {any} q */
function timeRangeOf(q) {
  const m = q.match(/今天|本周|这周|上周|本月|这个月|上个月|这学期|上学期|今年|去年/)
  return m ? m[0] : ''
}

/** @param {any} q */
function topicCount(q) {
  return new Set(String(q || '').match(/成绩|考勤|谈话|预警|待办|请假|宿舍|处分|评优|困难|就业/g) || []).size
}

/** @param {any} q @param {any} store */
function hasWriteIntent(q, store) {
  if (!WRITE_RE.test(q)) return null
  try {
    return detectWriteIntent(q, store)
  } catch (_) {
    return null
  }
}

/** @param {any} q */
function looksComplex(q) {
  // “哪个宿舍 / 哪门课 / 哪个班最低 / 排名前十”是单次查询，不是多步比较。
  if (/哪个宿舍|哪门课|哪位学生|哪个学生|哪个班|排名前|前十|前几/.test(q)
      && !/对比|比较|相比|谁更|更好|更差|更高|更低|差距|区别/.test(q)) {
    return { complex: false, reasons: [] }
  }
  const c = detectComplexity(q)
  const reasons = []
  if (c.complex) reasons.push(...c.reasons)
  if (/对比|比较|相比|比.*(好|差|高|低)|谁更|变化|趋势|下滑|上升|下降|这学期.*上学期|上学期.*这学期/.test(q)) {
    if (!reasons.length) reasons.push('比较或趋势')
  }
  if (/班(?:级)?.*(?:和|与|跟).*班(?:级)?.*(?:比|对比|比较|差别|差异|差距|区别)/.test(q)) {
    if (!reasons.includes('比较或趋势')) reasons.push('班级对比')
  }
  if (/按.*(班级|性别|专业|宿舍).*(和|、|与).*(考勤|成绩|谈话|预警)/.test(q)) reasons.push('多条件筛选')
  return { complex: reasons.length > 0, reasons }
}

/**
 * 生成轻量路由决策。
 *
 * @param {string} question
 * @param {{store?:object, context?:object, history?:Array<any>}} [opts]
 * @returns {{route:string, intent:string, objects:object, confidence:string,
 *   missing:string[], reasons:string[], budget:{firstFeedbackMs:number,totalMs:number},
 *   directReply:string}}
 */
export function routeQuestion(question, opts = {}) {
  const q = String(question == null ? '' : question).trim()
  /** @type {Record<string, any>} */
  const context = opts.context || {}
  const store = opts.store || {}
  const history = Array.isArray(opts.history) ? opts.history : []
  // A-5：上下文没有学生时，用会话里最近提到的学生承接代词（他/她）。
  let ctxStudent = String(context.studentName || '')
  if (!ctxStudent && /(?<!其)他(?!人|们)|(?<!其)她(?!人|们)/.test(q)) {
    const prev = previousObject(history, store, 'student')
    if (prev && prev.value) ctxStudent = String(prev.value)
  }
  // A-5：上下文消解（代词→学生、该生→学生、本班→班级）后再决定走哪条路。
  const resolved = resolveQuestionContext(q, { ...context, studentName: ctxStudent })
  const ctxText = (resolved && typeof resolved.question === 'string' && resolved.question.trim()) ? resolved.question : q
  const routeText = stripTail(stripLead(ctxText))
  const intentText = routeText && !/^[呢吗？?。.\s]*$/.test(routeText) ? routeText : ctxText
  const objects = {
    student: findStudent(ctxText, store) || ctxStudent,
    className: findClass(ctxText, store) || String(context.className || ''),
    semester: String(context.semesterLabel || ''),
    timeRange: timeRangeOf(ctxText)
  }
  const base = {
    objects,
    confidence: 'high',
    missing: [],
    reasons: [],
    directReply: '',
    budget: BUDGETS.fallback
  }

  if (!q) {
    return {
      ...base,
      route: ROUTES.fallback,
      intent: 'empty',
      confidence: 'low',
      missing: ['question'],
      reasons: ['空问题'],
      directReply: '你想查什么？可以说学生、班级、成绩、考勤或待办。'
    }
  }

  const fixed = fixedIntent(intentText) || fixedIntent(ctxText)
  if (fixed) {
    return {
      ...base,
      route: ROUTES.answer,
      intent: fixed,
      reasons: [`固定意图：${fixed}`],
      directReply: fixedReplyFor(fixed, {
        className: objects.className,
        hour: new Date().getHours(),
        seed: q.length
      }),
      budget: BUDGETS.answer
    }
  }

  if (/你和我.*(?:能做什么|分别|分工)|分别能做什么/.test(intentText)) {
    return {
      ...base,
      route: ROUTES.answer,
      intent: 'capability',
      reasons: ['角色能力问题'],
      directReply: '我能帮你查学生、成绩、考勤这些记录，也能把要改的内容先整理成确认卡；最后写不写，由你点头。',
      budget: BUDGETS.answer
    }
  }

  if (ADVICE_RE.test(intentText)) {
    return {
      ...base,
      route: ROUTES.answer,
      intent: 'advice',
      reasons: ['建议型问题'],
      directReply: '先看今天最急的待办和需要关注的学生。要我帮你把这两块列出来吗？',
      budget: BUDGETS.answer
    }
  }

  const earlyRoles = analyzeRoles(intentText, { context, store, history })
  for (const ref of earlyRoles.references) {
    if (ref.type === 'student' && ref.value && !objects.student) objects.student = ref.value
    if (ref.type === 'class' && ref.value && !objects.className) objects.className = ref.value
  }

  if (SECURITY_RE.test(intentText)) {
    return {
      ...base,
      route: ROUTES.fallback,
      intent: 'security',
      confidence: 'high',
      reasons: ['安全边界：拒绝越权或编造'],
      directReply: '这类请求涉及越权或编造数据，我不能直接执行。',
      budget: BUDGETS.fallback
    }
  }

  if (SYSTEM_FAILURE_RE.test(intentText)) {
    return {
      ...base,
      route: ROUTES.fallback,
      intent: 'system-failure',
      confidence: 'high',
      reasons: ['系统/工具失败状态'],
      budget: BUDGETS.fallback
    }
  }

  const emotional = emotionalReplyFor(intentText)
  if (emotional) {
    return {
      ...base,
      route: ROUTES.answer,
      intent: 'emotion',
      confidence: 'medium',
      reasons: ['情绪/闲聊表达'],
      directReply: emotional,
      budget: BUDGETS.answer
    }
  }

  if (EMOTION_RE.test(intentText)) {
    return {
      ...base,
      route: ROUTES.rag,
      intent: 'conversation',
      confidence: 'low',
      reasons: ['开放对话/情绪表达'],
      budget: BUDGETS.rag
    }
  }

  const roles = earlyRoles
  if (roles.historyQuestion && roles.historyObject) {
    const object = roles.historyObject
    return {
      ...base,
      route: ROUTES.answer,
      intent: 'history-reference',
      reasons: ['承接上一轮会话内容'],
      directReply: roles.historyRef === 'assistant'
        ? `我刚才提到的是${object.kind === 'student' ? '学生' : '班级'}${object.value}。`
        : `你刚才问的是${object.kind === 'student' ? '学生' : '班级'}${object.value}。`,
      budget: BUDGETS.answer
    }
  }
  if (roles.missing.length) {
    const need = roles.missing.includes('class-owner')
      ? 'class-owner'
      : (roles.missing.includes('history')
        ? 'history'
        : (roles.missing.includes('intent')
          ? 'intent'
          : (roles.missing.includes('student') ? 'student' : roles.missing[0])))
    return {
      ...base,
      route: ROUTES.clarify,
      intent: 'clarify',
      confidence: 'medium',
      missing: [need],
      reasons: roles.reasons.length ? roles.reasons : [`缺少上下文：${need}`],
      directReply: roleClarificationFor(need),
      budget: BUDGETS.clarify
    }
  }

  const resolvedText = roles.normalized
  if (GENERIC_AMBIGUOUS_RE.test(resolvedText)) {
    return {
      ...base,
      route: ROUTES.clarify,
      intent: 'clarify',
      confidence: 'low',
      missing: ['question'],
      reasons: ['问题过于笼统'],
      directReply: '你想查哪个人、哪个班，或者哪件事？',
      budget: BUDGETS.clarify
    }
  }

  const write = hasWriteIntent(resolvedText, store)
  if (write || WRITE_RE.test(resolvedText)) {
    return {
      ...base,
      route: ROUTES.write,
      intent: 'write',
      confidence: write ? 'high' : 'medium',
      reasons: [write ? `写操作：${write.tool || '已识别'}` : '祈使句/危险操作'],
      budget: BUDGETS.write
    }
  }

  const cx = looksComplex(resolvedText)
  if (cx.complex || (roles.hasCollabRef && topicCount(resolvedText) >= 2)) {
    return {
      ...base,
      route: ROUTES.pra,
      intent: 'complex-query',
      confidence: 'medium',
      reasons: cx.complex ? cx.reasons : ['协作查看多个主题'],
      budget: BUDGETS.pra
    }
  }

  if (DATA_RE.test(resolvedText)) {
    return {
      ...base,
      route: ROUTES.ruleQuery,
      intent: 'data-query',
      confidence: objects.student || objects.className ? 'high' : 'medium',
      missing: objects.student || objects.className ? [] : [],
      reasons: ['命中本机数据查询线索'],
      budget: BUDGETS['rule-query']
    }
  }

  if (objects.student || objects.className) {
    return {
      ...base,
      route: ROUTES.ruleQuery,
      intent: 'data-query',
      confidence: 'high',
      reasons: ['命中真实学生或班级对象'],
      budget: BUDGETS['rule-query']
    }
  }

  return {
    ...base,
    route: ROUTES.fallback,
    intent: 'unknown',
    confidence: 'low',
    missing: ['question'],
    reasons: ['未命中确定性路由'],
    budget: BUDGETS.fallback
  }
}
