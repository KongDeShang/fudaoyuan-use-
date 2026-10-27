/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 画像页的**确定性计算层**：五维风险雷达 + 六宫格指标。
 *
 * 纯函数，不碰 DOM、不碰 Vue、不碰 AI —— 所以能在 vitest 的
 * `environment: 'node'` 下逐条断言（见 tests/riskRadar.test.js）。
 * 这一点对这个功能尤其重要：**雷达上的分数是给人做判断用的**，
 * 算错一位不会报错，只会让某个学生被多看或者被漏看。
 *
 * ── 三条不可退让的规矩 ──────────────────────────────
 *
 * 1. **口径与 P2 预警规则同源。** 学业、出勤、心理关键词、在处处分这四项，
 *    一律走 `alertRules.buildContext` 已经算好的 ctx，不再自己数一遍。
 *    否则会出现"预警面板说他连续缺勤 3 次、画像页说他 1 次"这种自相矛盾，
 *    而看的人只会觉得整页都不可信。
 *
 * 2. **算不出就说算不出。** 五个维度各自带 `known`：
 *    库里一条相关记录都没有时，这一维不是"1 分（没事）"而是"没有依据"。
 *    把"没数据"画成"平稳"是本项目最忌讳的那类谎 ——
 *    一个从没被摸排过的学生和一个状态良好的学生，在雷达上不能长成一样。
 *    五维全无依据时综合等级就是 `score: null`，界面显示「暂无数据」。
 *
 * 3. **档位表是数据，不是 if。** 三张分档表以常量导出，测试遍历它们钉住
 *    "单调不减"（原始值越大，风险分不低于）。这类表最容易被后续微调改出交叉，
 *    而交叉的后果是"挂 3 科比挂 2 科分数还低"，界面上没人看得出来。
 */

import { toDateStr } from './dates'
import { absentDaysInMonth } from './attendanceFields'
import { computeScoreStats } from './scoreStats'
import { buildCreditResolvers } from './creditResolver'
import { collectByStudent } from './studentProfile'
import { psychLevelLabel } from './psych'
import { getAlertContextIndex } from './alertContext'

// ===== 维度表 =====
//
// 顺序就是雷达五个轴从正上方开始顺时针的排布顺序。改顺序会改图的形状，
// 所以这张表同时是"渲染顺序"和"数据顺序"，只此一处。

export const RISK_DIMENSIONS = [
  { key: 'academic', label: '学业风险', hint: '不及格门数为主，绩点过低加权' },
  { key: 'attendance', label: '出勤风险', hint: '本月缺勤天数，连续缺勤加权' },
  { key: 'psych', label: '心理风险', hint: '心理摸排等级与心理关注记录' },
  { key: 'discipline', label: '纪律风险', hint: '生效中的处分级别' },
  { key: 'finance', label: '经济风险', hint: '困难认定等级（A等=特别困难）' }
]

/** @type {Record<string, any>} */
const DIM_BY_KEY = {}
for (const d of RISK_DIMENSIONS) DIM_BY_KEY[d.key] = d

// ===== 分档表 =====

/**
 * 学业：不及格门数 → 分。
 * 与 `computeScoreStats` 的 failingCount 同源（每科取最新一次、补考及格即算过），
 * 所以这一维和成绩页、预警面板数出来的是同一批科目。
 */
export const FAIL_BANDS = [
  { min: 5, score: 5 },
  { min: 3, score: 4 },
  { min: 2, score: 3 },
  { min: 1, score: 2 },
  { min: 0, score: 1 }
]

/**
 * 出勤：**本月**缺勤天数 → 分。
 *
 * 数的是"天数"，不是"记录条数" —— 跨天的请假/缺勤是一条记录带
 * startDate~endDate 区间。与 `buildContext` 的 monthAbsentDays 口径一致，
 * 不另立一套，免得同一个学生在本页和预警面板里数出两个数。
 */
export const ABSENT_BANDS = [
  { min: 8, score: 5 },
  { min: 5, score: 4 },
  { min: 3, score: 3 },
  { min: 1, score: 2 },
  { min: 0, score: 1 }
]

/**
 * 纪律：处分类型 → 分。
 *
 * 取值来自 `constants/status.js` 的 `DISCIPLINE_TYPES`，另外认下
 * `通报批评` —— 它不在页面的下拉里，但 `ai/writeTools.js` 的词表会写出这个值
 * （`DISCIPLINE_WORDS`），也就是用户通过 AI 记的那条处分真的可能长这样。
 */
/** @type {Record<string, number>} */
export const DISCIPLINE_SCORES = {
  通报批评: 2,
  警告: 3,
  严重警告: 4,
  记过: 5,
  记大过: 5,
  留校察看: 5,
  开除学籍: 5
}

/**
 * 有处分记录但类型读不出来时的分数。
 *
 * 不落到 1：库里确实挂着一条处分，说"他没有处分"是编的。
 * 也不落到 5：类型没登记，说"他记过了"同样是编的。
 * 取最轻的**真实**处分档（警告 = 3），并在 reason 里写明"级别未登记"，
 * 把不确定的那部分露出来而不是藏起来。
 */
export const DISCIPLINE_UNKNOWN_TYPE = 3

/**
 * 心理：摸排等级 → 分。
 *
 * 键取自两套 schema（`utils/psych.js` 顶部那份说明）：现行写入方写
 * `riskLevel`（高危/中危/低危/正常），导入的旧备份写 `level`（危机/关注）。
 * 两套都在这张表里，旧备份进来不会因为"认不出来"被算成 1 分。
 */
/** @type {Record<string, number>} */
export const PSYCH_LEVEL_SCORES = {
  高危: 5,
  危机: 5,
  中危: 3,
  关注: 3,
  低危: 2,
  正常: 1
}

/** 已缓解的摸排记录封顶分：这件事发生过，但不再是当下的危机。 */
export const PSYCH_RELIEVED_CAP = 2

/** 重点学生名单里的心理关注（L1/L2/L3）→ 分。 */
/** @type {Record<string, number>} */
export const FOCUS_PSYCH_SCORES = { L1: 5, L2: 3, L3: 2 }

/**
 * 近期谈话出现心理关键词时的**下限**分（P2 的 `psych-keyword` 是 critical）。
 *
 * 定 4 而不是 5：关键词命中的是文字，不是评估结论 —— 5 分留给有摸排等级
 * 或一级关注记录的学生，那才是"有人做过评估并且评到了最高档"。
 */
export const PSYCH_KEYWORD_FLOOR = 4

/**
 * 经济：困难认定等级 → 分。
 *
 * **A等 = 家庭经济特别困难**（`constants/school.js` 的 POVERTY_LEVELS 注释，
 * 依据学校 2026 年认定通知），所以 A等 的风险分最高。
 * 这一条与初版方案里写的 "A→3、B→4、C→5" 相反 —— 按原样实现，雷达上会出现
 * "一般困难（C等）比特别困难（A等）更危险"，一眼就是错的。
 * 方向以 `constants/school.js` 的注释为准，那张表是数据来源。
 *
 * 只认**能读出困难程度**的取值：助学金档位（国家励志 / A类助学金…）是"给了什么"，
 * 不是"有多困难"，不进这张表。
 */
/** @type {Record<string, number>} */
export const FINANCE_LEVEL_SCORES = {
  特别困难: 5,
  A等: 5,
  困难: 4,
  B等: 4,
  一般困难: 3,
  C等: 3
}

/** 有资助记录但读不出困难档位时的分数，理由同 DISCIPLINE_UNKNOWN_TYPE。 */
export const FINANCE_UNKNOWN_LEVEL = 3

/** 综合等级：多个维度同时居高时的上调门槛 */
export const HIGH_DIM_SCORE = 4
export const HIGH_DIM_COUNT = 2

/** 综合等级的文字档位（分数 → 说法）。 */
export const OVERALL_LEVELS = [
  { score: 1, label: '平稳' },
  { score: 2, label: '留意' },
  { score: 3, label: '关注' },
  { score: 4, label: '重点' },
  { score: 5, label: '高危' }
]

/**
 * 关注记录里算「心理」的类别。
 *
 * 取的是三处的并集，而不是从某一处 import：`alertRules` 的 PSYCH_CATEGORIES
 * 是 ['psych','心理']（那边没导出，且要兼容英文旧值），`studentTags` 的心理判断
 * 多认一个 '心理危机'。三个值都真实存在于数据里，认下比漏下安全 ——
 * 漏掉一个的后果是"这个学生心理一栏显示正常"。
 *
 * **导出**是给 `Psych.vue` 的「L1 心理关注」KPI 用的（审计 M19）：那个 KPI 原先
 * 自己判定"类别是不是心理"，而且读的是学生档案上并不存在的字段。这类"哪些写法
 * 算心理"的名单一旦有两份，就会出现"雷达说算、KPI 说不算"。
 */
export const PSYCH_FOCUS_CATEGORIES = ['心理', '心理危机', 'psych']

// ===== 小工具 =====

/**
 * 从高到低扫档位表，取第一个命中的。表本身必须降序（测试会钉）。
 * @param {any[]} bands
 * @param {any} value
 */
function bandScore (bands, value) {
  const v = Number(value)
  if (!Number.isFinite(v)) return 1
  for (const b of bands) {
    if (v >= b.min) return b.score
  }
  return 1
}

/**
 * 组装一维的结果。label 从维度表取，保证与雷达轴上的字一致。
 * @param {any} key
 * @param {any} score
 * @param {any} known
 * @param {any} reason
 */
function dim (key, score, known, reason) {
  const meta = DIM_BY_KEY[key] || { key, label: key, hint: '' }
  const s = Math.max(1, Math.min(5, Math.round(score)))
  return { key, label: meta.label, hint: meta.hint, score: s, known: !!known, reason }
}

/**
 * 这名学生的 P2 上下文（`alertRules.buildContext` 的产出）。
 *
 * 建一次全体再 find，而不是 buildContext 里再开一个"只算一个人"的入口：
 * 那个入口必须把学业/出勤/纪律几段逻辑抄第二遍，而**抄第二遍的后果就是漂**。
 * 代价是这一下是 O(学生数 × 记录数) —— 调用方（档案抽屉）把结果按 id 缓存成
 * Map 传进来，别每个维度现算一次。
 * @param {any} store
 */
export function buildRiskContextIndex (store) {
  try {
    return getAlertContextIndex(store)
  } catch (_) {
    // 集合缺失（例如只看校友、或数据还没装载完）不该让整页崩掉：
    // 退成空索引，各维度按"没有上下文"算，界面照常出。
    return new Map()
  }
}

// ===== 五个维度 =====

/**
 * @param {any} store
 * @param {any} student
 * @param {any} ctx
 * @param {any} creditOptions
 */
function academicDim (store, student, ctx, creditOptions) {
  const scores = collectByStudent(store.scores, student)
  if (!scores.length) return dim('academic', 1, false, '没有成绩记录')

  const stats = computeScoreStats(scores, creditOptions)
  let score = bandScore(FAIL_BANDS, stats.failingCount)
  const parts = [stats.failingCount ? `${stats.failingCount} 科不及格` : '没有不及格科目']

  // 绩点加权：全校 11 档绩点表里 60~63 分那一档的绩点**就是 0**，
  // 所以"一科不挂、绩点却贴着底线"的学生真实存在，光看挂科门数会把他放过去。
  // 阈值与 P2 的 gpa-low 规则读同一个设置项。
  //
  // **只在没挂科时加权**：挂了科的话绩点必然被那一科压下来，再按绩点加一级
  // 就是拿同一个事实算两遍 —— 挂 1 科会变成 3 分，整个分档表也跟着失效
  // （挂 3 科和挂 1 科挤在同一个档里）。挂科这条线由 FAIL_BANDS 负责就够了。
  const threshold = store?.settings?.alertRules?.gpaThreshold ?? 2.0
  if (stats.failingCount === 0 && stats.gpa != null && stats.gpa < threshold) {
    score = Math.min(5, score + 1)
    parts.push(`绩点 ${stats.gpa} 低于 ${threshold}`)
  }
  return dim('academic', score, true, parts.join(' · '))
}

/**
 * @param {any} store
 * @param {any} student
 * @param {any} ctx
 */
function attendanceDim (store, student, ctx) {
  const records = collectByStudent(store.attendance, student)
  if (!records.length) return dim('attendance', 1, false, '没有考勤记录')

  // 本月缺勤天数**优先取 ctx**（buildContext 已展开区间），拿不到才在本地
  // 用同一份 absentDaysInMonth 展开，口径不变。
  const monthAbsent = Number.isFinite(ctx?.monthAbsentDays)
    ? ctx.monthAbsentDays
    : absentDaysInMonth(records, toDateStr().slice(0, 7))

  let score = bandScore(ABSENT_BANDS, monthAbsent)
  const parts = [`本月缺勤 ${monthAbsent} 天`]

  // 连续缺勤升级：阈值与 P2 的 attendance-absent 规则读同一个设置项。
  // 用 ctx 的值而不是自己重数 —— 那条规则的口径（按日期倒序数到第一条非缺勤）
  // 只有一处实现，重数一遍就是第二份会漂的拷贝。
  const threshold = store?.settings?.alertRules?.absentThreshold ?? 3
  const consecutive = Number(ctx?.consecutiveAbsent) || 0
  if (consecutive >= threshold) {
    score = Math.min(5, score + 1)
    parts.push(`连续缺勤 ${consecutive} 次`)
  }
  return dim('attendance', score, true, parts.join(' · '))
}

/**
 * @param {any} store
 * @param {any} student
 * @param {any} ctx
 */
function psychDim (store, student, ctx) {
  const records = collectByStudent(store.psych, student)
  const focusPsych = collectByStudent(store.focus, student)
    .filter(f => PSYCH_FOCUS_CATEGORIES.includes(f.category))
  const hasKeywords = ctx?.hasPsychKeywords === true

  // 「有没有依据」看记录存不存在，而不是看分数高低：
  // 一条「正常」的摸排是**有依据的 1 分**，一条都没有是**没有依据**。
  // 这两种在界面上必须长得不一样，所以分开存。
  const hasRecord = records.length > 0 || focusPsych.length > 0 || hasKeywords
  if (!hasRecord) {
    return dim('psych', 1, false, '没有心理摸排记录')
  }

  // 取最高的一档。用 ">" + "还没写说明" 两个条件而不是光用 ">"：
  // 一条「正常」的摸排分数就是 1（基准分），只写 ">" 的话它永远进不来，
  // reason 会变成空串 —— 明明是"摸过、正常"，界面上却一个字都没有。
  let best = { score: 1, text: '' }
  const consider = (/** @type {any} */ s, /** @type {any} */ text) => {
    if (s > best.score || (s === best.score && !best.text)) best = { score: s, text }
  }

  for (const r of records) {
    /** @type {string} */
    const label = psychLevelLabel(r)
    let s = PSYCH_LEVEL_SCORES[label] ?? 1
    if (r.relieved === true) s = Math.min(s, PSYCH_RELIEVED_CAP)
    consider(s, `摸排等级 ${label}${r.relieved === true ? '（已缓解）' : ''}`)
  }

  for (const f of focusPsych) {
    consider(FOCUS_PSYCH_SCORES[/** @type {string} */ (f.level)] ?? 0, `重点学生名单中的心理关注（${f.level}）`)
  }

  const keywordText = `近期谈话出现心理关键词：${ctx.matchedKeywords || '已命中'}`
  if (hasKeywords) consider(PSYCH_KEYWORD_FLOOR, keywordText)

  const parts = [best.text]
  // 关键词命中但没把分数顶上去时，单独补一句 —— 它是"要留意"的信号，
  // 不是"这次算分的那个最高项"，不提就等于把它吞了。
  if (hasKeywords && PSYCH_KEYWORD_FLOOR < best.score) parts.push(keywordText)

  return dim('psych', best.score, true, parts.filter(Boolean).join(' · '))
}

/**
 * 生效中的处分里最重的一条。
 *
 * 抽出来是因为它有两个调用方（风险维度和纪律指标卡），而两边**必须得出
 * 同一个级别** —— 卡片上写着「记过」、雷达那一轴却是按「警告」算的，
 * 是这一版最容易犯又最难发现的那类错。
 *
 * @param {any[]} records
 * @returns {{ score:number, type:string, known:boolean }}
 */
function worstActiveDiscipline (records) {
  let best = { score: 0, type: '', known: false }
  for (const d of records) {
    const type = String(d.type || '').trim()
    const known = !!DISCIPLINE_SCORES[type]
    const s = known ? DISCIPLINE_SCORES[type] : DISCIPLINE_UNKNOWN_TYPE
    if (s > best.score) best = { score: s, type, known }
  }
  return best
}

/**
 * @param {any} store
 * @param {any} student
 */
function disciplineDim (store, student) {
  const records = collectByStudent(store.discipline, student)
  // 只算「生效中」：已撤销 / 已到期的处分不构成**当下**的风险。
  // 判定与 alertRules.buildContext 的 hasActiveDiscipline 逐字一致，
  // 没写 status 的旧数据按"生效中"算。
  const active = records.filter(d => d.status !== '已撤销' && d.status !== '已到期')
  const revoked = records.length - active.length

  if (!active.length) {
    return dim('discipline', 1, records.length > 0, records.length > 0
      ? `${records.length} 条处分记录均已撤销或到期`
      : '没有处分记录')
  }

  const worst = worstActiveDiscipline(active)
  const parts = [worst.known
    ? `在处处分：${worst.type}`
    : `${active.length} 条在处处分，级别未登记`]
  if (revoked) parts.push(`另有 ${revoked} 条已撤销或到期`)
  return dim('discipline', worst.score, true, parts.join(' · '))
}

/**
 * @param {any} store
 * @param {any} student
 */
function financeDim (store, student) {
  const records = collectByStudent(store.finance, student)
  if (!records.length) return dim('finance', 1, false, '没有资助记录（未认定困难）')

  let best = 0
  let bestLabel = ''
  for (const r of records) {
    const label = String(r.level || '').trim()
    const s = FINANCE_LEVEL_SCORES[label] || 0
    if (s > best) {
      best = s
      bestLabel = label
    }
  }

  if (best) return dim('finance', best, true, `困难认定 ${bestLabel}`)
  return dim('finance', FINANCE_UNKNOWN_LEVEL, true,
    `${records.length} 条资助记录，困难等级未登记`)
}

// ===== 主入口 =====

/**
 * 算一名学生的五维风险 + 综合等级。
 *
 * @param {any} student 学生记录
 * @param {any} store   Pinia store（或任何带这些集合的对象）
 * @param {any} [ctx]   可选的 P2 上下文（见 `buildRiskContextIndex`）
 * @returns {{ dimensions: Object[], overall: Object, coverage: Object }}
 */
export function buildRiskRadar (student, store, ctx = null) {
  const src = store || {}
  if (!student) {
    return { dimensions: [], overall: { score: null, label: '暂无数据', reason: '没有指定学生' }, coverage: { known: 0, total: RISK_DIMENSIONS.length } }
  }

  const c = ctx || buildRiskContextIndex(src).get(student.id) || {}
  const creditOptions = buildCreditResolvers({
    courses: src.courses || [],
    timetable: src.timetable || [],
    classOf: (name) => src.classOf?.(name) || '',
    fallbackTerm: src.settings?.semesterLabel || ''
  })

  const dimensions = [
    academicDim(src, student, c, creditOptions),
    attendanceDim(src, student, c),
    psychDim(src, student, c),
    disciplineDim(src, student),
    financeDim(src, student)
  ]

  const known = dimensions.filter(d => d.known)
  const coverage = { known: known.length, total: dimensions.length }

  if (!known.length) {
    return {
      dimensions,
      overall: {
        score: null,
        label: '暂无数据',
        reason: '五个维度都没有可用的记录，不下结论',
        boosted: false
      },
      coverage
    }
  }

  const max = Math.max(...known.map(d => d.score))
  const tops = known.filter(d => d.score === max)
  const high = known.filter(d => d.score >= HIGH_DIM_SCORE)
  const boosted = high.length >= HIGH_DIM_COUNT
  const score = boosted ? Math.min(5, max + 1) : max

  const parts = [`最高维度：${tops.map(d => `${d.label} ${d.score} 分`).join('、')}`]
  if (boosted) parts.push(`${high.length} 个维度达到 ${HIGH_DIM_SCORE} 分及以上，综合上调一级`)

  return {
    dimensions,
    overall: {
      score,
      label: (OVERALL_LEVELS.find(l => l.score === score) || {}).label || '',
      reason: parts.join('；'),
      boosted
    },
    coverage
  }
}

/**
 * 分数 → 色档（界面用）。1 平稳 / 2-3 留意 / 4-5 风险 / 无依据 另算。
 * @param {any} score
 * @param {any} known
 */
export function riskTone (score, known = true) {
  if (!known || score == null) return 'none'
  if (score >= 4) return 'risk'
  if (score >= 2) return 'watch'
  return 'ok'
}

// ===== 雷达几何 =====

/**
 * 五维雷达的顶点坐标。
 *
 * 放在这个文件而不是组件里，是因为它是整个画像页唯一**算得出对错**的视觉部分：
 * 轴的角度、顶点的半径、标签该左对齐还是右对齐，都能在 node 环境下断言。
 * 组件端只负责把 points 字符串填进 `<polygon>`，一行判断都不写。
 *
 * 不引 ECharts：一个正五边形加一条折线，为它走一遍异步 import + 实例生命周期，
 * 换来的是"抽屉打开时容器宽度还没定下来"这类只在真机上出现的空图。
 * 报告页的趋势线当初也是这么决定的（见 utils/ai/htmlReport.js）。
 *
 * @param {any[]} dimensions 五维（score 1~5）
 * @param {{size?:number, radius?:number, labelPad?:number, fontSize?:number,
 *   padX?:number, padY?:number}} [opts] 尺寸与排版参数，都可缺省
 */
export function buildRadarShape (dimensions, opts = {}) {
  const size = opts.size || 220
  const labelPad = opts.labelPad || 30
  const fontSize = opts.fontSize || 11
  const radius = opts.radius || Math.min(size / 2 - labelPad, size * 0.32)
  const cx = size / 2
  const cy = size / 2

  const list = Array.isArray(dimensions) && dimensions.length ? dimensions : []
  const n = list.length || 1

  /** 第 i 个轴上、离圆心 radius×fraction 处的点。第一个轴朝正上方。 */
  const at = (/** @type {any} */ i, /** @type {any} */ fraction, /** @type {any} */ r) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n
    return {
      angle,
      x: round1(cx + Math.cos(angle) * r * fraction),
      y: round1(cy + Math.sin(angle) * r * fraction)
    }
  }
  const pointsOf = (/** @type {any[]} */ pts) => pts.map((/** @type {any} */ p) => `${p.x},${p.y}`).join(' ')

  const axes = list.map((d, i) => {
    const outer = at(i, 1, radius)
    const label = at(i, 1, radius + labelPad * 0.72)
    const cos = Math.cos(outer.angle)
    const sin = Math.sin(outer.angle)
    let anchor = 'middle'
    if (cos > 0.15) anchor = 'start'
    else if (cos < -0.15) anchor = 'end'
    let baseline = 'middle'
    if (sin > 0.15) baseline = 'hanging'
    else if (sin < -0.15) baseline = 'auto'
    const known = d.known !== false
    return {
      key: d.key,
      label: d.label,
      score: d.score,
      known,
      // 要显示的那行字。放在这里生成，组件直接 {{ axis.text }} —— 因为下面的
      // viewBox 得按"这几个字有多宽"来留边，两边各写一遍必然对不上。
      text: `${d.label} ${known ? d.score : '—'}`,
      // 数据顶点：认不出的维度按 1 分画（贴着圆心），但界面上会同时显示出
      // "无依据"，不会让人误以为"这一维低 = 没事"
      x: round1(cx + cos * radius * fractionOf(d.score)),
      y: round1(cy + sin * radius * fractionOf(d.score)),
      ax: outer.x,
      ay: outer.y,
      lx: label.x,
      ly: label.y,
      anchor,
      baseline
    }
  })

  // 1~5 层网格 + 五根轴线，供组件直接遍历
  const rings = []
  for (let k = 1; k <= 5; k++) {
    rings.push({ level: k, points: pointsOf(list.map((_, i) => at(i, k / 5, radius))) })
  }

  // ── 画布要往外让出多少边 ──
  //
  // SVG 默认把超出 viewBox 的内容**裁掉**，而且是静默裁掉：`经济 4` 会被切
  // 成 `济 4`，不报错、控制台干净。锚点（lx）确实落在 0~size 之内，所以只检查
  // 锚点的断言是绿的 —— 被切掉的是从锚点往左伸出去的那截字。
  // 所以这里按**每行字的渲染盒**算：text-anchor=end 从 lx 往左铺、start 往右铺、
  // middle 两边各半；纵向 hanging 挂在基点下方、auto 坐在上方、middle 居中。
  let needLeft = 0; let needRight = 0; let needTop = 0; let needBottom = 0
  for (const a of axes) {
    const w = textWidth(a.text, fontSize)
    const left = a.anchor === 'end' ? a.lx - w : a.anchor === 'start' ? a.lx : a.lx - w / 2
    needLeft = Math.max(needLeft, -left)
    needRight = Math.max(needRight, left + w - size)

    const top = a.baseline === 'hanging' ? a.ly : a.baseline === 'auto' ? a.ly - fontSize : a.ly - fontSize / 2
    const bottom = a.baseline === 'hanging' ? a.ly + fontSize : a.baseline === 'auto' ? a.ly + fontSize * 0.25 : a.ly + fontSize / 2
    needTop = Math.max(needTop, -top)
    needBottom = Math.max(needBottom, bottom - size)
  }
  // +SLACK：估宽是估的，估准了也只差零点几像素。真渲染时字稍微宽一点就又切了，
  // 而且是静默地切 —— 留 2px 让"估偏一点"不至于变成"少半个数字"。
  const SLACK = 2
  const padX = Math.max(opts.padX || 0, Math.ceil(Math.max(needLeft, needRight) + SLACK), 0)
  const padY = Math.max(opts.padY || 0, Math.ceil(Math.max(needTop, needBottom) + SLACK), 0)

  return {
    size,
    cx,
    cy,
    radius,
    padX,
    padY,
    // 画布的**像素尺寸**。必须连同 viewBox 一起放大：只放大 viewBox 而让 svg
    // 保持 size×size，preserveAspectRatio 会把整张图等比缩小，连字号一起缩水。
    width: size + padX * 2,
    height: size + padY * 2,
    viewBox: `${-padX} ${-padY} ${size + padX * 2} ${size + padY * 2}`,
    axes,
    rings,
    spokes: axes.map(a => ({ x1: cx, y1: cy, x2: a.ax, y2: a.ay })),
    shape: pointsOf(axes.map(a => ({ x: a.x, y: a.y })))
  }
}

/**
 * 估一行字的渲染宽度。中日韩字符按一个字号宽，拉丁字母/数字/空格按 0.55。
 *
 * 只是个估算 —— 但"估算 vs 不估"的区别是"留够边 vs 切掉半个字"，
 * 差那几像素不影响结论。真正的字体度量要等排版引擎，纯函数里拿不到。
 * @param {any} text
 * @param {any} fontSize
 */
function textWidth (text, fontSize) {
  let w = 0
  for (const ch of String(text == null ? '' : text)) {
    // U+2E80–9FFF 中日韩、U+3000–303F 标点、U+FF00–FFEF 全角
    w += /[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? fontSize : fontSize * 0.55
  }
  return w
}

/**
 * 分数 → 半径比例，夹在 0.2~1 之间：0 分会缩成一个点在圆心，看不出是哪个轴。
 * @param {any} score
 */
function fractionOf (score) {
  const s = Number(score)
  if (!Number.isFinite(s)) return 0.2
  return Math.max(0.2, Math.min(1, s / 5))
}

/** @param {any} v */
function round1 (v) {
  return Math.round(v * 10) / 10
}

// ===== 六宫格指标 =====

/**
 * 画像页顶部那六张指标卡。
 *
 * @param {any} student
 * @param {any} store
 * @param {any} [opts] `{ profile, ctx }` —— 调用方已经算过就传进来，别重算
 * @returns {Object[]} `{ key, label, value, unit, note, tone }`
 */
export function buildProfileMetrics (student, store, opts = {}) {
  const src = store || {}
  const profile = opts.profile
  if (!student || !profile) return []

  const ctx = opts.ctx || buildRiskContextIndex(src).get(student.id) || {}
  const radar = opts.radar || buildRiskRadar(student, src, ctx)
  const toneOf = (/** @type {any} */ key) => {
    const d = radar.dimensions.find((/** @type {any} */ x) => x.key === key)
    return d ? riskTone(d.score, d.known) : 'none'
  }

  const summary = profile.academics?.summary || {}
  const talks = profile.records?.talks || []
  const honors = profile.records?.honor || []
  const psychs = profile.records?.psych || []
  const disciplines = (profile.records?.discipline || []).filter(
    (/** @type {any} */ d) => d.status !== '已撤销' && d.status !== '已到期'
  )

  const rate = Number(ctx.monthAbsenceRate)
  const monthAbsent = Number(ctx.monthAbsentDays) || 0

  // 单位只在真有数的时候才挂上去。没数的时候值是 '—'，再接一个单位就成了
  // 「—— 分」「—— %」，看着像渲染坏了而不是"没数据"。
  const unitIf = (/** @type {any} */ has, /** @type {any} */ unit) => (has ? unit : '')

  // 心理：取最近一条的记录等级（profile 已按日期倒序）。
  // 用 psychLevelLabel 而不是自己读 riskLevel/level —— 两套 schema 的判定只该有一处。
  const lastPsych = psychs[0] || null
  const psychText = lastPsych
    ? `${psychLevelLabel(lastPsych)}${lastPsych.relieved === true ? '（已缓解）' : ''}`
    : '未摸排'

  let worstDiscipline = ''
  if (disciplines.length) {
    const worst = worstActiveDiscipline(disciplines)
    worstDiscipline = worst.known ? worst.type : '级别未登记'
  }

  return [
    {
      key: 'academic',
      label: '学业',
      value: summary.avg == null ? '—' : summary.avg.toFixed(1),
      unit: unitIf(summary.avg != null, '分'),
      note: summary.gpa == null ? '尚无绩点' : `GPA ${summary.gpa}`,
      tone: toneOf('academic')
    },
    {
      key: 'attendance',
      label: '考勤',
      value: monthAbsent > 0 ? String(monthAbsent) : (rate >= 0 ? '0' : '—'),
      unit: unitIf(monthAbsent > 0, '天'),
      // 缺勤占比 = 本月异常记录里缺勤占多少（不是出勤率：写入方只登记异常，没有
      // "到校"记录，分母不是"应出勤"）。这里沿用 buildContext 的 monthAbsenceRate。
      note: rate >= 0 ? `缺勤占比 ${rate}%` : '尚无考勤记录',
      tone: toneOf('attendance')
    },
    {
      key: 'talk',
      label: '谈话',
      value: String(profile.counts?.talks || 0),
      unit: '次',
      note: talks.length ? `最近 ${String(talks[0].date || '').slice(0, 10) || '日期不详'}` : '尚无谈话记录',
      tone: 'plain'
    },
    {
      key: 'psych',
      label: '心理',
      value: psychText,
      unit: '',
      note: lastPsych ? `摸排 ${String(lastPsych.date || '').slice(0, 10) || '日期不详'}` : '建议安排一次心理摸排',
      tone: toneOf('psych')
    },
    {
      key: 'honor',
      label: '荣誉',
      value: String(profile.counts?.honor || 0),
      unit: '项',
      note: honors.length ? honors[0].title || '已记录' : '暂无获奖记录',
      tone: 'plain'
    },
    {
      key: 'discipline',
      label: '纪律',
      value: worstDiscipline || '无',
      unit: '',
      note: disciplines.length
        ? `生效中 ${disciplines.length} 条`
        : (profile.counts?.discipline ? `${profile.counts.discipline} 条已撤销或到期` : '没有处分记录'),
      tone: toneOf('discipline')
    }
  ]
}
