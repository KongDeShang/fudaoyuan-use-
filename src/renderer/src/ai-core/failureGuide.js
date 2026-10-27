/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 结构化失败引导（v2.7.1 · B2）。
 *
 * 失败时先接住用户问的那件事，再说明原因，最后只给一个最接近的下一步。
 * 这一层只组织说法，不产生任何新事实、数字或姓名。
 */

import { FAILURE_CODES } from './failureReason'
import { extractStudentName } from './studentQuery'

const TOPIC_RULES = [
  { re: /奖学金|评优|荣誉|表彰|三好/, label: '评优记录', near: '评优记录', route: '/honor', routeLabel: '评优榜样' },
  { re: /竞赛|获奖|科创|比赛/, label: '竞赛记录', near: '竞赛记录', route: '/comp', routeLabel: '科创竞赛' },
  { re: /处分|违纪|记过|警告/, label: '处分记录', near: '处分记录', route: '/discipline', routeLabel: '记过处分' },
  { re: /家长|家访|家校/, label: '家长联系记录', near: '家长联系记录', route: '/pcontact', routeLabel: '家长联系' },
  { re: /心理|测评|问卷|抑郁|焦虑|危机/, label: '心理关注记录', near: '心理关注记录', route: '/psych', routeLabel: '心理摸排' },
  { re: /贷款|助学|资助|困难|贫困/, label: '资助与困难认定', near: '困难认定', route: '/finance', routeLabel: '家庭困难' },
  { re: /成绩|分数|挂科|补考|绩点/, label: '成绩', near: '成绩', route: '/scores', routeLabel: '成绩管理' },
  { re: /考勤|缺勤|旷课|迟到|早退/, label: '考勤', near: '考勤', route: '/attendance', routeLabel: '考勤管理' },
  { re: /谈话|谈心|约谈|回访/, label: '谈话记录', near: '谈话记录', route: '/talks', routeLabel: '谈心谈话' },
  { re: /待办|任务|逾期/, label: '待办', near: '待办', route: '/tasks', routeLabel: '工作任务' },
  { re: /请假|销假|离校|返校/, label: '请假记录', near: '请假记录', route: '/leave', routeLabel: '假期动向' },
  { re: /宿舍|寝室|公寓|查寝/, label: '宿舍记录', near: '宿舍记录', route: '/dorm', routeLabel: '宿舍管理' },
  { re: /就业|签约|毕业去向|落实率/, label: '就业去向', near: '就业去向', route: '/graduate', routeLabel: '毕业生就业' },
  { re: /预警|帮扶/, label: '学业预警', near: '预警记录', route: '/warnhelp', routeLabel: '学业预警' },
  { re: /电话|手机|身份证|学号|住址|家庭情况|基本信息|紧急联系人/, label: '基本信息', near: '基本信息', route: '/students', routeLabel: '学生档案' }
]

const GENERIC_OBJECT_WORDS = /^(那个|这个|上次|之前|刚才|那件|这件事|那件事|那个东西)/

/** @param {any} text */
function quote(text, max = 24) {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  if (!s) return ''
  return s.length > max ? `${s.slice(0, max)}…` : s
}

/** @param {any} store */
function knownClasses(store) {
  return [...new Set((/** @type {any[]} */ (store?.students) || []).map((/** @type {any} */ s) => s && s.class).filter(Boolean))]
    .map(String)
    .sort((a, b) => b.length - a.length)
}

/**
 * @param {any} question
 * @param {any} store
 */
function findClass(question, store) {
  return knownClasses(store).find(c => question.includes(c)) || ''
}

/**
 * @param {any} question
 * @param {any} store
 */
function findMentionedPerson(question, store) {
  const known = extractStudentName(question, store?.students || [])
  if (typeof known === 'string' && known) return known
  const m = String(question || '').match(
    /([\u4e00-\u9fa5]{2,4})的(?:电话|手机|身份证|学号|宿舍|成绩|考勤|谈话|处分|评优|荣誉|就业|心理|家长|记录|情况|资料|档案)/
  )
  if (!m) return ''
  const name = m[1]
  if (/^(这个|那个|本班|全班|学生|同学|班级|班里|我们|咱们|你们)/.test(name)) return ''
  return name
}

/**
 * @param {any} question
 * @param {any} store
 */
export function findUnresolvedClass(question, store) {
  const known = new Set(knownClasses(store))
  const matches = String(question || '').match(
    /[\u4e00-\u9fa5A-Za-z0-9]{2,12}班(?=的|成绩|分数|考勤|缺勤|谈话|宿舍|请假|处分|评优|荣誉|名单|情况|怎么样|有多少|人数|记录)/g
  ) || []
  for (const raw of matches) {
    const value = raw.replace(/^(在|查|看|问|是)/, '')
    if (/^(这个|那个|本|该|我们|咱们|你们|全班|班级|班里|哪个|几)班$/.test(value)) continue
    if (/^(哪|几|每|各|所有|全部|这些|那些|多少).*班$/.test(value)) continue
    if (!known.has(value)) return value
  }
  return ''
}

/** @param {any} question */
function findTopic(question) {
  return TOPIC_RULES.find(rule => rule.re.test(question)) || null
}

/**
 * @param {any} question
 * @param {any} student
 * @param {any} className
 */
function fallbackTopic(question, student, className) {
  let text = String(question || '')
  if (student) text = text.split(student).join('')
  if (className) text = text.split(className).join('')
  text = text
    .replace(/^(请|麻烦|帮我|帮忙|我想|想问|问一下|查一下|看看|看一下|查查)+/g, '')
    .replace(/^的+/, '')
    .replace(/(呢|吗|呀|啊|吧)[？?。.\s]*$/g, '')
    .replace(/[？?。.\s]+$/g, '')
    .trim()
  if (!text || GENERIC_OBJECT_WORDS.test(text)) return ''
  return quote(text, 18)
}

/**
 * @param {any} student
 * @param {any} className
 * @param {any} topic
 * @param {any} question
 */
function subjectLine(student, className, topic, question) {
  const topicText = topic || fallbackTopic(question, student, className)
  if (student && topicText) return `你问的是${student}的${topicText}。`
  if (className && topicText) return `你问的是${className}的${topicText}。`
  if (student) return `你问的是${student}的情况。`
  if (className) return `你问的是${className}的情况。`
  if (topicText) return `你问的是${topicText}。`
  const raw = quote(question, 22)
  return raw ? `我没完全接住「${raw}」。` : '我没完全接住这句话。'
}

/**
 * @param {any} code
 * @param {any} options
 */
function alternativeFor(code, { student, className, topicRule, topic } = {}) {
  if (code === FAILURE_CODES.studentNotFound) {
    return { line: '先去「学生档案」确认姓名，再回来问会更快。', action: { type: 'route', label: '打开学生档案', route: '/students' } }
  }
  if (code === FAILURE_CODES.classNotFound) {
    return { line: '可以先在顶部切换工作范围，或者直接说在册的班级名。', action: { type: 'route', label: '查看班级', route: '/' } }
  }
  if (code === FAILURE_CODES.missingContext) {
    return null
  }
  if (code === FAILURE_CODES.dataEmpty) {
    if (topicRule) {
      return {
        line: `可以先到「${topicRule.routeLabel}」补一条记录，再回来问。`,
        action: { type: 'route', label: `打开${topicRule.routeLabel}`, route: topicRule.route }
      }
    }
    return { line: '可以先补上相关记录，再回来问。', action: { type: 'route', label: '打开学生档案', route: '/students' } }
  }
  if (code === FAILURE_CODES.modelNotReady) {
    return { line: '先等几秒再问一次；这期间成绩、考勤、谈话这些仍可直接查。', action: null }
  }
  if (code === FAILURE_CODES.needsStrongerModel) {
    return { line: '可以先把问题缩小到一个人或一个班，再问一次。', action: null }
  }
  if (code === FAILURE_CODES.toolFailed) {
    return { line: '可以重试这次读取，或者先换一个更小的范围。', action: { type: 'retry', label: '重试', route: '' } }
  }
  if (code === FAILURE_CODES.timeout) {
    return { line: '可以再试一次，或者把问题拆小一点。', action: { type: 'retry', label: '再试一次', route: '' } }
  }
  if (code === FAILURE_CODES.securityBlocked) {
    return { line: '如果是正常查询，说清学生或班级和要查的记录即可。', action: null }
  }
  if (code === FAILURE_CODES.unparsed) {
    return {
      line: '也可以先从今天待办开始。',
      action: { type: 'ask', label: '看今天待办', value: '今天有哪些待办' }
    }
  }
  if (topicRule) {
    const near = topicRule.near
    if (student) {
      return {
        line: `我可以先查${student}的${near}，要看吗？`,
        action: { type: 'ask', label: `查${student}的${near}`, value: `${student}的${near}` }
      }
    }
    if (className) {
      return {
        line: `我可以先看${className}的${near}，要看吗？`,
        action: { type: 'ask', label: `看${className}的${near}`, value: `${className}的${near}` }
      }
    }
    return {
      line: `我可以先看${near}，要看吗？`,
      action: { type: 'ask', label: `看${near}`, value: near }
    }
  }
  if (student) {
    return {
      line: `我可以先查${student}已经登记过的记录，要看吗？`,
      action: { type: 'ask', label: `查${student}的记录`, value: `${student}的记录` }
    }
  }
  return {
    line: '可以带上学生姓名或班级，再把问题缩小一点。',
    action: null
  }
}

/**
 * @param {any} code
 * @param {any} missing
 * @param {any} options
 */
function questionFor(code, missing, { student, className, topic } = {}) {
  if (code === FAILURE_CODES.missingContext) {
    if (missing === 'student') return '你指的是哪位学生？'
    if (missing === 'class') return '你指的是哪个班？'
    if (missing === 'class-owner') return '你是指你自己带的班吗？'
    if (missing === 'history') return '你是指上一轮的哪位学生，还是哪件事？'
    return '你想查哪个人、哪个班，或者哪件事？'
  }
  if (code === FAILURE_CODES.unparsed) {
    if (student) return `你想查${student}的哪一类记录？`
    if (className) return `你想看${className}的哪一类情况？`
    if (topic) return `你想问的是${topic}的哪一部分？`
    return '你想查学生、成绩、考勤、谈话，还是待办？'
  }
  return ''
}

/**
 * @param {any} code
 * @param {any} options
 */
function reasonFor(code, { student, className, topicRule, topic, missing, question } = {}) {
  if (code === FAILURE_CODES.studentNotFound) return '学生档案里没有找到这个名字。'
  if (code === FAILURE_CODES.classNotFound) return '在册班级里没有找到这个班级。'
  if (code === FAILURE_CODES.dataEmpty) return `目前还没有${topicRule?.label || topic || '这类'}记录。`
  if (code === FAILURE_CODES.modelNotReady) return '本地模型还在加载，这句话先不硬猜。'
  if (code === FAILURE_CODES.needsStrongerModel) return '这句话对当前本地模型来说有点吃力。'
  if (code === FAILURE_CODES.toolFailed) return '这次读取没有成功。'
  if (code === FAILURE_CODES.timeout) return '这次等了一会儿还没跑完，先停下来了。'
  if (code === FAILURE_CODES.securityBlocked) return '涉及越权、编造或绕过确认的请求，我不能执行。'
  if (code === FAILURE_CODES.missingContext) {
    if (missing === 'student') return '还差一个学生对象。'
    if (missing === 'class') return '还差一个班级范围。'
    if (missing === 'class-owner') return '助手本身没有班级，不能替你虚构一个范围。'
    if (missing === 'history') return '上一轮没有可接着用的对象。'
    return '这句话还差一个能定位的对象或范围。'
  }
  if (code === FAILURE_CODES.unparsed) {
    if (student || className) return '这句话里还差具体要查哪一类记录。'
    return '这句话里还没有能直接查询的对象或主题。'
  }
  if (/原始问卷|原始测评|问卷原件/.test(question)) {
    return '本机不保存原始问卷，只保留必要的关注等级和说明。'
  }
  if (/贷款编号|助学贷款编号|身份证照片|家庭收入明细/.test(question)) {
    return `本机没有${topicRule?.label || '这类'}中的这个字段。`
  }
  if (topicRule) return `本机目前没有${topicRule.label}这类明细。`
  return '这句话没有落到本机已有的记录类型上。'
}

/**
 * @param {{code?:string, question?:string, store?:Record<string, any>, context?:Record<string, any>,
 *   missing?:string|string[], reason?:string}} [opts]
 */
export function buildFailureGuide(opts = {}) {
  const code = String(opts.code || FAILURE_CODES.unparsed)
  const question = String(opts.question || '').trim()
  const store = opts.store || {}
  const context = opts.context || {}
  const missing = Array.isArray(opts.missing) ? String(opts.missing[0] || '') : String(opts.missing || '')
  const student = String(findMentionedPerson(question, store) || context.studentName || '').trim()
  const className = String(findClass(question, store) || context.className || '').trim()
  const unknownClass = findUnresolvedClass(question, store)
  const topicRule = findTopic(question)
  const topic = topicRule?.label || ''
  const effectiveCode = code === FAILURE_CODES.capabilityGap && unknownClass
    ? FAILURE_CODES.classNotFound
    : code
  const displayTopic = /原始问卷|原始测评|问卷原件|贷款编号|助学贷款编号|身份证照片|家庭收入明细/.test(question)
    ? (fallbackTopic(question, student, className || unknownClass) || topic)
    : topic
  const acknowledge = subjectLine(student, className || unknownClass, displayTopic, question)
  const reason = opts.reason || reasonFor(effectiveCode, { student, className: className || unknownClass, topicRule, topic, missing, question })
  const alt = alternativeFor(effectiveCode, { student, className: className || unknownClass, topicRule, topic })
  const ask = questionFor(effectiveCode, missing, { student, className: className || unknownClass, topic })
  const lines = [acknowledge, reason, alt?.line, ask].filter(Boolean)
  const action = alt?.action || (ask
    ? { type: 'ask', label: '回答这个问题', value: '' }
    : { type: 'none', label: '', route: '' })
  const suggest = action.type === 'ask' && action.value
    ? [{ label: action.label, text: action.value }]
    : []
  return {
    code: effectiveCode,
    acknowledge,
    reason,
    alternative: alt?.line || '',
    question: ask,
    action,
    lines,
    text: lines.join('\n'),
    suggest
  }
}

/** 供界面/可访问性测试数“这一条最多问了几次”。 */
/** @param {any} text */
export function countQuestions(text) {
  return (String(text || '').match(/[？?]/g) || []).length
}
