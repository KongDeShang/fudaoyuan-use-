/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 写操作工具注册表（AI 助手"能办事"的第一步）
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
 * 参数提取全部用**规则**（正则 + 词表），不依赖模型：没有可用模型的用户
 * 也必须能用写操作。二期接入大模型规划层后，`extractWriteParams`
 * 的规则实现可以换成模型输出，但**工具表与字段白名单不变** ——
 * 写链路接口不因提取方式升级而返工。
 */

import { getRecordEditor } from '../utils/recordEditorFields'
import { today } from '../utils/dates'
// 写工具的可选值同样只有一处出处：写进库里的东西必须能在表单里选出来，
// 否则"AI 记的一条重点关注，打开档案发现等级是选不出来的值"。
import {
  TALK_WAYS, ATTENDANCE_TYPES, DISCIPLINE_TYPES, DISCIPLINE_REFLECTION,
  LEAVE_STATUS, LEAVE_ARRIVE, PCONTACT_WAYS, PCONTACT_RESULTS
} from '../utils/constants/status'
import { FOCUS_CATEGORIES } from '../utils/constants/dict'
import { FOCUS_LEVEL_OPTIONS } from '../utils/focusLevel'
import { HONOR_LEVELS, FINANCE_TYPES, FINANCE_STATUS } from '../utils/constants/school'
import { ASSESSMENT_METHODS, normalizeCourseName } from '../utils/courseModel'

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
    summary: (/** @type {any} */ params) => `为 ${params.studentName} 新建一条谈话记录${params.topic ? `（主题：${params.topic}）` : ''}`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'date', label: '日期', type: 'date' },
      { key: 'way', label: '方式', type: 'select', options: TALK_WAYS },
      { key: 'topic', label: '主题', type: 'input' },
      { key: 'content', label: '内容', type: 'textarea' }
    ],
    required: ['studentName', 'content'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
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
    summary: (/** @type {any} */ params) => `新建待办任务「${params.title}」${params.dueDate ? `，截止 ${params.dueDate}` : ''}`,
    fields: [
      { key: 'title', label: '标题', type: 'input' },
      { key: 'dueDate', label: '截止日期', type: 'date' },
      { key: 'notes', label: '备注', type: 'textarea' }
    ],
    required: ['title'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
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
    summary: (/** @type {any} */ params) => `${params.studentName} ${params.type}（${params.date}${params.course ? ` · ${params.course}` : ''}）`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'type', label: '类型', type: 'select', options: ATTENDANCE_TYPES },
      { key: 'date', label: '日期', type: 'date' },
      { key: 'course', label: '课程', type: 'input' },
      { key: 'reason', label: '理由', type: 'textarea' }
    ],
    required: ['studentName', 'type', 'date'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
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
    summary: (/** @type {any} */ params) => `把 ${params.studentName} 的${params.fieldLabel}改为「${params.value}」`,
    fields: STUDENT_WRITE_FIELDS,
    required: ['studentName'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
      if (params.dorm) {
        // 用户只说了一半（「把张伟的宿舍改成 202」）时，**只写这一半**，另一半保持原样。
        // 原实现无条件返回两个键，没提到的那半是空串，于是改房号会顺手把楼号清空；
        // 而确认卡恰好跳过空值不显示它 —— 用户看到的是"只改房号"，
        // 实际发生的是"楼号也没了"，且无从察觉。
        const patch = {}
        if (params.dorm.dormBuilding) patch.dormBuilding = params.dorm.dormBuilding
        if (params.dorm.dormRoom) patch.dormRoom = params.dorm.dormRoom
        return patch
      }
      // 没有 field（解析失败 / 只给了宿舍）时返回空 patch，而不是
      // `{ [undefined]: value }` —— 那会在学生记录上挂一个名为 "undefined"
      // 的字段，既落盘又出现在详情里。
      if (!params.field) return {}
      return { [params.field]: params.value }
    }
  },
  updateCourseSetting: {
    id: 'updateCourseSetting',
    collection: 'courses',
    title: '修改课程设置',
    summary: (/** @type {any} */ params) => `修改课程「${params.courseName}」的${Object.keys(params).filter(k => k !== 'courseName' && k !== 'impact').map(courseFieldLabel).join('、')}`,
    fields: [
      { key: 'courseName', label: '课程', type: 'input' },
      { key: 'credit', label: '学分', type: 'number' },
      { key: 'assessmentMethod', label: '考核方式', type: 'select', options: ASSESSMENT_METHODS },
      { key: 'usualWeight', label: '平时占比', type: 'number' },
      { key: 'finalWeight', label: '期末占比', type: 'number' }
    ],
    required: ['courseName'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
      const patch = {}
      if (params.credit !== '' && params.credit != null) patch.credit = Number(params.credit)
      if (params.assessmentMethod) patch.assessmentMethod = params.assessmentMethod
      if (params.usualWeight !== '' && params.usualWeight != null) patch.usualWeight = Number(params.usualWeight)
      if (params.finalWeight !== '' && params.finalWeight != null) patch.finalWeight = Number(params.finalWeight)
      if (Object.keys(patch).some(k => k.endsWith('Weight'))) patch.gradeMode = 'components'
      return patch
    }
  },
  createHonor: {
    id: 'createHonor',
    collection: 'honor',
    title: '记录荣誉奖励',
    summary: (/** @type {any} */ params) => `为 ${params.studentName} 记录荣誉「${params.title}」${params.level ? `（${params.level}）` : ''}`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'date', label: '日期', type: 'date' },
      { key: 'title', label: '荣誉奖项', type: 'input' },
      { key: 'type', label: '类型', type: 'input' },
      { key: 'subtype', label: '单项类别', type: 'input' },
      { key: 'level', label: '级别', type: 'select', options: HONOR_LEVELS },
      { key: 'notes', label: '备注', type: 'textarea' }
    ],
    required: ['studentName', 'title'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
      return {
        title: params.title,
        type: params.type || params.title,
        subtype: params.subtype || '',
        level: params.level || '',
        date: params.date || today(),
        issuer: '',
        notes: params.notes || ''
      }
    }
  },
  createDiscipline: {
    id: 'createDiscipline',
    collection: 'discipline',
    title: '记录处分',
    summary: (/** @type {any} */ params) => `记录 ${params.studentName} 处分（${params.type}${params.reason ? ` · 原因：${params.reason}` : ''}）`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'date', label: '日期', type: 'date' },
      { key: 'type', label: '处分类型', type: 'select', options: DISCIPLINE_TYPES },
      { key: 'reason', label: '原因', type: 'textarea' },
      { key: 'description', label: '描述', type: 'textarea' },
      { key: 'measures', label: '教育措施', type: 'textarea' },
      { key: 'reportStatus', label: '改过报告', type: 'select', options: DISCIPLINE_REFLECTION },
      { key: 'notes', label: '备注', type: 'textarea' }
    ],
    required: ['studentName', 'type'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
      return {
        type: params.type,
        date: params.date || today(),
        reason: params.reason || '',
        description: params.description || `${params.studentName} ${params.reason || ''}，依据校规校纪给予${params.type}处理。`,
        measures: params.measures || '',
        reportStatus: params.reportStatus || '不要求',
        status: '生效中',
        notes: params.notes || ''
      }
    }
  },
  createFinance: {
    id: 'createFinance',
    collection: 'finance',
    title: '记录资助帮扶',
    summary: (/** @type {any} */ params) => `为 ${params.studentName} 记录${params.type}（${params.level}${params.amount ? ` · 金额 ${params.amount}` : ''}）`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'date', label: '日期', type: 'date' },
      { key: 'type', label: '资助类型', type: 'select', options: FINANCE_TYPES },
      // 等级的可选项随资助类型联动（贫困认定→A/B/C 等，助学金→各档助学金），
      // 这里只能留自由输入：确认卡是按值渲染的，拿不到"正在选哪个类型"。
      // 落到库里的值仍要能在栏目页的联动下拉里选出来，见 school.js 的 financeLevelOptions。
      { key: 'level', label: '等级', type: 'input' },
      { key: 'amount', label: '金额', type: 'number' },
      { key: 'reason', label: '原因', type: 'textarea' },
      { key: 'status', label: '状态', type: 'select', options: FINANCE_STATUS },
      { key: 'notes', label: '备注', type: 'textarea' }
    ],
    required: ['studentName', 'level'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
      return {
        type: params.type || '贫困认定',
        level: params.level,
        basis: params.basis || '',
        amount: params.amount || 0,
        date: params.date || today(),
        reason: params.reason || '',
        status: params.status || '已认定',
        notes: params.notes || ''
      }
    }
  },
  createLeave: {
    id: 'createLeave',
    collection: 'leave',
    title: '记录假期动向',
    summary: (/** @type {any} */ params) => `${params.studentName} 假期${params.status}${params.destination ? `，去向 ${params.destination}` : ''}${params.stayReason ? `（${params.stayReason}）` : ''}`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'holiday', label: '假期', type: 'input' },
      { key: 'status', label: '状态', type: 'select', options: LEAVE_STATUS },
      { key: 'leaveDate', label: '离校日期', type: 'date' },
      { key: 'returnDate', label: '返校日期', type: 'date' },
      { key: 'destination', label: '去向', type: 'input' },
      { key: 'transport', label: '交通工具', type: 'input' },
      { key: 'homeAddress', label: '家庭地址', type: 'input' },
      { key: 'arriveHome', label: '是否到家', type: 'select', options: LEAVE_ARRIVE },
      { key: 'stayReason', label: '留校理由', type: 'textarea' },
      { key: 'stayPeriod', label: '留校时间', type: 'input' },
      { key: 'notes', label: '备注', type: 'textarea' }
    ],
    required: ['studentName', 'status'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
      return {
        holiday: params.holiday || '',
        status: params.status,
        leaveDate: params.leaveDate || '',
        returnDate: params.returnDate || '',
        destination: params.destination || '',
        transport: params.transport || '',
        homeAddress: params.homeAddress || '',
        arriveHome: params.arriveHome || '',
        arriveTime: '',
        stayReason: params.stayReason || '',
        stayPeriod: params.stayPeriod || '',
        parentKnown: true,
        notes: params.notes || ''
      }
    }
  },
  createStay: {
    id: 'createStay',
    collection: 'stay',
    title: '记录校外住宿',
    summary: (/** @type {any} */ params) => `${params.studentName} 校外住宿（${params.address}${params.reason ? ` · ${params.reason}` : ''}）`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'startDate', label: '开始日期', type: 'date' },
      { key: 'address', label: '住宿地址', type: 'input' },
      { key: 'reason', label: '原因', type: 'textarea' },
      { key: 'notes', label: '备注', type: 'textarea' }
    ],
    required: ['studentName', 'address'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
      return {
        address: params.address,
        startDate: params.startDate || today(),
        endDate: '',
        reason: params.reason || '',
        emergencyContact: '',
        emergencyPhone: '',
        notes: params.notes || '',
        status: '校外住宿'
      }
    }
  },
  createPcontact: {
    id: 'createPcontact',
    collection: 'pcontact',
    title: '记录家长联系',
    summary: (/** @type {any} */ params) => `${params.studentName} 家长联系${params.way ? `（${params.way}）` : ''}${params.topic ? ` · ${params.topic}` : ''}`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'date', label: '日期', type: 'date' },
      { key: 'way', label: '方式', type: 'select', options: PCONTACT_WAYS },
      { key: 'topic', label: '主题', type: 'input' },
      { key: 'content', label: '内容', type: 'textarea' },
      { key: 'feedback', label: '家长反馈', type: 'textarea' },
      { key: 'result', label: '结果', type: 'select', options: PCONTACT_RESULTS },
      { key: 'notes', label: '备注', type: 'textarea' }
    ],
    required: ['studentName', 'content'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
      return {
        way: params.way || '电话',
        topic: params.topic || '',
        content: params.content,
        feedback: params.feedback || '',
        result: params.result || '已联系',
        date: params.date || today(),
        notes: params.notes || ''
      }
    }
  },
  createFocus: {
    id: 'createFocus',
    collection: 'focus',
    title: '记录重点关注',
    summary: (/** @type {any} */ params) => `${params.studentName} 列入重点关注（${params.level}${params.category ? ` · ${params.category}` : ''}）`,
    fields: [
      { key: 'studentName', label: '学生', type: 'input' },
      { key: 'date', label: '日期', type: 'date' },
      // 等级**存 L1/L2/L3**（页面的统计、预警规则、档案配色全按它判断）。
      // 这里原先写的是「一级/二级/三级」——AI 记一条重点关注，等级那一栏
      // 在页面上就永远是空的、L1 计数也永远不涨。label 给中文，value 保持 L1。
      { key: 'level', label: '等级', type: 'select', options: FOCUS_LEVEL_OPTIONS },
      { key: 'category', label: '类别', type: 'select', options: FOCUS_CATEGORIES },
      { key: 'reason', label: '原因', type: 'textarea' },
      { key: 'notes', label: '备注', type: 'textarea' }
    ],
    required: ['studentName', 'level'],
    build(/** @type {any} */ store, /** @type {any} */ params) {
      return {
        level: params.level,
        category: params.category || '',
        reason: params.reason || '',
        measures: '',
        // 不再写 `tags`：它是**数组**字段（演示数据写 [category]，档案页按数组
        // 拼成"标签"一行显示），这里原先塞一个空字符串 —— 空串不是数组，
        // 只是给读取方多一种要兼容的形状。
        date: params.date || today(),
        notes: params.notes || ''
      }
    }
  }
}

/** @param {any} key */
function courseFieldLabel(key) {
  return (/** @type {Record<string, string>} */ ({
    credit: '学分',
    assessmentMethod: '考核方式',
    usualWeight: '平时占比',
    finalWeight: '期末占比',
    gradeMode: '成绩构成'
  }))[key] || key
}

/* ────────────────────────── 写意图检测 ────────────────────────── */

/**
 * 考勤类型词表 → 类型（任务 2 修复：「旷课」「逃课」是学校语境里的缺勤，
 * 口头报「张伟旷课了」应记成缺勤，而不是被规则层当查询或漏掉）
 */
const ATT_TYPE_WORDS = [
  { word: '请假', type: '请假' },
  { word: '缺勤', type: '缺勤' },
  { word: '旷课', type: '缺勤' },
  { word: '逃课', type: '缺勤' },
  { word: '迟到', type: '迟到' }
]

/** 把学生档案的宿舍描述拆成 楼号+房号（"5号楼202" → {dormBuilding:'5号楼', dormRoom:'202'}） */
/** @param {any} text */
export function parseDormText(text) {
  const s = String(text || '').trim()
  if (!s) return null
  // 楼号必须带「号楼 / 楼」才算楼号（光一串数字是房号 → 整串归房号、楼号留空，
  // 由 build 跳过空值保持原样）。原写法里房号部分是 `(\d{2,4})?` 且**没锚定**：
  //   · 房号超过 4 位会被截断（`10301` → `1030`）
  //   · 房号后面的字被丢掉（`5号楼202室` → 房号只剩 `202`）
  // 改成「楼号之后剩下的全部都是房号」，两种情况都保住。
  const m = s.match(/^([\u4e00-\u9fa5]*\d+\s*号楼?)\s*(.+)?$/)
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
 * 与读侧用的 studentQuery.extractStudentName 同逻辑 —— 写链路也要认学生，
 * 但那是读侧的取数函数、签名与返回形态都不同，所以这里带一份；
 * 语义保持一致（全名优先 + 模糊同姓）。
 */
/**
 * @param {any} question
 * @param {any[]} students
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

/** 「把高等数学改成 4.5 学分」「高数考核方式改为开卷考试」 */
/**
 * @param {any} question
 * @param {any} store
 */
function extractCourseSetting(question, store) {
  const q = String(question || '')
  if (!/学分|考核方式|考试形式|平时|期末|占比|权重/.test(q)) return null
  if (!/改成|改为|设为|调整|更新|修改/.test(q)) return null
  const courses = Array.isArray(store?.courses) ? store.courses : []
  const qNorm = normalizeCourseName(q)
  const course = [...courses]
    .sort((a, b) => String(b.name || '').length - String(a.name || '').length)
    .find(c => {
      const name = normalizeCourseName(c.name)
      const code = normalizeCourseName(c.code)
      return (name && qNorm.includes(name)) || (code && qNorm.includes(code))
    })
  if (!course) return null

  /** @type {Record<string, any>} */
  const params = { courseName: course.name }
  const credit = q.match(/(\d+(?:\.\d+)?)\s*学分|学分[^\d]{0,8}(\d+(?:\.\d+)?)/)
  if (credit) params.credit = Number(credit[1] || credit[2])
  const method = ASSESSMENT_METHODS.find(m => q.includes(m))
  if (method) params.assessmentMethod = method
  const usual = q.match(/平时(?:成绩)?(?:占比|权重)?[^\d]{0,8}(\d+(?:\.\d+)?)\s*%?/)
  const final = q.match(/期末(?:成绩)?(?:占比|权重)?[^\d]{0,8}(\d+(?:\.\d+)?)\s*%?/)
  if (usual) {
    params.usualWeight = Number(usual[1])
    params.finalWeight = Math.round((100 - params.usualWeight) * 10) / 10
  } else if (final) {
    params.finalWeight = Number(final[1])
    params.usualWeight = Math.round((100 - params.finalWeight) * 10) / 10
  }
  if (params.credit === undefined && !params.assessmentMethod && params.usualWeight === undefined) return null
  return { tool: 'updateCourseSetting', params, missing: [] }
}

/** 取冒号/逗号后的正文（「记一下：张伟今天谈了30分钟」→「张伟今天谈了30分钟」） */
/** @param {any} q */
function afterColon(q) {
  const m = q.match(/[:：,，]\s*(.+)$/)
  return m ? m[1].trim() : ''
}

/**
 * 检测写意图并提取参数。
 *
 * @param {string} question 用户原话
 * @param {any} store    appStore（需要 students 列表来认学生名）
 * @returns {{ tool: string, params: any, missing: string[] } | null}
 *   null = 不是写意图（或提不出任何关键参数，交给读链路/兜底）
 */
export function detectWriteIntent(question, store) {
  const q = String(question || '').trim()
  if (!q) return null
  const students = store.students || []
  const courseSetting = extractCourseSetting(q, store)
  if (courseSetting) return courseSetting

  // ① 考勤三态优先（动词本身就是类型）
  //    注意"缺勤了几次 / 多少人请假"是**查询**不是写 —— 含统计词时一律不触发，
  //    交给规则层答数字，绝不抢答成一条考勤记录。
  const attHit = ATT_TYPE_WORDS.find(w => q.includes(w.word))
  if (attHit) {
    if (/多少|几个|几次|几门|几天|几周|几月|有谁|谁请假|谁缺勤|统计|人数|人次|请假率|缺勤率|吗|呢|？|\?/.test(q)) return null
    // 「张伟旷课被记过」是处分不是考勤 —— 旷课/逃课是描述性动词，
    // 出现处分词时把记录权让给领域写规则（任务 2 别名不抢处分）
    const disciplineCtx = attHit.type === '缺勤' && /记过|通报批评|留校察看|严重警告|警告处分|处分/.test(q)
    if (!disciplineCtx) {
      const name = extractStudentName(q, students)
      if (!name || typeof name !== 'string') return null
      const date = q.match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}日?|今天|明天|昨天)/)
      const d = date ? normalizeDate(date[0]) : today()
      return {
        tool: 'createAttendance',
        params: {
          studentName: name,
          type: attHit.type,
          date: d,
          course: extractCourse(q),
          reason: extractReason(q)
        },
        missing: []
      }
    }
  }

  // ② 修改学生档案：「把 马娜 的宿舍改成 5号楼202」
  const fieldHit = Object.keys(STUDENT_FIELD_WORDS).find(w => q.includes(w))
  const hasChangeVerb = ['改成', '改为', '改成是', '修改', '更新'].some(v => q.includes(v))
  if (fieldHit && hasChangeVerb) {
    // 「宿舍是几号楼」是查询 —— 有疑问词/查询词时不触发写
    if (/多少|几号楼|几号房|是什么|在哪|哪里|吗|呢|？|\?/.test(q)) return null
    const name = extractStudentName(q, students)
    if (name && typeof name === 'string') {
      const value = extractChangedValue(q, fieldHit)
      if (value) {
        const def = /** @type {any} */ (STUDENT_FIELD_WORDS)[fieldHit]
        /** @type {Record<string, any>} */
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

  // ③ 领域写规则（假期动向 / 处分 / 资助 / 荣誉 / 校外住宿 / 家长联系 / 重点关注）
  //    放在"新建谈话/待办"**之前**：一句「记一下：张伟离校回家」意图是离校记录，
  //    不能被 createTalk 当成谈话内容吃掉 —— 领域动词比"记一下"更具体。
  const domain = detectDomainWrite(q, students)
  if (domain) return domain

  // ④ 新建谈话 / 新建待办 / 记录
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
/** @param {any} targetDay */
function nextWeekday(targetDay) {
  const now = new Date()
  const cur = now.getDay() === 0 ? 7 : now.getDay()
  let diff = targetDay - cur
  if (diff <= 0) diff += 7
  const d = new Date(now.getTime() + diff * 86400000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 日期归一（「10月3日」→「2026-10-03」；认不出来返回原文） */
/** @param {any} text */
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
  const week = text.match(/^下(周一|周二|周三|周四|周五|周六|周日|星期一|星期二|星期三|星期四|星期五|星期六|星期日|周|星期)$/)
  if (week) {
    // 周X 全量映射（任务 2 修复：「截止下周五」此前 map 缺 周五/星期六 等键，
    // 归一化直接返回原文，落到校验层报「需要 YYYY-MM-DD」）
    /** @type {Record<string, number>} */
    const dayNames = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7 }
    const key = week[1]
    let target
    if (key === '周' || key === '星期') target = 1
    else target = dayNames[key.replace(/^星期/, '')]
    return nextWeekday(target || 1)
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
/**
 * @param {any} q
 * @param {any} fieldWord
 */
function extractChangedValue(q, fieldWord) {
  const m = q.match(/(?:改成|改为|改成是|修改成|更新为?)[:：]?\s*([^\s，。；,.;！!？?]+)/)
  if (m) return m[1]
  // 「宿舍：5号楼202」这种
  const m2 = q.match(new RegExp(`${fieldWord}[:：]\\s*([^\\s，。；,.;]+)`))
  return m2 ? m2[1] : ''
}

/** 谈话主题：「记一下：张伟今天谈了30分钟，主题是学业压力」→「学业压力」 */
/** @param {any} q */
function extractTopic(q) {
  const m = q.match(/主题[:：]?\s*([^\s，。；,.;！!？?]+)/)
  return m ? m[1] : ''
}

/** 谈话方式 */
/** @param {any} q */
function extractWay(q) {
  const hit = TALK_WAYS.find(w => q.includes(w))
  return hit || ''
}

/** 待办标题：书名号/引号里的，或「给XX建一条XX」句式 */
/** @param {any} q */
function extractTaskTitle(q) {
  const m = q.match(/[《「"']([^》」"']+)[》」"']/)
  if (m) return m[1].trim()
  const m2 = q.match(/(?:给|为)[\u4e00-\u9fa5]{2,4}(?:班|同学|学生)?(?:建|新建|加|记)(?:一条|一个)?([\u4e00-\u9fa5]{2,20}?(?:待办|提醒|任务|名单|记录))/)
  if (m2) return m2[1]
  return ''
}

/** 待办截止日期：支持「截止下周五」与「下星期六截止」两种语序 */
/** @param {any} q */
function extractDueDate(q) {
  const m = q.match(/(?:截止|到期|前|之前)\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}日?|明天|下[周星期一二三四五六日]{1,3}|今天|昨天)/)
  if (m) return normalizeDate(m[1])
  // 「下星期六截止」—— 日期在截止词前面（任务 2 修复）
  const m2 = q.match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}日?|明天|下[周星期一二三四五六日]{1,3}|今天|昨天)\s*(?:截止|到期|之前|前)/)
  if (m2) return normalizeDate(m2[1])
  const d = q.match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}日?)/)
  return d ? normalizeDate(d[1]) : ''
}

/** 考勤课程：「朱勇请假，高等数学」→「高等数学」 */
/** @param {any} q */
function extractCourse(q) {
  const m = q.match(/课程[:：]?\s*([^\s，。；,.;]+)/)
  if (m) return m[1]
  const m2 = q.match(/(?:请假|缺勤|迟到)[，,]\s*([\u4e00-\u9fa5]{2,10}(?:（[一二三四五六七八九十]+）)?)/)
  return m2 ? m2[1] : ''
}

/** 考勤理由：「因为发烧请假」→「发烧」。只有明确原因词才提，否则空（交给确认卡补充） */
/** @param {any} q */
function extractReason(q) {
  const m = q.match(/(?:因为|由于|理由是|原因[:：])\s*([^\s，。；,.;！!？?]+)/)
  return m ? m[1] : ''
}

/* ────────────────────────── 领域写规则（任务 1 扩展） ────────────────────────── */

/**
 * 领域写规则表：把"记录假期动向/处分/资助/荣誉/校外住宿/家长联系/重点关注"类
 * 问句路由到对应工具。每个规则：
 *   verbs  触发动词（按优先级排列，长词在前）
 *   guard  查询问句守卫 —— 含统计/疑问词一律不触发（"谁获得过三好学生"是查询）
 *   extract 提取参数；提不出关键参数返回 null（交给规则层/模型兜底）
 *
 * 与模型规划层的分工：这里是**规则优先**的写提取，不装本地模型也能用；
 * 模型写操作（planning.js）走的是同一张 WRITE_TOOLS 表与字段白名单，
 * 两条路最终落在同一条 writeConfirm 确认链上。
 */
const HONOR_WORDS = [
  '精神文明奖学金', '科技创新奖学金', '社会工作优秀奖学金', '文体活动优秀奖学金', '奋进奖学金',
  '优秀团员', '优秀班干部', '三好学生', '最美大学生', '优秀学生干部', '文明宿舍',
  '国家奖学金', '一等奖学金', '二等奖学金', '三等奖学金', '单项奖学金'
]
const DISCIPLINE_WORDS = ['通报批评', '留校察看', '严重警告', '记过', '警告处分', '警告']
const FINANCE_LEVEL_WORDS = ['国家励志助学金', 'A类助学金', 'B类助学金', 'C类助学金', 'A等', 'B等', 'C等', '特别困难', '一般困难', '困难']
const LEAVE_TRANSPORT_WORDS = ['高铁', '火车', '飞机', '汽车', '自驾', '大巴']
const LEAVE_HOLIDAY_WORDS = ['寒假', '暑假', '国庆假期', '五一假期', '清明节假期', '端午假期', '中秋假期', '元旦假期', '春节假期']
const PCONTACT_WAY_WORDS = ['家访', '微信', '电话', '家长会']
/** 关注类别的口语识别词。取的是常量里那几项的子集 —— 「身体/行为/情感/安全/其他」
 *  这些词太普通（"安全"几乎每句都有），进了词表会把不相关的句子认成重点关注 */
const FOCUS_CATEGORY_WORDS = FOCUS_CATEGORIES.filter(c => ['心理', '学业', '经济'].includes(c))

/** 通用查询守卫：这些问法基本是"查"，不是"记" */
/** @param {any} q */
function looksLikeQuery(q) {
  return /哪些|谁|多少|什么|几次|几个|名单|人数|统计|人次|比例|吗|呢|？|\?/.test(q)
}

/** 从问句里取"因为X/理由是X"的原因 */
/** @param {any} q */
function extractCause(q) {
  const m = q.match(/(?:因为|由于|原因是|理由是|起因是)\s*([^\s，。；,.;！!？?]+)/)
  return m ? m[1] : ''
}

/** 从问句里取日期（复用考勤/待办的 normalizeDate） */
/** @param {any} q */
function extractDateAny(q) {
  const m = q.match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}日?|今天|明天|昨天)/)
  return m ? normalizeDate(m[0]) : ''
}

/** @param {any} q */
function extractHonor(q) {
  const title = HONOR_WORDS.find(w => q.includes(w))
  if (!title) return null
  const name = extractStudentName(q, storeStudentsRef())
  if (!name || typeof name !== 'string') return null
  const level = /国家级|国家奖/.test(q) || title === '国家奖学金' ? '国家级'
    : /校级/.test(q) || title === '一等奖学金' || title === '二等奖学金' || title === '单项奖学金' ? '校级'
    : /院级/.test(q) ? '院级' : ''
  const type = title === '精神文明奖学金' || title === '科技创新奖学金' || title === '社会工作优秀奖学金' || title === '文体活动优秀奖学金' || title === '奋进奖学金' ? '单项奖学金' : title
  return {
    tool: 'createHonor',
    params: {
      studentName: name,
      title,
      type,
      subtype: type === '单项奖学金' ? title : '',
      level,
      date: extractDateAny(q)
    },
    missing: []
  }
}

/** @param {any} q */
function extractDiscipline(q) {
  const type = DISCIPLINE_WORDS.find(w => q.includes(w))
  if (!type) return null
  const name = extractStudentName(q, storeStudentsRef())
  if (!name || typeof name !== 'string') return null
  let reason = extractCause(q)
  if (!reason) {
    // 「张伟旷课被记过」→ 处分词前的动宾；「张伟被记过，因为旷课」已由上面覆盖
    const idx = q.indexOf(type)
    if (idx > 0) {
      const head = q.slice(0, idx).replace(name, '').replace(/[因为由于被给予受到]/g, '')
      if (head && head.length <= 8) reason = head
    }
  }
  const reportStatus = /按时上交|已上交|已交/.test(q) ? '已按时上交'
    : /逾期未交|没交|未交/.test(q) ? '逾期未交'
    : /要求交|需交|要交|写检讨/.test(q) ? '待上交'
    : ''
  return {
    tool: 'createDiscipline',
    params: { studentName: name, type, reason: reason || '', reportStatus, date: extractDateAny(q) },
    missing: reason ? [] : ['reason']
  }
}

/** @param {any} q */
function extractFinance(q) {
  const type = /助学/.test(q) ? '助学金' : /认定|评定/.test(q) ? '贫困认定' : '贫困认定'
  let level = FINANCE_LEVEL_WORDS.find(w => q.includes(w))
  if (!level) {
    // 「认定A类」/「A/B/C」缩写
    const m = q.match(/([ABC])等?类?(?:助学金)?/)
    if (m) level = type === '助学金' ? `${m[1]}类助学金` : `${m[1]}等`
  }
  if (!level) return null
  const name = extractStudentName(q, storeStudentsRef())
  if (!name || typeof name !== 'string') return null
  const amount = q.match(/(\d+(?:\.\d+)?)\s*元/)
  return {
    tool: 'createFinance',
    params: {
      studentName: name,
      type,
      level,
      amount: amount ? Number(amount[1]) : 0,
      reason: extractCause(q),
      date: extractDateAny(q)
    },
    missing: []
  }
}

/** @param {any} q */
function extractLeave(q) {
  const status = /留校/.test(q) ? '留校' : /离校|回家|返家|返校/.test(q) ? '离校' : ''
  if (!status) return null
  const name = extractStudentName(q, storeStudentsRef())
  if (!name || typeof name !== 'string') return null
  const holiday = LEAVE_HOLIDAY_WORDS.find(w => q.includes(w)) || ''
  const transport = LEAVE_TRANSPORT_WORDS.find(w => q.includes(w)) || ''
  const arriveHome = /已到家|到家了|已平安到家/.test(q) ? '是'
    : /没到家|未到家|还没到/.test(q) ? '否' : ''
  let destination = ''
  const dm = q.match(/(?:去|到|回)([\u4e00-\u9fa5]{2,6}(?:市|县|区|镇|乡)?)/)
  if (dm) destination = dm[1]
  return {
    tool: 'createLeave',
    params: {
      studentName: name,
      status,
      holiday,
      destination,
      transport,
      arriveHome,
      stayReason: status === '留校' ? extractCause(q) || '' : '',
      leaveDate: extractDateAny(q)
    },
    missing: []
  }
}

/** @param {any} q */
function extractStay(q) {
  const name = extractStudentName(q, storeStudentsRef())
  if (!name || typeof name !== 'string') return null
  // 「住校外翰林苑6栋」/「搬到学校东门附近小区」/「校外住宿，地址X」
  let address = ''
  const m1 = q.match(/(?:住校外|搬到|搬去|外宿)[，,于]?\s*([\u4e00-\u9fa5A-Za-z0-9栋号楼院区单元街路]{2,20})/)
  if (m1) address = m1[1]
  const m2 = q.match(/(?:地址|住处)[:：]?\s*([\u4e00-\u9fa5A-Za-z0-9栋号楼院区单元街路]{2,20})/)
  if (m2) address = m2[1]
  if (!address) return null
  return {
    tool: 'createStay',
    params: { studentName: name, address, reason: extractCause(q), startDate: extractDateAny(q) },
    missing: []
  }
}

/** @param {any} q */
function extractPcontact(q) {
  const name = extractStudentName(q, storeStudentsRef())
  if (!name || typeof name !== 'string') return null
  const way = PCONTACT_WAY_WORDS.find(w => q.includes(w)) || ''
  let content
  const cm = q.match(/就(.+?)(?:与家长|和家长|联系家长)/)
  if (cm) content = `就${cm[1]}与家长进行了沟通`
  else content = afterColon(q) || q.replace(name, '').replace(/家长联系|联系家长|家访|跟家长/g, '').trim()
  if (!content || content.length < 2) return null
  const topic = extractTopic(q)
  return {
    tool: 'createPcontact',
    params: { studentName: name, way, topic: topic || '', content, date: extractDateAny(q) },
    missing: []
  }
}

/** @param {any} q */
function extractFocus(q) {
  // 口头上说的是「一级/二级/三级」或「L2」，**存进去的必须是 L1/L2/L3** ——
  // 早先这里把 L2 反着翻译成「二级」，于是说"给张伟标记二级关注"会写进一条
  // 页面筛不出、看板数不到的记录。
  const zh = (q.match(/(一级|二级|三级)/) || [])[1]
  const en = (q.match(/(L[1-3])/i) || [])[1]
  const lv = en ? en.toUpperCase() : (/** @type {Record<string, string>} */ ({ 一级: 'L1', 二级: 'L2', 三级: 'L3' }))[/** @type {string} */ (zh)] || ''
  if (!lv) return null
  const name = extractStudentName(q, storeStudentsRef())
  if (!name || typeof name !== 'string') return null
  const category = FOCUS_CATEGORY_WORDS.find(w => q.includes(w)) || ''
  return {
    tool: 'createFocus',
    params: { studentName: name, level: lv, category, reason: extractCause(q), date: extractDateAny(q) },
    missing: []
  }
}

/** storeStudentsRef 占位：detectDomainWrite 内部闭包赋值（避免在提取函数间传参） */
/** @type {any} */
let storeStudentsRef = () => []
/** @type {any[]} */
const DOMAIN_WRITE_RULES = [
  { id: 'createFocus', verbs: ['列入重点关注', '标记为重点关注', '放进重点关注', '新增重点关注', '重点跟踪'], match: null, extract: extractFocus },
  { id: 'createDiscipline', verbs: ['通报批评', '留校察看', '严重警告', '警告处分', '记过', '处分'], match: null, extract: extractDiscipline },
  { id: 'createFinance', verbs: ['贫困认定', '困难认定', '认定为', '评定为', '助学'], match: null, extract: extractFinance },
  { id: 'createLeave', verbs: ['离校', '留校', '回家', '返家'], match: null, extract: extractLeave },
  { id: 'createStay', verbs: ['住校外', '校外住宿', '搬出去住', '搬去校外', '外宿'], match: null, extract: extractStay },
  // 家长联系用正则：口语是「联系张伟家长」，动词被学生名隔开，includes 匹配不到
  { id: 'createPcontact', verbs: [], match: /(?:联系[\u4e00-\u9fa5]{0,4}家长|家长联系|家访|跟家长)/, extract: extractPcontact },
  { id: 'createHonor', verbs: ['获得', '评为', '评上', '荣获', '拿了', '拿下', '评出'], match: null, extract: extractHonor }
]

/**
 * 领域写检测：按规则表路由到工具并提取参数。
 * 每个规则先过查询守卫（统计/疑问词 → 查询，不抢答），再走提取。
 */
/**
 * @param {any} q
 * @param {any[]} students
 */
function detectDomainWrite(q, students) {
  storeStudentsRef = () => students || []
  for (const rule of DOMAIN_WRITE_RULES) {
    const hit = rule.match ? rule.match.test(q) : rule.verbs.some((/** @type {any} */ v) => q.includes(v))
    if (!hit) continue
    if (rule.guard && rule.guard.test(q)) continue
    if (looksLikeQuery(q)) continue
    const r = rule.extract(q)
    if (r) return r
  }
  storeStudentsRef = () => []
  return null
}

/* ────────────────────────── 批量写意图展开（任务 6：AI 自动录入） ────────────────────────── */

/** 正则转义（学生名进 RegExp 前必须转义，否则「李四」里的中括号类字符会当正则符号） */
/** @param {any} s */
function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 一句话里出现多个学生 + 同一写动作 → 拆成多条提案（批量自动录入）。
 *
 * 「张伟、李四、王芳获得校级三好学生」→ 3 条 createHonor。
 *
 * 展开规则：
 *   ① 整句先过了 detectWriteIntent（有合法写意图）才谈展开 —— 查询句不展开
 *   ② 问句里出现的**学生全名** ≥2 个才展开（名单 = 全名列举）
 *   ③ 对每个名字：把其他名字（连同顿号/逗号/和/与分隔）从问句里摘掉，
 *      用"单名问句"重走一遍 detectWriteIntent —— 参数按单名学生提，
 *      不会把「张伟请假，李四缺勤」误并成同一参数
 *   ④ 单名句提出的 tool 必须与整句一致（同类动作才拆批），
 *      某名字提不出合法意图就跳过，不硬凑
 *
 * @param {string} q 用户原话
 * @param {Array<any>} students 学生档案（认全名用）
 * @param {any} basePlan detectWriteIntent(整句) 的结果
 * @returns {any[]|null} 展开后的多条提案；不足两条返回 null
 */
export function expandWriteIntent(q, students, basePlan) {
  if (!basePlan || !q || !Array.isArray(students)) return null
  const names = [...new Set(students.map(s => String(s.name || '')).filter(n => n && q.includes(n)))]
  if (names.length < 2) return null
  const plans = []
  for (const nm of names) {
    const seg = (q.split(/[；;。]/)).find(s => s.includes(nm))
    if (!seg) continue
    // 考勤特例：动词跟在各自名字后面（「张伟请假，李四缺勤」），
    // 取名字之后出现的第一个考勤动词，不靠摘名重识别 —— 摘名会把对方的动词带进来
    if (basePlan.tool === 'createAttendance') {
      const after = seg.slice(seg.indexOf(nm) + nm.length)
      const type = ['请假', '缺勤', '迟到'].find(v => after.includes(v)) || basePlan.params.type
      plans.push({
        tool: 'createAttendance',
        params: { ...basePlan.params, studentName: nm, type },
        missing: []
      })
      continue
    }
    // 名单式（「张伟、李四获得校级三好学生」）：摘掉其他名字，保留本名重识别
    const others = names.filter(n => n !== nm)
    let singleQ = seg
    for (const o of others) {
      singleQ = singleQ.replace(new RegExp(`(?:[、，,和与]\\s*)?${escapeRegExp(o)}(?:\\s*[、，,和与])?`, 'g'), '')
    }
    singleQ = singleQ.replace(/^[\s、，,和与]+/, '').replace(/[\s、，,和与]+$/, '')
    const p = detectWriteIntent(singleQ, { students })
    if (p && p.tool === basePlan.tool) {
      p.params.studentName = nm
      plans.push(p)
    }
  }
  return plans.length >= 2 ? plans : null
}

/* ────────────────────────── 字段白名单（供校验复用） ────────────────────────── */

/** 工具 → 允许的字段 key 集合（writeOps 校验只认这里） */
export const WRITE_FIELD_WHITELIST = Object.fromEntries(
  Object.entries(WRITE_TOOLS).map(([id, t]) => [id, new Set([...t.fields.map(f => f.key), ...(t.required || [])])])
)

/** 某个工具允许写的集合存在吗（recordEditorFields 登记过 / 内置集合） */
/** @param {any} collection */
export function collectionWritable(collection) {
  if (collection === 'students' || collection === 'tasks' || collection === 'courses') return true
  return !!getRecordEditor(collection)
}

