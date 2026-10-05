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
 * 落盘时必须只留指针的学生字段。
 *
 * 判据不是"涉不涉及隐私"四个字，而是**这份数据在档案之外还有没有存在的必要**：
 * 身份证号 / 联系电话 / 家庭住址 / 紧急联系人（含家长电话）/ 家庭成员，这几样
 * 一旦进了聊天记录，档案之外就多出一**第二份**副本 —— 档案里能改、能删，
 * 聊天记录里那份看不见、改不了，还会被整库快照带进 20 份明文备份；更要紧的是
 * **「删掉这个学生」删不掉它**（档案页把人删了，会话里那句还留在磁盘上）。
 * 而聊天记录本来只是"我问过什么、它答过什么"的台账，不是数据仓库。
 *
 * **不是** `ai/schema.js` 里那个 `sensitive`：那个管的是"能不能参与统计"
 * （身份证号求平均没有意义），两件事别合并 —— 并进来会让电话这类
 * 本来能用来分组的字段被一并挡在统计之外。
 *
 * 没把 学号 / 宿舍 / 政治面貌 列进来：它们是校内定位信息，会话里留着
 * （"张伟住哪个宿舍"回头再看一眼）比删掉更有用。
 */
export const SENSITIVE_STUDENT_FIELDS = ['idCard', 'phone', 'homeAddr', 'emergency', 'family']

/** 敏感字段落盘后留下的**指针**。原文仍在学生档案里，答案上的 refs 一点就到。 */
export const REDACTED_VALUE = '见学生档案'

/**
 * 把一段结论里的敏感字段行换成指针。**行级、按字段名匹配。**
 *
 * 按"字段名"而不是按"值"来替换是刻意的：按值替换要求 renderStudentField 的输出
 * 与这里逐字相同，哪天改一个格式（紧急联系人加个括号、家庭情况换个连接符）
 * 就会**静默漏掉**，而漏掉的表现是"磁盘上多了一份身份证号" —— 没有任何界面会告诉你。
 * 行首那个 `· 身份证号：` 用的是 STUDENT_FIELD_LABELS，与渲染同源。
 *
 * 幂等：已经是指针的行再跑一遍还是它（`见学生档案` 不是标签）。
 */
export function redactStudentSensitive(text) {
  const s = String(text || '')
  if (!s) return s
  const heads = SENSITIVE_STUDENT_FIELDS
    .map(k => STUDENT_FIELD_LABELS[k])
    .filter(Boolean)
    .map(label => `· ${label}：`)
  if (!heads.length) return s
  return s.split('\n').map((line) => {
    const hit = heads.find(h => line.startsWith(h))
    return hit ? hit + REDACTED_VALUE : line
  }).join('\n')
}

/** 由出生日期算周岁（格式 YYYY-MM-DD / YYYY-M-D），算不出返回 null */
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

/** 按姓名匹配 resolve 出学生记录（支持重名：全部返回） */
export function resolveStudentMatches(studentMatch, store) {
  const students = store.students || []
  if (typeof studentMatch === 'string') {
    return students.filter(s => String(s.name) === studentMatch)
  }
  return students.filter(s => studentMatch.names.includes(String(s.name)))
}

/** 命中问题的学生档案字段（多个字段词可同时命中，如「电话以及身份证号」） */
export function matchedStudentFields(question) {
  const q = String(question || '')
  const hits = []
  for (const [key, words] of Object.entries(STUDENT_INFO_WORDS)) {
    if (words.some(w => q.includes(w))) hits.push(key)
  }
  return hits
}

/** 把学生档案某字段渲染成人话（宿舍 / 紧急联系人 / 家庭情况需要拼装） */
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
      const members = fam.members.map(m => {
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
        lines.push(`· ${STUDENT_FIELD_LABELS[k]}：${renderStudentField(s, k)}`)
      }
    } else {
      for (const k of fields) {
        lines.push(`· ${STUDENT_FIELD_LABELS[k]}：${renderStudentField(s, k)}`)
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