/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 从问句里抽取**输出形态**：排名 / 分组 / 趋势 / 对比。
 *
 * ── 为什么要有这一层 ──────────────────────────────────────────────
 * 上一批（3a）解决的是"条件没进数字"：问「24安全1班的成绩」不再答全年级。
 * 这一批解决的是另一半：**同一批数字，用户要的视角不一样**。
 *   「成绩怎么样」        → 概览（平均得分率、及格率、优秀率）
 *   「成绩最好的前 5 名」  → 排名
 *   「各科成绩怎么样」    → 按科目分组
 *   「近半年的谈话趋势」  → 按月分桶
 *   「一班和二班哪个好」  → 对比
 * 改之前这五种问法得到的是**同一段概览**：用户问"谁挂科最多"，
 * 收到"及格率 93%，不及格 388 条"——数字全对，但一个名字都没有。
 *
 * ── 三条约定（与 queryFilters.js 同源）────────────────────────────
 * 1. **只在明确说了的时候才认**。没有排名/分组/趋势/对比的触发词就返回 null，
 *    由调用方照旧答概览。"可能想要排名吧"这种事不能替用户猜。
 * 2. **宁可窄，不可宽**。触发词一律要求**实词**，尤其是排名：必须带比较级或
 *    「前 N」（最多/最少/最高/最低/最好的/倒数/前5名/排名），**不收光秃秃的「谁」**。
 *    因为「哪些学生需要重点关注」也带着"学生"二字，宽一点就会把它答成排行榜。
 * 3. **抽出来的要能回显**。答句里要看得见"按班级分组""前 5 名（降序）"，
 *    否则用户没法判断 AI 理解的视角是不是他要的。这条与筛条件的回显是同一条理由。
 *
 * ── 与本模块的分工 ──────────────────────────────────────────────
 * 这里只做**解析**（问句 → 结构），不认识 store，也不产生任何业务数字。
 * "这个域支不支持这个形态、算出来是什么样"在 answerShape.js 里。
 */

import { parseTimeRange } from './queryFilters'

/** 形态的中文名（回显与警告共用一处，免得两处各写一份说法） */
export const SHAPE_LABELS = { rank: '排名', group: '分组', trend: '趋势', compare: '对比', percapita: '人均' }

const CN_DIGITS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

/** 中文数字 → 数字，只覆盖 1–20（排名取前 N 够用）
 * @param {any} s
 */
function cnNum(s) {
  if (!s) return null
  if (/^\d+$/.test(s)) return Number(s)
  if (s === '十') return 10
  if (s.startsWith('十')) return 10 + ((/** @type {Record<string, number>} */ (CN_DIGITS))[s[1]] || 0)
  if (s.endsWith('十')) return ((/** @type {Record<string, number>} */ (CN_DIGITS))[s[0]] || 0) * 10
  if (s.includes('十')) {
    const [a, b] = s.split('十')
    return ((/** @type {Record<string, number>} */ (CN_DIGITS))[a] || 0) * 10 + ((/** @type {Record<string, number>} */ (CN_DIGITS))[b] || 0)
  }
  return (/** @type {Record<string, number>} */ (CN_DIGITS))[s] || null
}

/* ─────────────────────────── 各形态的触发词 ─────────────────────────── */

// 排名：必须带比较级或「前/后 N」。「最好/最差」这类词在日常话里几乎只当排名用，
// 但「最」单独一个不算（"最近"里也有它）。
// 数字位数一律不限（见下面 rank 分支的说明）：{1,3} 那几处会让「第1000名」这种说法
// **整个认不出来**（第 1–3 位之后要求紧跟"名"，"1000" 的第四位挡住了），
// 于是它连排名形态都不进，退化成一段概览。
const RANK_RE = /(排名|排行|榜单|排行榜|倒数|(前|后)\s*(\d+|[一二三四五六七八九十]{1,3})\s*(名|个|位|人|条|项)?|最高|最低|最好|最差|最多|最少|最大|最小|最强|最弱|最优|最热|垫底|(?:排|拿|位居)\s*第\s*[一二三四五六七八九十\d]+|第\s*[一二三四五六七八九十\d]+\s*(?:名|位)|冠军|榜首|TOP\d*|top\d*)/
// 升序（"最糟糕"那一端）。「后 N 名」「垫底」「倒数第 N」也是升序那一端。
const ASC_RE = /(最低|最差|最少|最小|最弱|垫底|倒数(?:第\s*[一二三四五六七八九十\d]+\s*名?)?|后\s*(\d+|[一二三四五六七八九十]{1,3})\s*(名|个|位|人|条|项)?)/

// 分组键：问句里出现的是"按什么分"，不是"分成什么" —— 键名由调用方按域裁剪
//
// ⚠️ 「哪个班」也算：问句是「哪个班的成绩最好」时，正确答案是**按班级排名**，
// 不是"按学生排名"（不收这个说法的话，它会掉进"按学生的加权平均分排名"，
// 给出一串人名 —— 用户问的是班，收到的却是学生，且看起来完全正常）。
// 这一类"哪个X"的问法在排名里几乎只指组，所以在排名形态下当分组键用。
// ⚠️ **复数也要收**：「哪几个班的成绩最好」和「哪个班的成绩最好」是同一个问题，
// 但只收单数时前者匹配不上 → byGroup 为空 → 掉进"按学生的加权平均分排名"，
// 用户问的是哪几个班，收到的是一串人名（就是上面那句注释警告的后果）。
const GROUP_KEYS = [
  { key: 'subject', re: /(各科|各门课|每门课|按科目|分科|各科目|科目分布|哪科|哪门课)/ },
  { key: 'class', re: /(各班|各班级|每个班|每班|按班级|分班|各班次|班级分布|哪个班|哪班|哪一班|哪几个班|哪几个班级|哪几班)/ },
  { key: 'gender', re: /(按性别|分性别|男女分布)/ },
  { key: 'status', re: /(按状态|各状态|状态分布)/ },
  { key: 'riskLevel', re: /(按风险|各风险等级|风险分布|按等级|各等级|等级分布)/ },
  { key: 'priority', re: /(按优先级|各优先级|优先级分布)/ },
  { key: 'building', re: /(各楼栋|按楼栋|每栋|各楼|按楼)/ },
  { key: 'room', re: /(各宿舍|按宿舍|每间|按房间)/ }
]
// 光说「分布」不带"按什么"：键由各域的默认值决定（answerShape 的 defaultKey）
const GROUP_BARE_RE = /(分布|构成|组成情况)/

// 趋势
const TREND_RE = /(趋势|走势|变化|波动|逐月|逐周)/
const TREND_WEEK_RE = /(按周|每周|逐周|周趋势|周走势)/
const TREND_DAY_RE = /(按天|每天|逐日|日趋势)/
// 「按月」不需要单独一条：月是默认单位，说与不说结果一样（写了反而多一处
// 可能和默认值分叉的规则）

// 对比：要么明说"对比/相比/比较/差距"，要么"哪X更好/更差"这种二选一的问法。
// 「哪个」后面的班组词可选 —— 「一班和二班的成绩哪个好」里"哪个"是光杆的，
// 要求它后面必须跟"班"字就会漏掉最常见的说法（两侧由 compareSides 认，
// 认不出两侧时这里给的是"没说清跟谁比"的提示，不是排行榜）
const COMPARE_RE = /(对比|相比|比较|差距|比.{0,8}(更|高|低|多|少|好|差|强|弱)|哪个(班|专业|组|性别)?.{0,3}(更|好|差|高|低|强|弱)|哪边(多|少|高|低)|谁(更|比较)?(多|少|好|差|高|低))/
// 环比 / 同比（两个**时间段**的对比）。必须**先认出来**：不认的话「和上个月比」
// 会被当成一个普通筛条件，静默答成单月数字 —— 用户以为比过了，屏幕上只有一个月。
// 颗粒度要全（月/年/周/星期/学期）：只收"月"时「今年和去年比」会掉回筛条件那条路。
// ⚠️ 「去年」要收在"年"这一格里，写法有两种：`和去年比`（连接词在前）与
// `比去年高`（比在前），两条都要有。
const COMPARE_RANGE_RE = /(环比|同比|(比|和|与|跟)\s*(上|本|这|去|今|下)(个)?(月|年|周|星期|学期|半年)(相)?比|(上|本|这|去|今)(个)?(月|年|周|星期|学期)(比|与|和|跟).{0,6}比)/

// 人均：把记录摊到人头上再平均（「每人平均几门不及格」「人均几次谈话」）。
//
// 为什么要单独认出来：这类问法里**没有任何排名词**，所以在这一层之前它一路落到
// 概览，回一句"平均得分率 52.0%" —— 数字都对，但答的是**另一件事**（那是每门课的
// 平均，不是每人几门）。用户问的是"人头"，收到的是"课头"，而屏幕上没有任何一处
// 能让人察觉；这类错比答不上来更坏，因为它在语气上是完全确定的。
//
// 三条线都收（人均 / 每人平均 / 平均每人）：这是同一句话的三种常见说法，
// 少收一种就会有一种说法静默退回概览。**不收光秃秃的"平均"** ——
// 「平均分」里也有这两个字，那是每门课的分，不是每人的量。
const PERCAPITA_RE = /(人均|每人\s*平均|平均\s*每人|平均\s*每个?人)/

// 度量提示：问句里点名的那个量。取不到就用各域的默认度量。
const METRIC_HINTS = [
  { metric: 'failCount', re: /(挂科|不及格|补考|重修)/ },
  { metric: 'absent', re: /(缺勤|旷课|迟到|请假次数)/ },
  { metric: 'amount', re: /(金额|资助金|补助|钱)/ },
  { metric: 'rate', re: /(得分率|及格率|出勤率|优秀率|通过率|比例|占比)/ },
  { metric: 'avg', re: /(平均分|平均成绩|均分|平均得分|成绩最好|成绩最差|绩点)/ },
  { metric: 'count', re: /(次数|条数|多少条|人数|人次)/ }
]

const DEFAULT_TOP_N = 5

/**
 * 解析输出形态。
 *
 * 优先级：对比（说了对手）→ 排名 → 分组 → 趋势 → 对比（只说了"对比"却没说是谁）。
 * 一条问句同时含多种触发词时按这个顺序取一个 —— 例如「各班成绩排名」，
 * 既是分组也是排名，正确答案是**按班级排名**（由 `rank.byGroup` 表达），
 * 而不是"分组"或"排名"二选一。
 *
 * @param {string} question
 * @param {any} [ctx]
 * ⚠️ 类型字面量里**不能夹中文说明** —— 之前 `raw: string,  触发原话（…）` 这种写法
 * 让 TS 直接报语法错（TS1131），连带下面 n/dir/sides 全部「不存在」。
 * 说明一律写到类型**之后**的行里（scoreStats 那次是同一个坑）。
 *
 * @returns {null|{
 *   mode: 'rank'|'group'|'trend'|'compare'|'percapita',
 *   raw: string,
 *   n?: number, dir?: 'desc'|'asc', byGroup?: string|null, metric?: string|null,
 *   key?: string|null, unit?: 'month'|'week'|'day', buckets?: number,
 *   sides?: any[]|null,
 *   rangeCompare?: any, rangeWhy?: any
 * }}
 *   raw 是触发原话（回显与警告用）；rangeCompare 是「两个时间段比」那条路的附加信息，
 *   形状由调用方决定（这里只透传）。
 */
export function parseShape(question, ctx = {}) {
  const q = String(question || '')
  if (!q) return null

  const metric = (METRIC_HINTS.find(h => h.re.test(q)) || {}).metric || null
  const groupHit = GROUP_KEYS.find(g => g.re.test(q)) || null
  const bareGroup = !groupHit && GROUP_BARE_RE.test(q)
  const groupKey = groupHit ? groupHit.key : null

  /* ── ① 对比：先看有没有点名对手（两侧都是**同一范围内的子群体**）── */
  const sides = compareSides(q, ctx)
  if (sides) {
    return { mode: 'compare', raw: (q.match(COMPARE_RE) || ['对比'])[0], sides, metric }
  }

  /* ── ② 排名 ── */
  const rk = q.match(RANK_RE)
  if (rk) {
    const dir = ASC_RE.test(q) ? 'asc' : 'desc'
    // 「后 3 名」这类：数字在触发词自己身上
    // ⚠️ 位数**不设上限**（原来是 `\d{1,3}`）：「前1000名」在三位数处被截成「前100」，
    //    于是"要 1000 给 100"和"要 1000 给 50"叠在一起，用户看到的是一个说不出理由的数。
    //    中文数字那一支仍限 3 位 —— cnNum 只认到"九十九"这种量级，再长本来也读不出来。
    const numStr = (q.match(/(前|后)\s*(\d+|[一二三四五六七八九十]{1,3})\s*(名|个|位|人|条|项)?/) || [])[2]
    // 用 `=== null` 判"没写"，不能用 `||` —— 「前0名」的 0 会被 `||` 当成"没写"
    // 而退回默认 5 名，正好和用户说的相反（他可能是想试探性地问 0 条）
    const parsed = cnNum(numStr)
    let n = parsed === null ? DEFAULT_TOP_N : parsed
    // 「第一名/冠军/榜首」要的是第 1，不是"前 5"；「TOP 3」同理
    const firstHit = q.match(/第\s*([一二三四五六七八九十\d]+)\s*(?:名|位)|(?:排|拿|位居)\s*第\s*([一二三四五六七八九十\d]+)|倒数第\s*([一二三四五六七八九十\d]+)\s*名?|冠军|榜首/)
    if (firstHit) {
      const who = firstHit[1] || firstHit[2] || firstHit[3]
      n = who ? (cnNum(who) || 1) : 1
    }
    // ⚠️ 原来是 `\d{1,2}`：`TOP100` 被读成 `TOP10` —— 悄悄少给 10 倍，
    //    而且答案里印的"取前 10 名"看着完全正常，没有任何一处能让人察觉。
    const topHit = q.match(/(?:TOP|Top|top)\s*(\d+)/)
    if (topHit) n = Number(topHit[1])
    return {
      mode: 'rank',
      raw: rk[0],
      // 用户要几名就给几名，**不夹到某个常数上**。
      // 这里原来是 `Math.min(50, n)`：「前100名」和「前150名」都被悄悄改成 50，
      // 答案首行还照着 50 印，用户拿到的是一份"你要 100、我给 50"且不说理由的结果。
      // 唯一的天然上限是**库里能排出来的人有多少**，那个数由 renderRank 在够不着时
      // 明写出来（见 answerShape.js），不在这里用一个魔数替用户决定。
      n: Math.max(1, n),
      dir,
      // 「各班成绩排名」= 在**组之间**排名，不是在学生之间排名；
      // 这时分组键不是"输出形态"，是排名的**对象**
      byGroup: groupKey,
      metric
    }
  }

  /* ── ③ 人均（把记录摊到人头上）── */
  // 排在排名之后、分组之前：「人均挂科最多的是谁」这种既有人均又有排名词的问法，
  // 用户要的是**排名**（人均只是那个榜的口径），所以排名先接；
  // 而「人均」一旦出现，就不能再落到"按班级分组"上去 —— 那是两个完全不同的答案。
  if (PERCAPITA_RE.test(q)) {
    return { mode: 'percapita', raw: (q.match(PERCAPITA_RE) || [''])[0], metric, byGroup: groupKey }
  }

  /* ── ④ 分组 ── */
  if (groupHit || bareGroup) {
    return { mode: 'group', raw: groupHit ? (/** @type {any} */ (groupHit))[0] : (q.match(GROUP_BARE_RE) || ['分布'])[0], key: groupKey, metric }
  }

  /* ── ⑤ 趋势 ── */
  if (TREND_RE.test(q)) {
    const unit = TREND_WEEK_RE.test(q) ? 'week' : TREND_DAY_RE.test(q) ? 'day' : 'month'
    // 桶数取自「近 N 个月 / 最近 N 周」，没有就按月 6 桶、按周 8 桶、按天 14 桶
    const m = q.match(/(?:最近|近)\s*(\d{1,2})\s*(个?月|周|天)/)
    const asked = m ? Number(m[1]) : null
    const buckets = asked && asked > 0 ? Math.min(24, asked)
      : unit === 'week' ? 8 : unit === 'day' ? 14 : 6
    return { mode: 'trend', raw: (q.match(TREND_RE) || [''])[0], unit, buckets, metric }
  }

  /* ── ⑥ 环比 / 同比：两侧都是时间段 ── */
  if (COMPARE_RANGE_RE.test(q)) {
    const rs = rangeCompareSides(q, ctx.now)
    if (Array.isArray(rs)) {
      return { mode: 'compare', raw: (q.match(COMPARE_RANGE_RE) || [''])[0], sides: rs, rangeCompare: true, metric }
    }
    // 认出来是要比两个时间段、但说不清是哪两个：如实说明（不静默按单月答）
    return {
      mode: 'compare', raw: (q.match(COMPARE_RANGE_RE) || [''])[0],
      sides: null, rangeCompare: true, rangeWhy: (/** @type {any} */ (rs)).why, metric
    }
  }

  /* ── ⑦ 只说"对比"没说跟谁比 ── */
  if (COMPARE_RE.test(q)) {
    return { mode: 'compare', raw: (q.match(COMPARE_RE) || [''])[0], sides: null, rangeCompare: false, metric }
  }

  return null
}

/**
 * 对比的两侧。
 *
 * 这一版只认**同一范围内的两个子群体**：
 *   · 两个班级（「24安全1班和24材料1班哪个好」）
 *   · 男生 vs 女生（「男生和女生的出勤率差多少」）
 *
 * **不认"环比/同比"**（本月 vs 上月）：那是两个**时间段**的对比，两侧的行集
 * 由时间范围决定，会与筛条件的 range 打架（用户说"和上个月比"，
 * 筛条件会先把数据筛成上月，于是"本月"那一侧是空的）。留到下一批专门做，
 * 这一批只在 `parseShape` 里把它认出来并如实说明。
 *
 * @returns {any[]|null} 恰好两侧才有意义；不足两侧返回 null（交回上层走概览）
 */
/**
 * @param {any} q
 * @param {any} ctx
 */
function compareSides(q, ctx = {}) {
  if (!/(对比|相比|比较|差距|比|哪个|哪边|谁|vs|VS|V|和|与|跟)/.test(q)) return null

  // 两个班级
  const tokens = (ctx.classTokens || []).map((/** @type {any} */ t) => ({
    kind: 'class', value: t.value, raw: t.raw,
    // 回显用**解析后的班名**（用户说"一班"、库里叫"计算机1班"）：与 3a 的
    // 「筛选条件：班级 计算机1班」同一条理由 —— 要让用户能核对听成了哪个班
    label: t.value
  }))
  if (tokens.length >= 2) return tokens.slice(0, 2)

  // 男生 vs 女生
  const hasM = /(男生|男同学)/.test(q)
  const hasF = /(女生|女同学)/.test(q)
  if (hasM && hasF) {
    // 谁写在前面谁当"前者" —— 说"男生比女生"和"女生比男生"，结论的方向正好相反
    const mi = q.indexOf('男')
    const fi = q.indexOf('女')
    const M = { kind: 'gender', value: '男', raw: '男生', label: '男生' }
    const F = { kind: 'gender', value: '女', raw: '女生', label: '女生' }
    return mi <= fi ? [M, F] : [F, M]
  }

  return null
}

/* ───────────────── 环比 / 同比：两侧都是**时间段** ─────────────────
 *
 * 与"两个班对比"的差别不只是行的来源不同，而是**两侧的行集是时间切出来的** ——
 * 于是它和 3a 的筛条件天生抢同一个维度（用户说"和上个月比"，筛条件会把数据先筛成
 * 上月，"本月"那一侧就空了）。所以：认出来的那一段 range 从筛条件里**让出去**，
 * 两侧各由自己那一段划定（见 answerShape.reconcileFilters）。
 *
 * ── 三条约定 ────────────────────────────────────────────────
 * ① **时间段一律交给 `parseTimeRange` 认**，不在这里另写一套日历。
 *    做法是按连接词（和/与/跟/比/对比…）把问句切开，每一段各喂一次 ——
 *    "本月""上个月""去年""本学期"这些说法的日期算术因此**只有一处实现**。
 *    另行按词表推日期是这类代码最容易出错的地方（跨年、大小月、周一起算），
 *    而且会与筛条件的口径分叉：同一个"上个月"，筛选和对比给出不同的区间。
 * ② **两侧必须是同一颗粒度**（都在月、都在周、都在年…）。「本月和去年比」这种
 *    一边一个月、一边一整年，比出来的差值没有任何含义 —— 认出来、然后说清楚，
 *    不硬凑一个数。
 * ③ **只认这两种语义**：环比 = 往前挪一个同颗粒度的单位；同比 = 往前挪一年。
 *    挪出来的那一侧**也走 parseTimeRange**（说"上个月""上周""去年"），
 *    只有"去年同周"这种没有现成说法时才自己算日期。
 */
const RANGE_SPLIT_RE = /(对比|相比|比较|环比|同比|和|与|跟|比|vs|VS)/

/** 整段话里能认出来的时间段都认一遍（按出现顺序）。给"两侧"用。
 * @param {any} q
 * @param {any} now
 */
function rangesIn(q, now) {
  /** @type {any[]} */
  const out = []
  for (const part of String(q).split(RANGE_SPLIT_RE)) {
    if (!part || !part.trim()) continue
    const r = parseTimeRange(part, now)
    // 同一段可能被子串重复认出（切分后两段都含"本月"），按 key 去重
    if (r && !out.some(x => x.key === r.key)) out.push(r)
  }
  return out
}

/** 颗粒度。只认这几种 —— `last:6m`（最近6个月）这类滑窗没有"上一个"可言，不算。
 * @param {any} r
 */
function kindOf(r) {
  const k = String((r && r.key) || '').split(':')[0]
  return ['month', 'week', 'year', 'day', 'term'].includes(k) ? k : null
}

const pad2 = (/** @type {any} */ n) => String(n).padStart(2, '0')
const shiftDays = (/** @type {any} */ r, /** @type {any} */ back, /** @type {any} */ label) => {
  const move = (/** @type {any} */ s) => {
    const [y, m, d] = s.split('-').map(Number)
    const t = new Date(y, m - 1, d - back)
    return `${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())}`
  }
  return { key: 'shift', label, start: move(r.start), end: move(r.end) }
}

/**
 * 往前挪**一个日历年**（同比"去年同日"）。
 *
 * ⚠️ 不能用 `shiftDays(r, 365)`：一整年的天数取决于**那一年**是不是闰年，
 * 365 天只在平年成立。实测（修复前）：2024-06-15 → 2023-06-16、
 * 2024-03-01 → 2023-03-02（凡"去年那一整年含 2 月 29 日"的日期全错一天）。
 * 错一天在"同比"这种判据上不是小事：差值建立在错位的数据上，
 * 而回显日期看着完全正常（2023-06-16 就是一个合法的日期）。
 *
 * 按日历分量直接构造，然后**回验**：2 月 29 日往前一年没有对应日，
 * 这一天按 2 月 28 日算（business 上"去年同期"的通行处理），
 * 而不是让它自己溢出到 3 月 1 日 —— 溢出会让"去年同日"跨进另一个月。
 *
 * @param {{start:string, end:string}} r
 * @param {string} label
 */
const shiftYears = (/** @type {any} */ r, /** @type {any} */ label) => {
  const move = (/** @type {any} */ s) => {
    const [y, m, d] = s.split('-').map(Number)
    const t = new Date(y - 1, m - 1, d)
    // 溢出（2/29 → 3/1）时退到那一年该月的最后一天（2/28）
    const fixed = (t.getMonth() + 1 !== m)
      ? new Date(y - 1, m, 0)
      : t
    return `${fixed.getFullYear()}-${pad2(fixed.getMonth() + 1)}-${pad2(fixed.getDate())}`
  }
  return { key: 'shift', label, start: move(r.start), end: move(r.end) }
}

/**
 * 往前挪一年/一月。**相对的是被挪的那一段，不是"现在"** ——
 * 第一版写成 `parseTimeRange('上个月')`（相对现在），于是「谈话和上个月比怎么样」
 * 两侧都解析成"上个月"，变成自己跟自己比，而差值是个漂亮的 0。这类错看起来
 * 完全正常（数字有、口径有），所以只能靠"两侧标签必须不同"这种判据才发现。
 *
 * 挪月份时借 `2026年9月份` 这个**带年份的说法**回到 parseTimeRange ——
 * 日历算术（大小月、跨年）因此仍然只有一处实现，不在这里另写一份。
 */
/**
 * @param {any} r
 * @param {any} delta
 */
function shiftMonths(r, delta) {
  const y = Number(r.start.slice(0, 4))
  const m = Number(r.start.slice(5, 7))
  const t = new Date(y, m - 1 + delta, 1)
  return parseTimeRange(`${t.getFullYear()}年${t.getMonth() + 1}月份`)
}

/** 环比：往前挪一个同颗粒度的单位。挪不出（滑窗、学期）返回 null。
 * @param {any} r
 */
function prevOf(r) {
  const kind = kindOf(r)
  if (kind === 'month') return shiftMonths(r, -1)
  if (kind === 'year') return parseTimeRange(`${Number(r.start.slice(0, 4)) - 1}年`)
  if (kind === 'week') return shiftDays(r, 7, '上周')
  if (kind === 'day') return shiftDays(r, 1, '昨天')
  // 学期没有"上一个学期"这种独立说法（"上学期"要判当前在哪个学期，且跨年），
  // 所以只支持用户自己把两个学期都写出来
  return null
}

/** 同比：往前挪一整年。月份走"2025年10月份"这条既有说法，周/日按日历年精确回退。
 * @param {any} r
 */
function sameLastYearOf(r) {
  const kind = kindOf(r)
  if (kind === 'month') return shiftMonths(r, -12)
  if (kind === 'year') return parseTimeRange(`${Number(r.start.slice(0, 4)) - 1}年`)
  if (kind === 'week') return shiftDays(r, 364, '去年同周')
  // 日粒度必须按日历年挪（-365 在闰年错一天，见 shiftYears）
  if (kind === 'day') return shiftYears(r, '去年同日')
  return null
}

/** 短名（去掉 parseTimeRange 标签里的括号说明）与用于显示的跨度 */
const shortLabel = (/** @type {any} */ r) => String(r.label || '').replace(/（[^）]*）\s*$/, '').trim()
const spanOf = (/** @type {any} */ r) => {
  const kind = kindOf(r)
  if (kind === 'month') return r.start.slice(0, 7)
  if (kind === 'year') return r.start.slice(0, 4)
  return `${r.start} ~ ${r.end}`
}

const rangeSide = (/** @type {any} */ r, /** @type {any} */ label = '') => ({
  kind: 'range', value: r.key, raw: r.label, label: label || shortLabel(r),
  span: spanOf(r), from: r.start, to: r.end
})

/**
 * 环比的默认两侧：**本月 与 上个月**。
 *
 * 给「换个视角：和上个月比」那个按钮用（3c-3）—— 用户没写两个时间段，
 * 但我们能替他把"现在这一段"和"上一段"说清楚，而且比他随口写的更准：
 * 两侧都走 parseTimeRange / prevOf，与**他亲手打「本月和上个月比」时
 * 完全同一套日历算术**（另算一份就会出现同一个"上个月"两个区间）。
 *
 * 顺序是【本月, 上个月】：差值的正负要能读成"比上月多了还是少了"。
 *
 * 两侧的**名字也照用户的话写**（本月 / 上个月），不写 `prevOf` 算出来的那个
 * 绝对月份名（"2026 年 9 月"）：按钮上写的就是「和上个月比」，用户点完看到的
 * 应该是同一句话的两个名字，否则"我点了上个月，答的是 2026 年 9 月 —— 这俩是
 * 不是一回事"就得靠他自己推。跨度（2026-09）照旧印在名字后面，所以是指哪几天
 * 仍然可核对。
 */
export function momSides(now = new Date()) {
  const cur = nowRangeOf('month', now)
  if (!cur) return null
  const prev = prevOf(cur)
  if (!prev) return null
  return [rangeSide(cur, NOW_RANGE.month), rangeSide(prev, '上个月')]
}

/** "现在"这一段是哪种说法（用来把"和上个月比"的另一侧补成本月） */
const NOW_RANGE = { month: '本月', week: '本周', year: '今年', day: '今天' }
const nowRangeOf = (/** @type {any} */ kind, /** @type {any} */ now) => ((/** @type {Record<string, string>} */ (NOW_RANGE))[kind] ? parseTimeRange((/** @type {Record<string, string>} */ (NOW_RANGE))[kind], now) : null)
/** 今天落在这一段里吗（带闭区间的字符串比较，与 inRange 同一套判法） */
/**
 * @param {any} r
 * @param {any} now
 */
function contains(r, now) {
  const d = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
  return d >= r.start && d <= r.end
}

/**
 * 环比 / 同比的两侧。认不出来时返回 `{why}`（上层据此说清为什么答不了），
 * 不是 `null` —— 「环比一下」这种问法**确实是**要对比两个时间段，
 * 只是没说清是哪两个，静默按单月答会让人以为比过了。
 *
 * @returns {any[]|null|{why:string}}
 * @param {any} q
 * @param {any} now
 */
function rangeCompareSides(q, now) {
  const found = rangesIn(q, now)
  const isYoY = /同比/.test(q)

  // 两侧都点了名：按**出现顺序**当前者/后者（与"男生和女生"同一条约定）
  if (found.length >= 2) {
    const [a, b] = found
    if (kindOf(a) !== kindOf(b) || !kindOf(a)) {
      // 一边一个月、一边一整年：差值没有任何含义。**不猜**是"去年同月"还是"去年整年" ——
      // 猜错会印出一个形式完全正常的错数（本月 80 分 vs 去年 79 分，看着挺像回事）。
      // 把两种写法的区别直接给出来，用户重问一句就好
      return { why: `「${shortLabel(a)}」和「${shortLabel(b)}」的时间跨度不一样（一个是${(/** @type {Record<string, string>} */ (KIND_NAMES))[/** @type {string} */ (kindOf(a))] || '一段'}、一个是${(/** @type {Record<string, string>} */ (KIND_NAMES))[/** @type {string} */ (kindOf(b))] || '另一段'}），比不出一个数；要比去年同期请写「同比」` }
    }
    return [rangeSide(a), rangeSide(b)]
  }

  // 只点了一侧：另一侧补出来。补哪一侧取决于**点的那一侧是不是"现在"** ——
  //   说「本月…环比」  → 另一侧是上个月
  //   说「和上个月比」  → 另一侧是**本月**（用户问的是"现在比起那会儿如何"）
  // 第一版一律往前挪，于是「谈话和上个月比怎么样」补出来的是"8 月"，
  // 而用户问的是现在 —— 数字和口径都写着，只是答的是另一个问题。
  if (found.length === 1) {
    const named = found[0]
    const kind = /** @type {string} */ (kindOf(named))
    const isNow = (/** @type {Record<string, string>} */ (NOW_RANGE))[kind] && contains(named, now)
    const other = isYoY ? sameLastYearOf(named) : (isNow ? prevOf(named) : nowRangeOf(kind, now))
    if (!other) return { why: `「${shortLabel(named)}」这一档不支持环比/同比，把要比的两个时间段都写出来` }
    // 补出来的那一侧自己起名（"上月""去年同月"）—— parseTimeRange 给不出这些说法
    const otherLabel = isYoY
      ? (kind === 'year' ? '去年' : kind === 'day' ? '去年同日' : '去年同' + (/** @type {Record<string, string>} */ (KIND_NAMES))[kind])
      : shortLabel(other)
    const namedIsEarlier = named.start < other.start
    return namedIsEarlier
      ? [rangeSide(other, otherLabel), rangeSide(named)]
      : [rangeSide(named), rangeSide(other, otherLabel)]
  }

  return { why: '没说清跟哪个时间段比，请把两个时间段都写出来（比如「本月和上个月」「今年和去年」）' }
}

const KIND_NAMES = { month: '月', week: '周', year: '年', day: '日', term: '学期' }

/**
 * 形态写成人话，用于回显与"用不上"的警告。
 * 只在**说清了这个形态是什么**的时候返回值 —— 「没听出要对比哪两方」这种情况
 * 由上层单独说，不要在这里编一句像模像样的说明糊过去。
 */
/** @param {any} shape */
export function describeShape(shape) {
  if (!shape) return ''
  if (shape.mode === 'rank') {
    const scope = shape.byGroup ? `${shape.byGroup === 'subject' ? '按科目' : shape.byGroup === 'class' ? '按班级' : '按组'}的` : ''
    return `${scope}${shape.dir === 'asc' ? '后' : '前'} ${shape.n} 名`
  }
  if (shape.mode === 'percapita') return '按人摊开算人均'
  if (shape.mode === 'group') {
    const name = shape.key === 'class' ? '按班级' : shape.key === 'subject' ? '按科目'
      : shape.key === 'gender' ? '按性别' : shape.key === 'status' ? '按状态'
        : shape.key === 'riskLevel' ? '按风险等级' : shape.key === 'priority' ? '按优先级'
          : shape.key === 'building' ? '按楼栋' : shape.key === 'room' ? '按宿舍' : '按默认维度'
    return name + '分组'
  }
  if (shape.mode === 'trend') {
    const unit = shape.unit === 'week' ? '周' : shape.unit === 'day' ? '天' : '月'
    return `近 ${shape.buckets} 个${unit}的趋势`
  }
  if (shape.mode === 'compare') {
    if (!shape.sides || shape.sides.length < 2) return shape.rangeCompare ? '环比' : '对比'
    const kind = shape.rangeCompare ? (/(同比)/.test(shape.raw || '') ? '同比' : '环比') : '对比'
    return `${shape.sides[0].label} 与 ${shape.sides[1].label} ${kind}`
  }
  return ''
}

/** 有没有抽出任何形态 */
/** @param {any} s */
export function hasShape(s) {
  return !!(s && s.mode)
}
