/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 学生档案信息查询（从 answer.js 拆出，模块 G）。
 *
 * 按姓名/姓氏直接取数的纯函数与常量 —— 不依赖 answer.js 的意图表、
 * opts 体系与统计辅助，所以单独成文件。buildStudentRecordsAnswer 等
 * 仍需统计辅助的 build（如 buildStudentRecordsAnswer）后来落到了 answerBuilders.js，
 * 只从这里 import 它用到的函数。
 */
/* ────────────────────────── 学生信息与记录查询（按姓名直接取数） ────────────────────────── */
import { studentProfileRefs } from './studentRefs'

/** 学生档案字段 → 问题里的说法（同义词）。key 对应 student 对象字段。顺序即展示顺序。 */
export const STUDENT_INFO_WORDS = {
  phone: ['电话', '手机', '联系方式', '手机号', '号码', '联系电话', '联系号码'],
  idCard: ['身份证', '身份证号', '身份证号码'],
  studentNo: ['学号'],
  dorm: ['宿舍', '寝室', '公寓', '住在', '住哪', '住在哪', '住哪里'],
  homeAddr: ['家庭住址', '家庭地址', '住址', '地址', '家在哪', '家在哪里', '家在哪儿'],
  hometown: ['籍贯', '家乡', '老家'],
  birthday: ['生日', '出生日期', '出生年月', '多大', '年龄', '几岁'],
  nation: ['民族'],
  gender: ['性别', '男的女的', '是男是女', '男生女生'],
  class: ['班级', '几班', '哪个班', '什么班', '在哪个班'],
  major: ['专业', '什么专业'],
  department: ['学院', '什么学院'],
  politicalStatus: ['政治面貌', '政治状态'],
  email: ['邮箱', '电子邮件'],
  qq: ['QQ', 'qq'],
  hukou: ['户口', '户籍', '户口在哪', '户籍在哪'],
  emergency: ['紧急联系人', '家长电话', '联系人', '家属电话', '监护人'],
  family: ['家庭情况', '家庭成员', '家庭', '家人', '家里'],
  notes: ['备注', '情况备注']
}

export const STUDENT_FIELD_LABELS = {
  phone: '电话', idCard: '身份证号', studentNo: '学号', dorm: '宿舍',
  homeAddr: '家庭住址', hometown: '籍贯', birthday: '生日', nation: '民族',
  gender: '性别', class: '班级', major: '专业', department: '学院',
  politicalStatus: '政治面貌', email: '邮箱', qq: 'QQ', hukou: '户籍',
  emergency: '紧急联系人', family: '家庭情况', notes: '备注'
}

/**
 * 学生信息答案会全文输出的字段。
 *
 * 历史上一度在会话落盘时把这几样换成"见学生档案"指针，避免档案之外出现
 * 第二份副本。用户已确认产品决策：数据纯本机、不加密、隐私开关已删除、
 * 所有信息都能查 —— 会话里同样直接保留原文，答案当场输出完整值。
 * 名单保留在此仅作语义登记（供测试穷尽性断言与字段标签核验使用）。
 */
export const SENSITIVE_STUDENT_FIELDS = ['idCard', 'phone', 'homeAddr', 'emergency', 'family']

/** 由出生日期算周岁（格式 YYYY-MM-DD / YYYY-M-D），算不出返回 null
 * @param {any} birthday
 */
export function calcAge(birthday) {
  const m = String(birthday || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (!m) return null
  const b = new Date(+m[1], +m[2] - 1, +m[3])
  if (Number.isNaN(b.getTime())) return null
  const now = new Date()
  let age = now.getFullYear() - b.getFullYear()
  const beforeBirthday =
    now.getMonth() < b.getMonth() ||
    (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())
  if (beforeBirthday) age -= 1
  return age
}

/**
 * 从问题里提取学生姓名：**最长全名优先**（"张伟的处分" 不会先被 "伟的" 截走），
 * 找不到全名时支持「马*」这类模糊写法，返回同姓学生名单。
 * @returns {string | {fuzzy:string,names:string[]} | null}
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

/**
 * 自动姓氏匹配（模块 D）：用户说「杨同学最近怎么样」「小杰」这类**不写全名**
 * 的问法时，按姓氏在档案里找候选，代替"必须打全名才能查"。
 *
 * 触发条件收窄，避免误伤普通问句：
 *   · 原句里已有全名或 `马*` 模糊写法 → 交给 extractStudentName，这里不碰；
 *   · 只有「姓氏 + 同学/娃/那孩子」这种明确的"说学生"句式，且确实有同姓学生
 *     才触发；「哪个同学」「同学们」这种不含姓氏的不会命中。
 *
 * @returns {{fuzzy:string, names:string[]} | null} names 可能是多人（同姓）
 * @param {any} question
 * @param {any[]} students
 */
export function fuzzyStudentMatch(question, students) {
  const q = String(question || '')
  if (!students || !students.length || !q) return null
  const names = [...new Set(students.map(s => String(s.name || '')).filter(Boolean))]
  if (!names.length) return null
  const m = q.match(/([\u4e00-\u9fa5])(?:同学|娃|那孩子|那小子|那姑娘)/)
  if (!m) return null
  const same = names.filter(n => n.startsWith(m[1]))
  if (!same.length) return null
  return { fuzzy: m[1], names: same }
}

/** 按姓名匹配 resolve 出学生记录（支持重名：全部返回）
 * @param {any} studentMatch
 * @param {any} store
 */
export function resolveStudentMatches(studentMatch, store) {
  const students = /** @type {any[]} */ (store.students) || []
  if (typeof studentMatch === 'string') {
    return students.filter(s => String(s.name) === studentMatch)
  }
  return students.filter(s => studentMatch.names.includes(String(s.name)))
}

/** 命中问题的学生档案字段（多个字段词可同时命中，如「电话以及身份证号」）
 * @param {any} question
 */
export function matchedStudentFields(question) {
  const q = String(question || '')
  const hits = []
  for (const [key, words] of Object.entries(STUDENT_INFO_WORDS)) {
    if (words.some(w => q.includes(w))) hits.push(key)
  }
  return hits
}

/** 把学生档案某字段渲染成人话（宿舍 / 紧急联系人 / 家庭情况需要拼装）
 * @param {any} student
 * @param {any} key
 */
export function renderStudentField(student, key) {
  const s = student || {}
  switch (key) {
    case 'dorm':
      return [s.dormBuilding, s.dormRoom].filter(Boolean).join('') || '未登记'
    case 'emergency': {
      const text = [s.emergencyContact, s.emergencyRelation && `（${s.emergencyRelation}）`, s.emergencyPhone].filter(Boolean).join('')
      return text || '未登记'
    }
    case 'family': {
      const fam = s.family
      if (!fam || !Array.isArray(fam.members) || !fam.members.length) return '未登记'
      const members = fam.members.map((/** @type {any} */ m) => {
        const bits = [m.role, m.name, m.job && `（${m.job}）`, m.health && m.health !== '无' ? `身体${m.health}` : '', m.note && m.note !== '无' ? `备注：${m.note}` : ''].filter(Boolean)
        return bits.join(' ')
      })
      return `${fam.count || members.length + 1} 口人：${members.join('；')}`
    }
    case 'birthday': {
      const b = s.birthday
      if (!b) return '未登记'
      const age = calcAge(b)
      return `${b}${age != null ? `（${age} 岁）` : ''}`
    }
    default:
      return s[key] || '未登记'
  }
}

/**
 * 学生档案字段查询。
 * 字段词命中才作答（"张伟的电话"）；force=true 时无字段词也给出常用信息（"张伟"）。
 * @param {any} question
 * @param {any} studentMatch
 * @param {any} store
 * @param {any} options
 */
export function buildStudentInfoAnswer(question, studentMatch, store, options = {}) {
  const students = resolveStudentMatches(studentMatch, store)
  if (!students.length) return null
  const fields = matchedStudentFields(question)
  const force = options.force && !fields.length
  // 没有字段词、也不是 force（只有姓名）：让位给关联记录查询
  if (!force && !fields.length) return null
  const lines = []
  for (const s of students) {
    lines.push(`${s.name} · ${s.class || ''} · ${s.gender || ''}`)
    if (force) {
      for (const k of ['studentNo', 'phone', 'idCard', 'dorm', 'homeAddr', 'politicalStatus', 'nation', 'birthday', 'emergency', 'family']) {
        lines.push(`· ${(/** @type {Record<string, string>} */ (STUDENT_FIELD_LABELS))[k]}：${renderStudentField(s, k)}`)
      }
    } else {
      for (const k of fields) {
        lines.push(`· ${(/** @type {Record<string, string>} */ (STUDENT_FIELD_LABELS))[k]}：${renderStudentField(s, k)}`)
      }
    }
  }
  if (!lines.length) return null
  return {
    lines,
    // 批次一 1A/1C：入口带学生身份、落到「基础信息」页签。以前是笼统一句
    // 「打开档案」跳到列表页，用户还得自己在列表里再找一遍刚问的那个人，
    // 点进去还得再找一遍刚才问的那个字段。
    refs: studentProfileRefs(students, fields.length ? 'basics' : ''),
    containsNames: true,
    narratable: false,
    isEmpty: false
  }
}
