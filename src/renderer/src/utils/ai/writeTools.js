/**
 * 教育工作台 - 写操作工具注册表（AI 助手"能办事"的第一步）
 *
 * 这一层回答两个问题：
 *   ① 用户这句话是不是**想让我改数据**（而不是查数据）？
 *   ② 如果是，要往哪个集合写、写哪些字段、值从哪来？
 *
 * ── 与规则层（answer.js）的关系 ──────────────────────────────────
 * answer.js 是**读**：只算数字、不落库。写链路是**写**：用户说
 * 「记一下：张伟今天谈了30分钟」，规则层答不了（它只认查询），
 * 写意图检测在这里把它认出来，转成一条结构化写入提案。
 *
 * ── 三条铁律 ────────────────────────────────────────────────────
 * 1. **只写登记过的工具**。写入口必须白名单化 —— 模型/问句里出现
 *    的其它集合一律拒绝，绝不"看起来合理就写"。
 * 2. **字段只认白名单**。字段校验在 writeOps.validateWrite，这里定义
 *    "每个工具允许写哪些字段"，两边是同一份定义（本文件导出）。
 * 3. **参数提不出来就如实说**。缺学生名、缺内容、缺新值 → 返回
 *    `{ tool, missing }`，由上层回话"还差 XX"，不猜一个默认值硬写。
 *
 * 参数提取全部用**规则**（正则 + 词表），不依赖模型：0.5B 随包用户
 * 也必须能用写操作。二期接入大模型规划层后，`extractWriteParams`
 * 的规则实现可以换成模型输出，但**工具表与字段白名单不变** ——
 * 写链路接口不因提取方式升级而返工。
 */

import { getRecordEditor } from '../recordEditorFields'
import { today } from '../dates'

/* ────────────────────────── 工具定义 ────────────────────────── */

/**
 * 每个工具的登记项：
 *   id            —— 工具标识（写日志、确认卡都用它）
 *   collection    —— 写入哪个 store 集合
 *   title         —— 确认卡上的动作名（「新建谈话记录」）
 *   summary(q)    —— 一句话说清"要做什么"（确认卡正文）
 *   fields        —— 允许写入的字段定义 [{ key, label, type, options? }]
 *   required      —— 必填字段 key 列表（缺了进 missing）
 *   build(store, params) —— 由提取出的参数拼出**要写入的记录**（纯数据）
 *   说明：build 只负责拼形状，合法性校验在 writeOps.validateWrite。
 */

const TALK_WAYS = ['面谈', '电话', '微信', '线上', '其他']

/** 学生档案允许 AI 修改的字段（宿舍拆成楼号/房号两个键） */
const STUDENT_WRITE_FIELDS = [
  { key: 'phone', label: '联系电话', type: 'input' },
  { key: 'homeAddr', label: '家庭住址', type: 'input' },
  { key: 'politicalStatus', label: '政治面貌', type: 'input' },
  { key: 'dormBuilding', label: '宿舍楼', type: 'input' },
  { key: 'dormRoom', label: '宿舍房号', type: 'input' },
  { key: 'emergencyContact', label: '紧急联系人', type: 'input' },
  { key: 'emergencyRelation', label: '紧急联系关系', type: 'input' },
  { key: 'emergencyPhone', label: '紧急联系电话', type: 'input' }
]

export const WRITE_TOOLS = {
  createTalk: {
    id: 'createTalk',
    collection: 'talks',
    title: '新建谈话记录',
    summary: (params) => `为 ${params.studentName} 新建一条谈话记录${params.topic ? `（主题：${params.topic}）` : ''}`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'date', label: '日期', type: 'date' },
      { key: 'way', label: '方式', type: 'select', options: TALK_WAYS },
      { key: 'topic', label: '主题', type: 'input' },
      { key: 'content', label: '内容', type: 'textarea' }
    ],
    required: ['studentName', 'content'],
    build(store, params) {
      return {
        date: params.date || today(),
        way: params.way || '面谈',
        topic: params.topic || '',
        content: params.content,
        assessment: '',
        measures: '',
        followUp: false,
        followUpDate: ''
      }
    }
  },
  createTask: {
    id: 'createTask',
    collection: 'tasks',
    title: '新建待办任务',
    summary: (params) => `新建待办任务「${params.title}」${params.dueDate ? `，截止 ${params.dueDate}` : ''}`,
    fields: [
      { key: 'title', label: '标题', type: 'input' },
      { key: 'dueDate', label: '截止日期', type: 'date' },
      { key: 'notes', label: '备注', type: 'textarea' }
    ],
    required: ['title'],
    build(store, params) {
      return {
        title: params.title,
        dueDate: params.dueDate || today(),
        priority: 'P1',
        status: 'todo',
        notes: params.notes || '',
        duty: '',
        source: 'AI 助手',
        classScope: ''
      }
    }
  },
  createAttendance: {
    id: 'createAttendance',
    collection: 'attendance',
    title: '记录考勤',
    summary: (params) => `${params.studentName} ${params.type}（${params.date}${params.course ? ` · ${params.course}` : ''}）`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'type', label: '类型', type: 'select', options: ['请假', '缺勤', '迟到'] },
      { key: 'date', label: '日期', type: 'date' },
      { key: 'course', label: '课程', type: 'input' },
      { key: 'reason', label: '理由', type: 'textarea' }
    ],
    required: ['studentName', 'type', 'date'],
    build(store, params) {
      return {
        type: params.type,
        startDate: params.date,
        endDate: params.date,
        startPeriod: 0,
        endPeriod: 0,
        course: params.course || '',
        reason: params.reason || ''
      }
    }
  },
  updateStudentField: {
    id: 'updateStudentField',
    collection: 'students',
    title: '修改学生档案',
    summary: (params) => `把 ${params.studentName} 的${params.fieldLabel}改为「${params.value}」`,
    fields: STUDENT_WRITE_FIELDS,
    required: ['studentName'],
    build(store, params) {
      if (params.dorm) {
        return { dormBuilding: params.dorm.dormBuilding, dormRoom: params.dorm.dormRoom }
      }
      return { [params.field]: params.value }
    }
  }
}

/** 写工具列表（供上层遍历用） */
export const WRITE_TOOL_IDS = Object.keys(WRITE_TOOLS)

/* ────────────────────────── 写意图检测 ────────────────────────── */

/** 触发写链路的动词词表（按优先级排序） */
const WRITE_VERBS = [
  '请假', '缺勤', '迟到',            // 考勤三态（"朱勇请假"）
  '记一下', '记录一下', '记一条', '记录一条', '帮我记', '帮我记录',
  '建一条', '新建', '新增', '添加', '录入', '登记',
  '改成', '改为', '改成是', '修改', '更新'
]

/** 把学生档案的宿舍描述拆成 楼号+房号（"5号楼202" → {dormBuilding:'5号楼', dormRoom:'202'}） */
export function parseDormText(text) {
  const s = String(text || '').trim()
  if (!s) return null
  const m = s.match(/([\u4e00-\u9fa5]*\d+号楼?)?\s*(\d{2,4})?/)
  if (!m) return { dormBuilding: '', dormRoom: s }
  return {
    dormBuilding: m[1] ? m[1] : '',
    dormRoom: m[2] || ''
  }
}

/** 学生档案可写字段的口语词 → 字段 key（「宿舍」映射到 building+room 两个键） */
const STUDENT_FIELD_WORDS = {
  '宿舍': { field: 'dorm', label: '宿舍', type: 'dorm' },
  '电话': { field: 'phone', label: '联系电话', type: 'value' },
  '手机号': { field: 'phone', label: '联系电话', type: 'value' },
  '家庭住址': { field: 'homeAddr', label: '家庭住址', type: 'value' },
  '政治面貌': { field: 'politicalStatus', label: '政治面貌', type: 'value' },
  '紧急联系人': { field: 'emergencyContact', label: '紧急联系人', type: 'value' },
  '紧急联系电话': { field: 'emergencyPhone', label: '紧急联系电话', type: 'value' }
}

/**
 * 从问句里提学生姓名（最长全名优先；找不到返回 null）。
 * 与 answer.js 的私有实现同逻辑 —— 写链路也要认学生，不能复用读侧的
 * 私有函数，所以这里带一份；语义保持一致（全名优先 + 模糊同姓）。
 */
export function extractStudentName(question, students) {
  const q = String(question || '')
  if (!students || !students.length || !q) return null
  const names = [...new Set(students.map(s => String(s.name || '')).filter(Boolean))]
  if (!names.length) return null
  const sorted = names.slice().sort((a, b) => b.length - a.length)
  for (const n of sorted) {
    if (q.includes(n)) return n
  }
  const m = q.match(/([\u4e00-\u9fa5])[*＊]/)
  if (m) {
    const same = names.filter(n => n.startsWith(m[1]))
    if (same.length) return { fuzzy: m[1], names: same }
  }
  return null
}

/** 取冒号/逗号后的正文（「记一下：张伟今天谈了30分钟」→「张伟今天谈了30分钟」） */
function afterColon(q) {
  const m = q.match(/[:：,，]\s*(.+)$/)
  return m ? m[1].trim() : ''
}

/**
 * 检测写意图并提取参数。
 *
 * @param {string} question 用户原话
 * @param {Object} store    appStore（需要 students 列表来认学生名）
 * @returns {{ tool: string, params: Object, missing: string[] } | null}
 *   null = 不是写意图（或提不出任何关键参数，交给读链路/兜底）
 */
export function detectWriteIntent(question, store) {
  const q = String(question || '').trim()
  if (!q) return null
  const students = store.students || []

  // ① 考勤三态优先（动词本身就是类型）
  //    注意"缺勤了几次 / 多少人请假"是**查询**不是写 —— 含统计词时一律不触发，
  //    交给规则层答数字，绝不抢答成一条考勤记录。
  const attType = WRITE_VERBS.slice(0, 3).find(v => q.includes(v))
  if (attType) {
    if (/多少|几个|几次|几门|几天|几周|几月|有谁|谁请假|谁缺勤|统计|人数|人次|请假率|缺勤率|吗\b|呢\b|？|\?/.test(q)) return null
    const name = extractStudentName(q, students)
    if (!name || typeof name !== 'string') return null
    const date = q.match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}日?|今天|明天|昨天)/)
    const d = date ? normalizeDate(date[0]) : today()
    return {
      tool: 'createAttendance',
      params: {
        studentName: name,
        type: attType,
        date: d,
        course: extractCourse(q),
        reason: extractReason(q)
      },
      missing: []
    }
  }

  // ② 修改学生档案：「把 马娜 的宿舍改成 5号楼202」
  const fieldHit = Object.keys(STUDENT_FIELD_WORDS).find(w => q.includes(w))
  const hasChangeVerb = ['改成', '改为', '改成是', '修改', '更新'].some(v => q.includes(v))
  if (fieldHit && hasChangeVerb) {
    // 「宿舍是几号楼」是查询 —— 有疑问词/查询词时不触发写
    if (/多少|几号楼|几号房|是什么|在哪|哪里|吗\b|呢\b|？|\?/.test(q)) return null
    const name = extractStudentName(q, students)
    if (name && typeof name === 'string') {
      const value = extractChangedValue(q, fieldHit)
      if (value) {
        const def = STUDENT_FIELD_WORDS[fieldHit]
        const params = { studentName: name, field: def.field, fieldLabel: def.label, value }
        if (def.type === 'dorm') {
          const dorm = parseDormText(value)
          params.field = null
          params.dorm = dorm
        }
        return { tool: 'updateStudentField', params, missing: [] }
      }
    }
  }

  // ③ 新建谈话 / 新建待办 / 记录
  const createVerb = ['记一下', '记录一下', '记一条', '记录一条', '帮我记', '帮我记录', '建一条', '新建', '新增', '添加', '录入', '登记'].find(v => q.includes(v))
  if (createVerb) {
    const name = extractStudentName(q, students)
    const body = afterColon(q) || q
    // 谈话：带学生名，正文是谈话内容
    if (name && typeof name === 'string' && body.length >= 4) {
      const topic = extractTopic(q)
      return {
        tool: 'createTalk',
        params: {
          studentName: name,
          topic: topic || '',
          content: body,
          date: today(),
          way: extractWay(q)
        },
        missing: []
      }
    }
    // 待办：提得到标题（引号/书名号，或"给XX建XX"句式）
    const title = extractTaskTitle(q)
    if (title) {
      return {
        tool: 'createTask',
        params: {
          title,
          dueDate: extractDueDate(q),
          notes: ''
        },
        missing: []
      }
    }
  }

  return null
}

/** 下一个周X的日期（1=周一 … 7=周日）；"下周"默认下周一 */
function nextWeekday(targetDay) {
  const now = new Date()
  const cur = now.getDay() === 0 ? 7 : now.getDay()
  let diff = targetDay - cur
  if (diff <= 0) diff += 7
  const d = new Date(now.getTime() + diff * 86400000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 日期归一（「10月3日」→「2026-10-03」；认不出来返回原文） */
function normalizeDate(text) {
  const now = new Date()
  const todayStr = today()
  if (text === '今天') return todayStr
  if (text === '明天') {
    const d = new Date(now.getTime() + 86400000)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  if (text === '昨天') {
    const d = new Date(now.getTime() - 86400000)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const week = text.match(/^下(周一|周二|周三|周四|周五|周六|周日|星期[一二三四五六日]|周|星期)$/)
  if (week) {
    const map = { 周一: 1, 周二: 2, 周三: 3, 周四: 4, 周五: 5, 周六: 6, 周日: 7, 星期: 1, 周: 1 }
    const key = week[1]
    return nextWeekday(map[key] || 1)
  }
  const m1 = text.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m1) {
    return `${m1[1]}-${String(Number(m1[2])).padStart(2, '0')}-${String(Number(m1[3])).padStart(2, '0')}`
  }
  const m2 = text.match(/(\d{1,2})月(\d{1,2})日?/)
  if (m2) {
    return `${now.getFullYear()}-${String(Number(m2[1])).padStart(2, '0')}-${String(Number(m2[2])).padStart(2, '0')}`
  }
  return text
}

/** 从修改句里提新值：「把马娜的宿舍改成5号楼202」→「5号楼202」 */
function extractChangedValue(q, fieldWord) {
  const m = q.match(/(?:改成|改为|改成是|修改成|更新为?)[:：]?\s*([^\s，。；,.;！!？?]+)/)
  if (m) return m[1]
  // 「宿舍：5号楼202」这种
  const m2 = q.match(new RegExp(`${fieldWord}[:：]\\s*([^\\s，。；,.;]+)`))
  return m2 ? m2[1] : ''
}

/** 谈话主题：「记一下：张伟今天谈了30分钟，主题是学业压力」→「学业压力」 */
function extractTopic(q) {
  const m = q.match(/主题[:：]?\s*([^\s，。；,.;！!？?]+)/)
  return m ? m[1] : ''
}

/** 谈话方式 */
function extractWay(q) {
  const hit = TALK_WAYS.find(w => q.includes(w))
  return hit || ''
}

/** 待办标题：书名号/引号里的，或「给XX建一条XX」句式 */
function extractTaskTitle(q) {
  const m = q.match(/[《「"']([^》」"']+)[》」"']/)
  if (m) return m[1].trim()
  const m2 = q.match(/(?:给|为)[\u4e00-\u9fa5]{2,4}(?:班|同学|学生)?(?:建|新建|加|记)(?:一条|一个)?([\u4e00-\u9fa5]{2,20}?(?:待办|提醒|任务|名单|记录))/)
  if (m2) return m2[1]
  return ''
}

/** 待办截止日期 */
function extractDueDate(q) {
  const m = q.match(/(?:截止|到期|前|之前)\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}日?|明天|下[周星期一二三四五六日]{1,2}|今天|昨天)/)
  if (m) return normalizeDate(m[1])
  const d = q.match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}日?)/)
  return d ? normalizeDate(d[1]) : ''
}

/** 考勤课程：「朱勇请假，高等数学」→「高等数学」 */
function extractCourse(q) {
  const m = q.match(/课程[:：]?\s*([^\s，。；,.;]+)/)
  if (m) return m[1]
  const m2 = q.match(/(?:请假|缺勤|迟到)[，,]\s*([\u4e00-\u9fa5]{2,10}(?:（[一二三四五六七八九十]+）)?)/)
  return m2 ? m2[1] : ''
}

/** 考勤理由：「因为发烧请假」→「发烧」。只有明确原因词才提，否则空（交给确认卡补充） */
function extractReason(q) {
  const m = q.match(/(?:因为|由于|理由是|原因[:：])\s*([^\s，。；,.;！!？?]+)/)
  return m ? m[1] : ''
}

/* ────────────────────────── 字段白名单（供校验复用） ────────────────────────── */

/** 工具 → 允许的字段 key 集合（writeOps 校验只认这里） */
export const WRITE_FIELD_WHITELIST = Object.fromEntries(
  Object.entries(WRITE_TOOLS).map(([id, t]) => [id, new Set([...t.fields.map(f => f.key), ...(t.required || [])])])
)

/** 某个工具允许写的集合存在吗（recordEditorFields 登记过 / 内置集合） */
export function collectionWritable(collection) {
  if (collection === 'students' || collection === 'tasks') return true
  return !!getRecordEditor(collection)
}
