/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 学生记录规范化
 * 参考辅导员平台 data.js normStudent（40+ 字段）
 *
 * 这里是学生对象的**唯一构造口**（启动读备份 / 名单导入 / 档案表单新增都走它），
 * 所以"民族、年级的写法归一"也放在这里 —— 见 normalize/dict.js：
 * `汉/汉族/汉族␣` 归一成 `汉族`，`2024` 归一成 `2024级`。
 */
import { uid, today } from '../dates'
import { normalizeGrade, normalizeNation } from './dict'

/**
 * 学生记录标准形状（40+ 字段）
 */
export function normalizeStudent(/** @type {any} */ raw) {
  const student = {
    // 基本信息
    id: raw.id || uid('stu'),
    studentNo: String(raw.studentNo || raw.student_no || raw.student_number || '').trim(),
    name: String(raw.name || raw.full_name || '').trim(),
    gender: ['男', '女'].includes(raw.gender) ? raw.gender : '',
    birthday: raw.birthday || raw.birth_date || '',
    nation: normalizeNation(raw.nation || raw.ethnicity),
    idCard: String(raw.idCard || raw.id_card || '').trim(),
    phone: String(raw.phone || raw.tel || raw.mobile || '').trim(),
    email: String(raw.email || '').trim(),
    qq: String(raw.qq || '').trim(),

    // 学籍信息
    class: String(raw.class || raw.class_name || raw.className || '').trim(),
    major: String(raw.major || raw.major_name || '').trim(),
    department: String(raw.department || raw.dept || raw.college_name || raw.college || '').trim(),
    grade: normalizeGrade(raw.grade || raw.enrollYear || raw.enroll_year),
    level: normalizeLevel(raw.level || raw.studentType || raw.student_type || ''),
    eduYears: parseInt(raw.eduYears || raw.edu_years || raw.eduyears || 4) || 4,
    enrollDate: raw.enrollDate || raw.enroll_date || raw.enrollment_date || '',
    graduationDate: raw.graduationDate || raw.graduation_date || '',
    graduateSchool: String(raw.graduateSchool || raw.graduate_school || raw.highSchool || raw.high_school || '').trim(),
    status: normalizeStatus(raw.status || raw.enrollment_status || '在读'),
    counselorName: String(raw.counselorName || raw.counselor_name || raw.counselor || '').trim(),

    // 地址信息
    hometown: String(raw.hometown || raw.origin || raw.birthplace || '').trim(),
    homeAddr: String(raw.homeAddr || raw.home_addr || raw.address || '').trim(),

    // 户籍信息
    hukouLocation: String(raw.hukouLocation || raw.hukou_location || raw.householdLocation || raw.household_location || '').trim(),
    hukouType: String(raw.hukouType || raw.hukou_type || raw.householdType || raw.household_type || '').trim(),

    // 宿舍信息
    dormBuilding: String(raw.dormBuilding || raw.dorm_building || '').trim(),
    dormRoom: String(raw.dormRoom || raw.dorm_room || raw.dorm || '').trim(),

    // 家庭信息（家长姓名/电话已不在表单与档案展示，由 family.members 承载父母信息；
    // 以下两键仅为兼容旧数据与 Excel 导入而保留）
    parentName: String(raw.parentName || raw.parent_name || '').trim(),
    parentPhone: String(raw.parentPhone || raw.parent_phone || '').trim(),
    emergencyContact: String(raw.emergencyContact || raw.emergency_contact || '').trim(),
    emergencyRelation: String(raw.emergencyRelation || raw.emergency_relation || '').trim(),
    emergencyPhone: String(raw.emergencyPhone || raw.emergency_phone || '').trim(),

    // 家庭情况：人数(含本人) + 成员（角色/姓名/电话/身体情况/工作）
    family: normalizeFamily(raw.family),

    // 政治面貌
    politicalStatus: raw.politicalStatus || raw.political_status || raw.politics || '',
    joinDate: raw.joinDate || raw.join_date || '',

    // 学业信息
    academicScore: parseFloat(raw.academicScore || raw.academic_score || 0) || 0,
    credits: parseFloat(raw.credits || 0) || 0,
    classRank: parseInt(raw.classRank || raw.class_rank || 0) || 0,

    // 标签与分类
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    focus: raw.focus || '',
    focusLevel: raw.focusLevel || raw.focus_level || '',
    crisisLevel: raw.crisisLevel || raw.crisis_level || '',
    crisisRelieved: !!raw.crisisRelieved || !!raw.crisis_relieved,

    // 备注与自定义
    notes: String(raw.notes || raw.note || '').trim(),
    customFields: raw.customFields || raw.custom_fields || {},
    customFieldMeta: raw.customFieldMeta || raw.custom_field_meta || {},

    // 照片
    // photo 是压缩后的 data URL（见 utils/image.js），单头像场景直接用字符串，
    // 不绕 photoAssets 那一层。photoIds/photoAssets 是同一个 normalize 里预留的
    // 多图挂载点，目前没有写入方，保留给以后。
    photo: String(raw.photo || '').trim(),
    photoIds: Array.isArray(raw.photoIds) ? raw.photoIds : [],
    photoAssets: raw.photoAssets || {},

    // 时间戳
    createdAt: raw.createdAt || raw.created_at || today(),
    updatedAt: raw.updatedAt || raw.updated_at || today()
  }

  // 未知字段收入 customFields
  const knownKeys = new Set(Object.keys(student))
  for (const [key, value] of Object.entries(raw)) {
    if (!knownKeys.has(key) && value !== undefined && value !== null && value !== '') {
      student.customFields[key] = value
    }
  }

  return student
}

/**
 * 规范化在读状态
 */
/** @param {any} raw */
function normalizeFamily(raw) {
  if (!raw || typeof raw !== 'object') return { count: '', members: [] }
  const members = Array.isArray(raw.members)
    ? raw.members.map((/** @type {any} */ m) => ({
        role: String((m && m.role) || '').trim(),
        name: String((m && m.name) || '').trim(),
        phone: String((m && m.phone) || '').trim(),
        health: String((m && m.health) || '').trim(),
        job: String((m && m.job) || '').trim(),
        note: String((m && m.note) || '').trim()
      }))
    : []
  return {
    count: String(raw.count ?? raw.familyCount ?? ''),
    members
  }
}

/** @param {any} value */
function normalizeStatus(value) {
  /** @type {Record<string, string>} */
  const map = {
    '在读': '在读', 'enrolled': '在读',
    '休学': '休学', 'suspended': '休学',
    '退学': '退学', 'withdrawn': '退学',
    '毕业': '毕业', 'graduated': '毕业',
    '结业': '结业', 'completed': '结业',
    '肄业': '肄业', 'incomplete': '肄业',
    '转学': '转学', 'transferred': '转学',
    '开除': '开除', 'expelled': '开除',
    '保留学籍': '保留学籍', 'reserved': '保留学籍'
  }
  return map[String(value).trim()] || value || '在读'
}

/**
 * 规范化培养层次
 */
/** @param {any} value */
function normalizeLevel(value) {
  /** @type {Record<string, string>} */
  const map = {
    '本科': 'undergraduate', '本科生': 'undergraduate', 'undergraduate': 'undergraduate',
    '硕士': 'graduate', '研究生': 'graduate', '硕士研究生': 'graduate', 'graduate': 'graduate',
    '博士': 'doctoral', '博士研究生': 'doctoral', 'doctoral': 'doctoral'
  }
  return map[String(value).trim()] || ''
}

/**
 * 学生身份唯一键
 */
export function studentIdentityKey(/** @type {any} */ student) {
  return `${student.studentNo}::${student.level}`
}
