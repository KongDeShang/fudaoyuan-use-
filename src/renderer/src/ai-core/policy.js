/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * AI 懂制度 —— 学校制度的知识库与判定层（任务 5）。
 *
 * 目标：AI 助手对"学业预警 / 补考 / 重修 / 免修免听 / 体育保健课 / 网络课程 /
 * 家庭经济困难认定"这类制度问题给出**权威、可核对的答案**，而不是让本地模型
 * 编一个"大概是这样"。
 *
 * 两条路都吃它：
 *   · 旧最小档（纯润色）→ 规则层 answerQuestion 直接命中制度分支，模型只润色；
 *   · 4B/8B 挡位（可自行规划）→ 制度问句同样先走规则层（制度是"政策事实"，
 *     不需要查阅学生数据，规则层给的就是最终答案），避免模型规划查询时跑偏。
 *
 * 事实来源（2026-10 录入）：
 *   · 学业预警：学校学业预警制度（黄色 5≤x<10、红色 ≥10，按学期，夏季并入春季）；
 *   · 补考/重修/免修免听/体育保健课/网络课程：教务管理相关规定第二十二~三十条；
 *   · 家庭经济困难认定：《关于做好2026年家庭经济困难学生认定工作的通知》
 *     （石家庄铁道大学，学生资助管理中心，2026-09-13）。
 */

import { creditOf, isPassing } from '../utils/scoreStats'
import { WARN_YELLOW, WARN_RED } from '../utils/constants/status'

/* ────────────────────────── 制度条目 ────────────────────────── */

/**
 * 制度知识条目。answer 是静态行（知识本身），judge 是可选的数据判定函数。
 * keywords 是触发词（含部分词即可命中），额外用 guard 排除查询类问句。
 */
const STUDY_WARN_RULE = {
  id: 'policy-study-warn',
  title: '学业预警制度',
  keywords: ['学业预警', '黄色预警', '红色预警', '预警等级', '预警标准'],
  answer: [
    '学业预警按学期进行，预警期为一学期，分为两级（由低到高）：黄色预警、红色预警。',
    '黄色预警：一学期必修课（不含重修）不及格学分达到 5 学分、未到 10 学分的。',
    '红色预警：一学期必修课（不含重修）不及格学分达到 10 学分及以上的。',
    '夏季学期不单独计算，合并到春季学期一并核算。'
  ],
  refs: [{ label: '学业预警', route: '/warnhelp' }]
}

const RETEST_RULE = {
  id: 'policy-retest',
  title: '补考规定（正考不及格）',
  keywords: ['补考', '正考不及格', '不及格可以'],
  answer: [
    '必修课正考成绩 30 分（含）以上可补考一次；30 分以下不能补考，只能申请重修。',
    '限选课正考不及格可补考一次。',
    '任选课和单独开设的实验、实习、课程设计、毕业设计（论文）不安排补考。',
    '补考时间一般安排在春季学期开学后两周内、秋季学期开学之前两周内进行。',
    '最后一学期开设的理论课程考核成绩未及格的，在毕业前由开课单位专门安排一次补考。'
  ]
}

const RETAKE_RULE = {
  id: 'policy-retake',
  title: '重修规定',
  keywords: ['重修', '重新修读', '刷分'],
  answer: [
    '有下列情形之一的，可申请重修：①必修课正考成绩 30 分以下的；②必修课、限选课缓考或补考后仍不及格的；③单独开设的实验、实习、课程设计正考不及格的；④前述情形重修后仍不及格的；⑤对已修读且考核及格的课程成绩不满意的。',
    '因学籍异动、培养方案变动等原因无法重修原课程时，由学生本人提出申请，开课单位审批并制定方案，报教务处批准后参加相应课程重修或考核。',
    '重修一般随本专业下一年级进行；重修须参加选课，未在规定时间内完成重修选课的，视为自动放弃重修机会。'
  ]
}

const EXEMPT_RULE = {
  id: 'policy-exempt',
  title: '免修与免听规定',
  keywords: ['免修', '免听', '免修免听', '学有余力'],
  answer: [
    '适用条件：已修读的必修课、限选课正考全部及格，无补考记录，平均学分绩点达到 3.3 且学有余力的学生，可申请免修和免听。',
    '免修：开学第一周内提出申请，提交学习笔记和作业等自学材料，经任课教师同意、开课单位和所在院（系）批准、教务处备案，第二周参加免修考试，成绩达 75 分（含）以上方可免修。',
    '免听：从第二学期开始，可申请免听本学期开设的课程，每学期最多不超过 3 门；免听申请于每学期第五周前提出，经批准备案后须参加规定考核，成绩按正考记载。',
    '不适用：思想政治理论课、体育课、含实验的课程和集中实践环节原则上不得申请免修和免听。',
    '退役大学生士兵复学或入学后，可申请免修思想政治、体育、国防教育、军事技能训练等课程。'
  ]
}

const PE_HEALTH_RULE = {
  id: 'policy-pe-health',
  title: '体育保健课规定',
  keywords: ['保健课', '体育课', '体育保健', '身体原因不能上体育'],
  answer: [
    '学生因身体原因不能参加体育课的，由本人申请，持学校医院或二级甲等以上医院诊断证明，经体育部审批、所在院（系）和教务处备案，可免于跟班上课。',
    '免跟班上课的学生须参加体育部安排的保健课，考核合格按 60 分计入成绩。',
    '体育保健课手续在每学期第四周前办理，有关资料装入本人档案。'
  ]
}

const ONLINE_COURSE_RULE = {
  id: 'policy-online-course',
  title: '开放网络课程认定',
  keywords: ['网络课程', '开放课程', '在线课程'],
  answer: [
    '学生可以参加学校认可的开放式网络课程学习，修读的课程成绩（学分）经院（系）审查同意、报教务处备案，予以承认。'
  ]
}

/** 家庭经济困难认定：申报资格 + 认定条件 + 等级 + 流程（2026 年通知） */
const POVERTY_RULE = {
  id: 'policy-poverty',
  title: '家庭经济困难学生认定',
  keywords: ['贫困认定', '困难认定', '困难生', '贫困生', '认定等级', '困难等级', '建档立卡'],
  answer: [
    '申报资格（须同时具备）：在校全日制本科生；热爱祖国、拥护党的领导；遵守宪法法律和校规校纪；诚实守信、道德品质优良；勤奋学习、积极上进；家庭经济困难、生活俭朴。',
    '认定主要依据六类因素：家庭经济因素、特殊群体因素、地区经济社会发展水平因素、突发状况因素、学生消费因素、其它影响家庭经济状况的因素。',
    '认定等级分三档：A等＝家庭经济特别困难；B等＝家庭经济困难；C等＝家庭经济一般困难。',
    '有下列情况之一者，经县级及以上扶贫、民政、残联等部门认定的，可直接认定为"家庭经济特别困难"（A等）：①建档立卡家庭经济困难学生；②最低生活保障家庭学生；③特困供养学生；④孤残学生；⑤烈士子女；⑥家庭经济困难残疾学生和家庭经济困难残疾人子女。（需提供必要依据和支持材料）',
    '其余按在校日常生活、消费情况评定，可参考：低收入家庭学生（人均收入在最低生活保障标准 1.5 倍以下或县级以上人民政府认定标准以下，且家庭财产符合规定）、非贫困低收入户学生、非持续稳定脱贫户学生、因重大自然灾害/家庭成员突发重大疾病或意外造成家庭经济困难的学生。学校不要求学生提供有关部门出具的家庭经济困难证明。',
    '认定流程（2026 年）：班级评议阶段（9月14日—9月18日，班级公示 3 个工作日）→ 院系审核阶段（9月19日—9月24日，院系公示 5 个工作日）→ 学校审批阶段（9月28日—10月10日，全校公示 5 个工作日）后建立困难生数据库。',
    '建档立卡家庭经济困难学生务必参加贫困认定评选；评议坚持公开透明、不伤害学生自尊心；纸质材料按"先年级、后班级、再学号"升序整理报送。'
  ],
  refs: [{ label: '家庭困难', route: '/finance' }]
}

/** 全部制度条目，按触发优先级排列（具体在前、宽泛在后） */
const POLICY_TOPICS = [
  STUDY_WARN_RULE,
  RETEST_RULE,
  RETAKE_RULE,
  EXEMPT_RULE,
  PE_HEALTH_RULE,
  ONLINE_COURSE_RULE,
  POVERTY_RULE
]

/* ────────────────────────── 判定函数 ────────────────────────── */

/**
 * 按学业预警制度判定预警等级（"懂制度"的关键增量：把制度落到学生成绩上）。
 *
 * 口径：取**正考**（首考，不含补考/重修轮次）不及格记录，累计不及格学分。
 * 记录若带 `courseType` 且为 '必修'/'选修' 之一，则只统计必修课（与制度表述一致）；
 * 不带课程性质（成绩单无此列）时按全部课程正考统计，并在答案中注明口径。
 *
 * @param {any[]} records 成绩记录（score 集合里某学生某学期的记录）
 * @param {{ term?: string }} [opts] term 限定学期（不传则全学期合并判定）
 * @returns {{ level: 'red'|'yellow'|null, failingCredits: number, note?: string }}
 */
export function judgeStudyWarning(records, opts = {}) {
  const rows = (records || []).filter(r => {
    if (opts.term && r.term !== opts.term) return false
    const exam = String(r.examName || '')
    if (exam.includes('补考') || exam.includes('重修')) return false
    return !isPassing(r)
  })
  const typed = rows.filter(r => r.courseType === '必修')
  const target = typed.length ? typed : rows
  const note = typed.length === 0 && rows.length > 0
    ? '成绩记录未区分课程性质，按全部课程正考不及格学分判定'
    : undefined
  const failingCredits = target.reduce((sum, r) => sum + (creditOf(r) || 0), 0)
  /** @type {'red'|'yellow'|null} */
  let level = null
  if (failingCredits >= 10) level = 'red'
  else if (failingCredits >= 5) level = 'yellow'
  return { level, failingCredits: Math.round(failingCredits * 100) / 100, note }
}

/** 预警等级的中文名（字面量与 Warnhelp.vue 同一份，见 constants/status.js）
 * @param {any} level
 */
export function studyWarnLevelName(level) {
  return level === 'red' ? WARN_RED : level === 'yellow' ? WARN_YELLOW : null
}

/**
 * 按认定通知判定贫困认定参考等级（"懂制度"的另一个落地：把认定条件变成判定）。
 *
 * a 类（直接认定 A 等）：建档立卡 / 低保 / 特困供养 / 孤残 / 烈士子女 / 困难残疾。
 * b 类（参考评定，等级由班级评议）：低收入家庭 / 非贫困低收入户 / 非持续稳定脱贫户 /
 *      重大自然灾害 / 家庭成员突发重大疾病或意外。
 *
 * @param {string} desc 学生家庭情况描述（档案"家庭情况"备注等）
 * @returns {{ directA: boolean, reference: boolean, matched: string[] }}
 */
export function judgePoverty(desc) {
  const s = String(desc || '')
  const directA = ['建档立卡', '最低生活保障', '低保', '特困供养', '孤残', '孤儿', '烈士子女', '残疾学生', '残疾人子女', '残疾']
  const reference = ['低收入', '非贫困低收入户', '非持续稳定脱贫户', '重大自然灾害', '重大疾病', '突发意外', '突发变故']
  const matchedA = directA.filter(w => s.includes(w))
  const matchedR = reference.filter(w => s.includes(w))
  return { directA: matchedA.length > 0, reference: matchedR.length > 0, matched: [...matchedA, ...matchedR] }
}

/* ────────────────────────── 问句路由与答案 ────────────────────────── */

/**
 * 查询类问句守卫：问"有几个黄色预警"是统计，不是要制度条文。
 * 导出是给 7D 的政策库检索用的 —— 「这句话是在问制度还是在查数据」只能有一份判据，
 * 否则会出现"同一句话在制度条目那儿算查数据、在政策库那儿算问制度"这种两头不着调。
 */
/** @param {any} q */
export function isQueryLike(q) {
  return /哪些|谁|多少|几个|名单|人数|统计|次数/.test(q)
}

/** 明确在问"制度本身"的说法 —— 有这些词就不许被统计意图抢走（同上，7D 也读它） */
export const ASK_THE_RULE_RE = /预警制度|制度|规定|怎么|如何|是什么|标准|流程|条件|要求|材料|资格|什么时候/

/**
 * 问句点了**具体范围**（某个班）时，问的是"我这批学生里谁符合"，不是"制度怎么规定"。
 *
 * 为什么必须单独判这一条：「计算机2班的困难生」里没有一个统计词（哪些/多少/几个…），
 * 所以旧逻辑直接判成制度问句，把「家庭经济困难学生认定」的条文照本宣科地念一遍 ——
 * 用户点了一个班，收到的却是一份全校通用的政策文件。数字栏位一个不少、语气也很笃定，
 * 屏幕上没有任何一处能让人看出它**答的是另一个问题**。
 *
 * 制度条文里不会出现「计算机2班」这种限定语，所以"点了班"本身就是数据查询的信号。
 * 但「计算机2班的贫困认定流程是什么」仍是制度问句 —— 由一个班名挡不住「流程」二字，
 * 所以 ASK_THE_RULE_RE 在这里仍然是否决票。
 */
/**
 * @param {any} q
 * @param {any} classTokens
 */
export function scopedToCohort(q, classTokens) {
  if (Array.isArray(classTokens) && classTokens.length) return true
  // 没传班级表或没抽到班名时的兜底：泛指"班里/我班"同样是范围
  return /班里|本班|我班|我们班/.test(q)
}

/**
 * 命中制度条目。
 * @param {string} q 问句
 * @param {{ classTokens?: any[] }} [ctx] 已抽好的班级词（answer.js 那边算过一次，别重算）
 * @returns {any} { topic, matched: string[] }
 */
export function detectPolicyQuestion(q, ctx = {}) {
  const s = String(q || '')
  for (const topic of POLICY_TOPICS) {
    const matched = topic.keywords.filter(k => s.includes(k))
    if (matched.length) {
      // 命中但带统计词 → 是查数据不是查制度，交给统计意图（如"几个黄色预警"）
      if (isQueryLike(s) && !ASK_THE_RULE_RE.test(s)) return null
      // 点了班名 → 同理交给统计意图，由它把班级筛选真正执行出来
      if (scopedToCohort(s, ctx.classTokens) && !ASK_THE_RULE_RE.test(s)) return null
      return { topic, matched }
    }
  }
  return null
}

/**
 * 制度答案装配（answerQuestion 分支）。
 * @returns {{ id: string, title: string, draft: Object }|null}
 */
/**
 * @param {any} question
 * @param {any} store
 */
export function buildPolicyAnswer(question, store, ctx = {}) {
  const hit = detectPolicyQuestion(question, ctx)
  if (!hit) return null
  const t = hit.topic
  const lines = [...t.answer]
  const suggest = [
    { label: '学业预警制度是什么', text: '学业预警制度是什么' },
    { label: '补考和重修的规定', text: '补考和重修的规定是什么' },
    { label: '贫困认定等级怎么分', text: '贫困认定等级怎么分' }
  ]
  // 附上可应用的数据判定：问"学业预警"时，把当前数据里已达预警的学生按等级列出来
  if (t.id === 'policy-study-warn' && store && store.students) {
    const rows = studyWarnRows(store)
    if (rows.length) {
      const red = rows.filter(r => r.level === 'red')
      const yellow = rows.filter(r => r.level === 'yellow')
      const parts = []
      if (red.length) parts.push(`红色预警 ${red.length} 人（${red.map(r => r.name).join('、')}）`)
      if (yellow.length) parts.push(`黄色预警 ${yellow.length} 人（${yellow.map(r => r.name).join('、')}）`)
      lines.push(`按当前成绩数据核算：${parts.join('；')}。`)
    } else {
      lines.push('按当前成绩数据核算：暂无学生达到学业预警标准。')
    }
  }
  return {
    id: t.id,
    title: t.title,
    draft: {
      lines,
      refs: t.refs || [],
      narratable: true,
      containsNames: false,
      suggest
    }
  }
}

/** 按学业预警制度核算当前数据（供答案与测试复用）
 * @param {any} store
 */
export function studyWarnRows(store) {
  const students = /** @type {any[]} */ ((store && store.students) || [])
  const scores = /** @type {any[]} */ ((store && store.scores) || [])
  const out = []
  for (const stu of students) {
    const own = scores.filter(s => s.studentId === stu.id || s.studentName === stu.name)
    const { level, failingCredits, note } = judgeStudyWarning(own)
    if (level) out.push({ id: stu.id, name: stu.name, level, failingCredits, note })
  }
  return out
}
