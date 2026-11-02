/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 工作总结生成（1.3）
 *
 * 数据聚合 + 模板填充，全部数字来自 store 现算：
 *   · collectWorkData(range) 聚 8 维（考勤/谈话/奖惩/班会/心理/资助/预警/宿舍）；
 *   · buildSummary(data, mode) 把聚合结果填进模板，输出分节正文；
 *   · 某维无数据 → 「暂无 X 类数据」占位，**不编造**；
 *   · 纯函数、不引 store 路由，node 可直接测；数字口径与各页面共用同一批工具
 *     （scoreStats / taskStats / alertPanel），不许出现第二套口径。
 *
 * 模型润色（aiPolish）不在**聚合与模板**这一层：collectWorkData / buildSummary
 * 只出**权威数字与结论句**（纯函数、node 可直接测）。批 4（2026-11-03）起，
 * 「模型撰写版」由本文件的 composeNarrativeVersion 提供——它是对叙述层
 * （narrate.js）的**薄封装**：把模板正文当事实文本交给 narrateConclusion，
 * 数字/姓名守卫、缓存、失败回退全部复用叙述层既有链路；成功得到的是
 * **并列展示的流畅版**，不替换、不进入导出与历史（导出/历史仍以可编辑的
 * 结构化 blocks 为唯一权威）。
 */

import { isPsychCrisis, isPsychWatch } from './psych.js'
import { warnLevelLabel } from './warnhelp.js'
import { WARN_RED, WARN_YELLOW } from './constants/status.js'
import { isRecordFailed, toNum, creditOf } from './scoreStats.js'
import { narrateConclusion, narrateFallbackLabel, isNarrationEnabled } from './ai/narrate'

// 口径一律引用各领域的唯一判定，不在这里另写一份：
//   · 心理危机/关注 → utils/psych.js（认 riskLevel/高危 与旧备份的 level）；
//   · 学业预警红黄 → utils/warnhelp.js（由 failCredits 推导）；
//   · 成绩是否及格 → utils/scoreStats.js（status 优先，否则得分率）。
// 以前这三处各写了一份条件，且都读错字段，导致「学业预警/心理危机/不及格」
// 三类内容在导出的 Word 里结构性恒空或被反转。

/** 记录日期：date 优先，考勤兼容 startDate，截前 10 位后按字符串比大小 */
/** @param {any} r */
function recordDateStr(r) {
  if (!r) return ''
  return String(r.date || r.startDate || '').slice(0, 10)
}

/** 是否落在 [start, end]（含端点，字符串比较；日期统一 YYYY-MM-DD）
 * @param {any} dateStr
 * @param {any} start
 * @param {any} end
 */
export function inRange(dateStr, start, end) {
  const d = String(dateStr || '').slice(0, 10)
  if (!d) return false
  return d >= start && d <= end
}

/** 本月的 [start, end] */
export function monthRange(now = new Date()) {
  const y = now.getFullYear()
  const m = now.getMonth()
  const start = `${y}-${String(m + 1).padStart(2, '0')}-01`
  const end = `${y}-${String(m + 1).padStart(2, '0')}-${String(new Date(y, m + 1, 0).getDate()).padStart(2, '0')}`
  return { start, end, label: `${y} 年 ${m + 1} 月` }
}

/** 学期的 [start, end]：优先设置里的 semesterStart，缺省按春秋学季推断
 * @param {any} settings
 */
export function semesterRange(settings = {}, now = new Date()) {
  const s = String(settings.semesterStart || '').slice(0, 10)
  const end = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return { start: s, end, label: settings.currentTerm || '本学期' }
  }
  // 无设置时按学季推断：2 月~7 月 = 春季学期，8 月~次年 1 月 = 秋季学期
  const y = now.getFullYear()
  const m = now.getMonth() + 1
  const start = (m >= 2 && m <= 7) ? `${y}-02-01` : `${y}-08-01`
  const label = (m >= 2 && m <= 7) ? `${y} 春季学期` : `${y} 秋季学期`
  return { start, end, label }
}

/**
 * 聚合 8 维数据。
 * @param {any} store appStore 实例（含各 ref 的 .value 集合）
 * @param {{start:string,end:string,label:string}} range
 * @returns {{range: any, dims: any}}
 */
export function collectWorkData(store, range) {
  const s = store || {}
  const inR = (/** @type {any} */ r) => inRange(recordDateStr(r), range.start, range.end)

  // ── 考勤：出勤率/请假/缺勤/迟到（口径与 Attendance.vue / buildWorkSummary 一致）
  const attendance = (s.attendance || []).filter(inR)
    .filter((/** @type {any} */ a) => ['请假', '缺勤', '迟到'].includes(a.type || a.status))
  const attTypeCount = (/** @type {any} */ k) => attendance.filter((/** @type {any} */ a) => (a.type || a.status) === k).length

  // ── 谈话：次数 / 覆盖学生 / 主题分布（按 reason 前 6 字聚合，避免把一段话当主题）
  const talks = (s.talks || []).filter(inR)
  const talkStudents = new Set(talks.map((/** @type {any} */ t) => t.studentName).filter(Boolean))
  const topicCount = new Map()
  for (const t of talks) {
    const topic = String(t.reason || t.content || '').trim().slice(0, 6)
    if (topic) topicCount.set(topic, (topicCount.get(topic) || 0) + 1)
  }
  const topics = [...topicCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)

  // ── 奖惩：荣誉人次 / 处分人次（记录日期在范围内的）
  const honorInR = (s.honor || []).filter((/** @type {any} */ r) => r && r.subjectType !== 'class').filter(inR)
  const disciplineInR = (s.discipline || []).filter(inR)

  // ── 班会 / 团日
  const meetings = (s.meeting || []).filter(inR)
  const meetingKind = (/** @type {any} */ k) => meetings.filter((/** @type {any} */ m) =>
    (m.kind || m.type || m.category) === k).length
  const classMeeting = meetingKind('辅导员主题班会') || meetingKind('主题班会') || meetingKind('班会')
  const leagueActivity = meetingKind('团日活动') || meetingKind('团日')

  // ── 心理：晴雨表记录 / 危机 / 关注
  const psych = (s.psych || []).filter(inR)
  const crisis = psych.filter(isPsychCrisis)
  const watch = psych.filter(isPsychWatch)

  // ── 资助：困难认定（认定状态）/ 助学金发放
  const finance = (s.finance || []).filter(inR)
  const certified = finance.filter((/** @type {any} */ f) =>
    ['已认定', '认定'].includes(String(f.status || '')))
  const aids = finance.filter((/** @type {any} */ f) =>
    String(f.type || f.category || f.name || '').includes('助学'))

  // ── 学业预警：黄 / 红（由 failCredits 推导，与 warnhelp 页一致）
  const warnhelp = (s.warnhelp || []).filter(inR)
  const yellow = warnhelp.filter((/** @type {any} */ w) => warnLevelLabel(w) === WARN_YELLOW)
  const red = warnhelp.filter((/** @type {any} */ w) => warnLevelLabel(w) === WARN_RED)

  // ── 宿舍：卫生检查次数 / 安全记录（含个人化备注的违禁/矛盾）
  const dorm = (s.dorm || []).filter(inR)
  const hygieneChecks = dorm.filter((/** @type {any} */ d) => String(d.hygieneLevel || d.hygiene || ''))
  const safetyRecords = (s.safety || []).filter(inR)
  const dormSafetyInDorm = dorm
    .flatMap((/** @type {any} */ d) => (d.safetyRecords || []).filter((/** @type {any} */ r) => inRange(recordDateStr(r), range.start, range.end)))
    .length

  // ── 学业成绩（仅作一句话概览：不及格门次 / 加权均分）—— 取本学期在库成绩
  const scoreRecs = (s.scores || []).filter(inR)
  /**
   * 不及格门次：只数**确定没通过**的。
   * 原先写的是 `!isPassedRecord(r)`，而 `isRecordPassed` 对"没有分数"的记录返回
   * `false` ⇒ 还没出分的课被算成挂科（与加权平均分那处的 0 分问题同源）。
   * 语义收在 scoreStats.isRecordFailed 里（"不知道"两边都不算）。
   */
  const failCount = scoreRecs.filter((/** @type {any} */ r) => isRecordFailed(r)).length
  const avg = weightedAvg(scoreRecs)

  return {
    range,
    dims: {
      attendance: { total: attendance.length, leave: attTypeCount('请假'), absence: attTypeCount('缺勤'), late: attTypeCount('迟到') },
      talks: { count: talks.length, students: talkStudents.size, topics },
      rewards: { honor: honorInR.length, discipline: disciplineInR.length },
      meetings: { count: meetings.length, classMeeting, leagueActivity },
      psych: { count: psych.length, crisis: crisis.length, watch: watch.length },
      finance: { certified: certified.length, aids: aids.length },
      warnhelp: { yellow: yellow.length, red: red.length },
      dorm: { hygieneChecks: hygieneChecks.length, safetyRecords: safetyRecords.length + dormSafetyInDorm },
      scores: { records: scoreRecs.length, failCount, avg }
    }
  }
}

/**
 * 加权平均分：Σ(分×学分)/Σ学分；无学分信息按 1 学分算（与 scoreStats.creditOf 同缺省）。
 *
 * ⚠️ **没有分数的记录不参与**，而且不能用 `Number(r.score)` 来判 ——
 * `Number('') === 0` 且 `Number.isFinite(0)` 为真，于是导入/手录留下的
 * `score: ''` 会以 **0 分**混进平均分（实测：`[{score:''},{score:80}]` 两条都进，
 * 平均分被系统性拉低），而 0 分在成绩里是一个**真实且很差**的分数 ——
 * 把"没有成绩"说成"考了 0 分"，是往相反方向错。
 * 判定统一走 `toNum`（空值 → NaN），与 scoreStats.aggregateRates 同一口径。
 */
/** @param {any} recs */
export function weightedAvg(recs) {
  const list = (Array.isArray(recs) ? recs : []).filter((/** @type {any} */ r) => Number.isFinite(toNum(r && r.score)))
  if (!list.length) return null
  let wsum = 0
  let csum = 0
  for (const r of list) {
    const c = creditOf(r)
    wsum += toNum(r.score) * c
    csum += c
  }
  return Math.round((wsum / csum) * 100) / 100
}

/**
 * 模板填充：聚合数据 → 分节正文。
 * @param {any} data collectWorkData 的返回值
 * @param {'month'|'semester'} mode 影响标题措辞
 * @returns {{ title: string, blocks: Array<{heading:string, items:string[]}> }}
 */
export function buildSummary(data, mode = 'month') {
  const d = (data && data.dims) || {}
  const rangeLabel = (data && data.range && data.range.label) || (mode === 'semester' ? '本学期' : '本月')
  const title = `${rangeLabel}辅导员工作总结`
  const blocks = []

  // 考勤
  const att = d.attendance || {}
  blocks.push({
    heading: '一、考勤情况',
    items: att.total
      ? [`考勤异常共 ${att.total} 人次，其中请假 ${att.leave}、缺勤 ${att.absence}、迟到 ${att.late}`]
      : [`${rangeLabel}暂无考勤异常记录`]
  })

  // 谈话
  const talk = d.talks || {}
  blocks.push({
    heading: '二、谈心谈话',
    items: talk.count
      ? [`开展谈心谈话 ${talk.count} 人次，覆盖 ${talk.students} 名学生`]
      : [`${rangeLabel}暂无谈心谈话记录`]
  })
  if (talk.count && talk.topics && talk.topics.length) {
    const t = talk.topics.map((/** @type {any[]} */ [k, n]) => `${k}（${n} 次）`).join('、')
    blocks[blocks.length - 1].items.push(`主要话题：${t}`)
  }

  // 奖惩
  const rw = d.rewards || {}
  const rwItems = []
  if (rw.honor) rwItems.push(`获得各类荣誉 ${rw.honor} 人次`)
  if (rw.discipline) rwItems.push(`记过处分 ${rw.discipline} 人次`)
  blocks.push({
    heading: '三、奖惩情况',
    items: rwItems.length
      ? rwItems
      : [`${rangeLabel}暂无荣誉与处分记录`]
  })

  // 班会
  const mt = d.meetings || {}
  const mtParts = []
  if (mt.classMeeting) mtParts.push(`主题班会 ${mt.classMeeting} 次`)
  if (mt.leagueActivity) mtParts.push(`团日活动 ${mt.leagueActivity} 次`)
  blocks.push({
    heading: '四、班级活动',
    items: mtParts.length
      ? [`共开展班级活动 ${mt.count} 次：${mtParts.join('、')}`]
      : [`${rangeLabel}暂无班会与团日活动记录`]
  })

  // 心理
  const ps = d.psych || {}
  const psItems = []
  if (ps.count) psItems.push(`心理摸排 ${ps.count} 人次`)
  if (ps.crisis) psItems.push(`存在危机信号 ${ps.crisis} 人次`)
  if (ps.watch) psItems.push(`重点关注 ${ps.watch} 人次`)
  blocks.push({
    heading: '五、心理健康',
    items: psItems.length
      ? psItems
      : [`${rangeLabel}暂无心理摸排记录`]
  })

  // 资助
  const fn = d.finance || {}
  const fnItems = []
  if (fn.certified) fnItems.push(`家庭经济困难认定 ${fn.certified} 人`)
  if (fn.aids) fnItems.push(`助学金发放 ${fn.aids} 人次`)
  blocks.push({
    heading: '六、资助帮扶',
    items: fnItems.length
      ? fnItems
      : [`${rangeLabel}暂无资助与困难认定记录`]
  })

  // 预警
  const wn = d.warnhelp || {}
  const wnItems = []
  if (wn.yellow) wnItems.push(`黄色预警 ${wn.yellow} 人次`)
  if (wn.red) wnItems.push(`红色预警 ${wn.red} 人次`)
  blocks.push({
    heading: '七、学业预警',
    items: wnItems.length
      ? wnItems
      : [`${rangeLabel}暂无学业预警记录`]
  })

  // 宿舍
  const dm = d.dorm || {}
  const dmItems = []
  if (dm.hygieneChecks) dmItems.push(`宿舍卫生检查 ${dm.hygieneChecks} 次`)
  if (dm.safetyRecords) dmItems.push(`安全记录 ${dm.safetyRecords} 条`)
  blocks.push({
    heading: '八、宿舍管理',
    items: dmItems.length
      ? dmItems
      : [`${rangeLabel}暂无宿舍检查记录`]
  })

  // 学业成绩一句话概览（有成绩才写，避免空泛）
  const sc = d.scores || {}
  if (sc.records) {
    const parts = [`期内 ${sc.records} 门次成绩`]
    if (sc.failCount) parts.push(`不及格 ${sc.failCount} 门次`)
    if (sc.avg !== null) parts.push(`加权平均分 ${sc.avg}`)
    blocks.push({ heading: '九、学业成绩', items: [parts.join('，')] })
  }

  return { title, blocks }
}

/** 组装成可编辑/导出的纯文本（分节，空行分隔） */
/** @param {any} summary */
export function summaryToText(summary) {
  const out = [summary.title, '']
  for (const b of summary.blocks) {
    out.push(b.heading)
    for (const item of b.items) out.push(`  ${item}`)
    out.push('')
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** 组装成 Markdown（导出 .md 用，也喂给 docx 生成器转块） */
/** @param {any} summary */
export function summaryToMarkdown(summary) {
  const out = [`# ${summary.title}`, '']
  for (const b of summary.blocks) {
    out.push(`## ${b.heading}`)
    for (const item of b.items) out.push(`- ${item}`)
    out.push('')
  }
  return out.join('\n').trim()
}

/**
 * 「本地模型撰写版」（批 4 · 2026-11-03）：把模板正文交给叙述层撰写一段流畅版本。
 *
 * 定位与消息气泡的「权威结论在上、润色在下」同构：
 *   · 模板 blocks（可编辑、可导出、可存历史）是**唯一权威**；
 *   · 撰写版只是并列展示的流畅文本，**不进导出、不进历史**——复制按钮单独给。
 * 守卫全部复用叙述层既有链路（数字/单位/方向/实体核对、截断检测、姓名占位符），
 * 任一不过 → fallback，界面如实给出 narrateFallbackLabel 的原因。
 *
 * names 传名册：模板正文通常不含姓名（聚合统计），传它是为了启用实体核对——
 * 模型若幻觉出名单里的学生会在这里被拦下。
 *
 * @param {string} summaryText summaryToText() 的模板正文
 * @param {string[]} [names] 学生名册（实体核对用）
 * @returns {Promise<{state:'off'|'done'|'fallback', text:string, label:string}>}
 */
export async function composeNarrativeVersion(summaryText, names = []) {
  if (!isNarrationEnabled()) return { state: 'off', text: '', label: '' }
  try {
    // maxChars 放到 2600：九节模板正文约 600–1200 字，默认 1200 会把后半截
    // 静默截掉（截断守卫管的是**输出**被掐断，输入侧得由调用方给足额度）。
    const r = await narrateConclusion(String(summaryText || '').trim(), { names, maxChars: 2600 })
    if (r && r.mode === 'local' && r.text) return { state: 'done', text: r.text, label: '' }
    return { state: 'fallback', text: '', label: narrateFallbackLabel(r && r.reason) }
  } catch (_) {
    // 叙述层已把所有失败收成 fallback；能抛到这里的只有意外的错（IPC 形状变化等）。
    // 照样按"没有撰写版"处理，模板正文不受任何影响。
    return { state: 'fallback', text: '', label: narrateFallbackLabel('failed') }
  }
}
