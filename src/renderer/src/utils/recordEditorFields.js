/**
 * 档案内编辑的字段配置。
 *
 * 学生全息档案抽屉里，每个记录域都允许直接「新增 / 编辑 / 删除」—— 这就是
 * "学生档案是唯一事实源" 的体现：不用切回各栏目页，翻开档案就能维护。
 *
 * 每个字段必须带 `key`（写入记录对象的存储键），与 `utils/studentProfile.js`
 * 里 RECORD_SECTIONS 的展示字段、以及各栏目 View 里 EditorModal 的 formFields
 * 保持同一套命名。**历史教训：字段缺 key 时，EditorModal 会把值绑到
 * `formData['undefined']`，表现为"谈话内容保存了却记不上"** —— key 是硬要求。
 *
 * 字段类型映射到 EditorModal 支持的类型：input / textarea / select / date /
 * number / switch。
 */

const PARTY_STAGES = ['入党申请', '入党积极分子', '发展对象', '预备党员', '正式党员']
const LEAGUE_STAGES = ['入团申请', '入团积极分子', '培养考察', '发展对象', '正式团员']
const FOCUS_CATEGORY = ['心理', '学业', '经济', '行为']
const FOCUS_LEVEL = ['L1', 'L2', 'L3']
const PSYCH_RISK = ['高危', '中危', '一般']
const WARN_LEVEL = ['红', '橙', '黄']
const DISCIPLINE_LEVEL = ['警告', '严重警告', '记过', '留校察看', '开除学籍']
const DISCIPLINE_STATUS = ['生效中', '已撤销']
const GRADUATE_STATUS = ['已签约', '待就业', '未就业']
const SAFETY_LEVEL = ['一般', '较重', '严重']
const SAFETY_STATUS = ['处理中', '已处理', '已上报']
const LEAVE_STATUS = ['离校', '返校', '留校', '延迟返校']
const STAY_STATUS = ['在校住宿', '校外住宿', '已搬回']
const ZONGCE_GRADE = ['优秀', '良好', '合格', '不合格']

// 学校荣誉 / 班干部 / 贫困帮扶 枚举：统一来自 constants/school.js
import {
  HONOR_TYPES, SINGLE_SCHOLARSHIP_TYPES, honorLevelOptions, ORG_POSITIONS, FINANCE_TYPES, POVERTY_BASIS, financeLevelOptions, financeStatusOptions
} from './constants/school'
// 枚举值域一律从 constants/ 取，**不在这里另抄一份**：
// 谈话方式、家长联系、预警状态这三组以前都是本文件私有，和栏目页各写各的，
// 于是「档案里能选的值」与「栏目页能选的值」是两套（详见 constants/status.js 的注释）。
import { TALK_WAYS, PCONTACT_WAYS, PCONTACT_RESULTS, WARNHELP_STATUS } from './constants/status'
import { TERM_OPTIONS } from './dates'

function sel(key, label, options, extra = {}) {
  return { key, label, type: 'select', options, ...extra }
}
function input(key, label, extra = {}) {
  return { key, label, type: 'input', ...extra }
}
function area(key, label, extra = {}) {
  return { key, label, type: 'textarea', rows: 2, ...extra }
}
function num(key, label, extra = {}) {
  return { key, label, type: 'number', ...extra }
}

/**
 * 每个域的编辑字段。key 即记录集合在 store 上的名字（与 RECORD_SECTIONS.key
 * 一致，成绩用独立键 'scores'，综测用 'zongce'）。`title` 是"新增一条"按钮的文案。
 */
export const RECORD_EDITOR_FIELDS = {
  talks: {
    title: '谈话记录',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      sel('way', '方式', TALK_WAYS),
      input('topic', '主题'),
      area('content', '内容'),
      area('assessment', '研判'),
      area('measures', '措施'),
      { key: 'followUp', label: '需回访', type: 'switch' },
      { key: 'followUpDate', label: '回访日期', type: 'date' }
    ]
  },
  attendance: {
    title: '考勤记录',
    fields: [
      sel('type', '类型', ['请假', '缺勤', '迟到']),
      { key: 'startDate', label: '开始日期', type: 'date' },
      { key: 'endDate', label: '结束日期', type: 'date' },
      sel('startPeriod', '开始节次', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
      sel('endPeriod', '结束节次', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
      input('course', '课程', { placeholder: '按课请假时自动填入' }),
      area('reason', '请假理由 / 说明')
    ]
  },
  focus: {
    title: '重点关注',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      sel('category', '类别', FOCUS_CATEGORY),
      sel('level', '等级', FOCUS_LEVEL),
      area('reason', '原因'),
      area('measures', '措施'),
      input('tags', '标签', { placeholder: '逗号分隔' })
    ]
  },
  psych: {
    title: '心理关注',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      input('scale', '量表'),
      num('score', '得分'),
      sel('riskLevel', '风险等级', PSYCH_RISK),
      area('assessment', '评估'),
      area('intervention', '干预措施'),
      { key: 'relieved', label: '已缓解', type: 'switch' }
    ]
  },
  warnhelp: {
    title: '学业预警',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      sel('warnType', '预警类型', ['成绩预警', '学分预警', '考勤预警']),
      input('course', '课程'),
      sel('level', '等级', WARN_LEVEL),
      area('reason', '原因'),
      area('measures', '帮扶措施'),
      sel('status', '状态', WARNHELP_STATUS)
    ]
  },
  pcontact: {
    title: '家长联系',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      sel('way', '方式', PCONTACT_WAYS),
      input('topic', '主题'),
      area('content', '内容'),
      area('feedback', '家长反馈'),
      sel('result', '结果', PCONTACT_RESULTS)
    ]
  },
  discipline: {
    title: '处分记录',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      input('type', '处分类型'),
      sel('level', '等级', DISCIPLINE_LEVEL),
      area('reason', '原因'),
      area('description', '描述'),
      area('measures', '教育措施'),
      sel('status', '状态', DISCIPLINE_STATUS)
    ]
  },
  honor: {
    title: '荣誉奖励',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      sel('term', '学期', TERM_OPTIONS),
      input('title', '奖项名称'),
      sel('type', '类型', HONOR_TYPES),
      sel('subtype', '单项类别', (form) => form.type === '单项奖学金' ? SINGLE_SCHOLARSHIP_TYPES : []),
      sel('level', '级别', (form) => honorLevelOptions(form.type)),
      input('issuer', '颁发单位'),
      area('notes', '备注')
    ]
  },
  finance: {
    title: '资助帮扶',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      sel('term', '学期', TERM_OPTIONS),
      sel('type', '资助类型', FINANCE_TYPES),
      sel('level', '等级', (form) => financeLevelOptions(form.type)),
      sel('basis', '认定依据', POVERTY_BASIS),
      num('amount', '金额'),
      area('reason', '原因'),
      sel('status', '状态', (form) => financeStatusOptions(form.type)),
      area('notes', '备注')
    ]
  },
  compAwards: {
    title: '科创获奖',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      sel('term', '学期', TERM_OPTIONS),
      input('compName', '竞赛名称'),
      sel('authorOrder', '作者次序', ['第一作者', '第二作者', '第三作者', '第四作者', '第五作者', '其他']),
      sel('awardLevel', '获奖级别', ['国家级', '省级', '校级']),
      sel('awardGrade', '获奖等级', ['一等奖', '二等奖', '三等奖']),
      area('notes', '备注')
    ]
  },
  compWorks: {
    title: '科创成果',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      sel('term', '学期', TERM_OPTIONS),
      sel('type', '成果类型', ['论文', '发明专利', '实用新型专利', '软著']),
      input('title', '成果名称'),
      { key: 'level', label: '级别', type: 'select', options: ['国家级', '省级', '校级'], hidden: (form) => form.type === '论文' },
      { key: 'notes', label: '备注', type: 'textarea', rows: 2, placeholder: '论文可填写分区（如 SCI 一区、中文核心），其余填写备注' }
    ]
  },
  party: {
    title: '党团发展',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      sel('kind', '类别', ['党员发展', '团员发展']),
      sel('stage', '发展阶段', (form) => (form.kind === '团员发展' ? LEAGUE_STAGES : PARTY_STAGES)),
      area('note', '说明'),
      area('notes', '备注')
    ]
  },
  org: {
    title: '任职情况',
    fields: [
      { key: 'startDate', label: '开始日期', type: 'date' },
      { key: 'endDate', label: '结束日期', type: 'date' },
      sel('position', '职务', ORG_POSITIONS),
      input('org', '组织'),
      area('note', '说明')
    ]
  },
  graduate: {
    title: '就业去向',
    fields: [
      { key: 'signDate', label: '签约日期', type: 'date' },
      input('company', '单位'),
      input('position', '岗位'),
      input('city', '城市'),
      num('salary', '月薪'),
      sel('status', '状态', GRADUATE_STATUS),
      area('note', '说明')
    ]
  },
  safety: {
    title: '安全事件',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      input('title', '事件类型'),
      sel('level', '级别', SAFETY_LEVEL),
      area('description', '描述'),
      area('handling', '处理情况'),
      sel('status', '状态', SAFETY_STATUS)
    ]
  },
  leave: {
    title: '离校返校',
    fields: [
      { key: 'leaveDate', label: '离校日期', type: 'date' },
      { key: 'returnDate', label: '返校日期', type: 'date' },
      sel('status', '状态', LEAVE_STATUS),
      input('destination', '去向'),
      area('reason', '原因'),
      { key: 'parentKnown', label: '家长知情', type: 'switch' }
    ]
  },
  stay: {
    title: '校外住宿',
    fields: [
      { key: 'startDate', label: '开始日期', type: 'date' },
      { key: 'endDate', label: '结束日期', type: 'date' },
      input('address', '住宿地址'),
      area('reason', '原因'),
      sel('status', '状态', STAY_STATUS),
      input('emergencyContact', '紧急联系人'),
      input('emergencyPhone', '联系电话')
    ]
  },
  scores: {
    title: '成绩',
    fields: [
      { key: 'date', label: '日期', type: 'date' },
      input('subject', '科目'),
      num('score', '分数'),
      num('fullScore', '满分', { max: 100 }),
      input('examName', '考试名称')
    ]
  },
  zongce: {
    title: '综测成绩',
    fields: [
      input('term', '学期', { placeholder: '如：2025-2026学年第一学期' }),
      num('total', '总分', { max: 150 }),
      sel('grade', '等级', ZONGCE_GRADE),
      num('rank', '排名'),
      num('moral', '思想品德', { max: 30 }),
      num('academic', '学业水平', { max: 50 }),
      num('physical', '体育健康', { max: 20 }),
      num('aesthetic', '美育素养', { max: 20 }),
      num('labor', '劳动实践', { max: 20 }),
      num('innovation', '创新实践', { max: 20 }),
      area('notes', '备注')
    ]
  }
}

/** 取值：某域存在编辑配置才返回，否则 null（档案里不给编辑的域不渲染操作）。 */
export function getRecordEditor(key) {
  return RECORD_EDITOR_FIELDS[key] || null
}
