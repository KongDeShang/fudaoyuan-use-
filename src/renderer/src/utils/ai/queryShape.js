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

/** 形态的中文名（回显与警告共用一处，免得两处各写一份说法） */
export const SHAPE_LABELS = { rank: '排名', group: '分组', trend: '趋势', compare: '对比' }

const CN_DIGITS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

/** 中文数字 → 数字，只覆盖 1–20（排名取前 N 够用） */
function cnNum(s) {
  if (!s) return null
  if (/^\d+$/.test(s)) return Number(s)
  if (s === '十') return 10
  if (s.startsWith('十')) return 10 + (CN_DIGITS[s[1]] || 0)
  if (s.endsWith('十')) return (CN_DIGITS[s[0]] || 0) * 10
  if (s.includes('十')) {
    const [a, b] = s.split('十')
    return (CN_DIGITS[a] || 0) * 10 + (CN_DIGITS[b] || 0)
  }
  return CN_DIGITS[s] || null
}

/* ─────────────────────────── 各形态的触发词 ─────────────────────────── */

// 排名：必须带比较级或「前/后 N」。「最好/最差」这类词在日常话里几乎只当排名用，
// 但「最」单独一个不算（"最近"里也有它）。
const RANK_RE = /(排名|排行|榜单|排行榜|倒数|(前|后)\s*(\d{1,3}|[一二三四五六七八九十]{1,3})\s*(名|个|位|人|条|项)?|最高|最低|最好|最差|最多|最少|最大|最小|最强|最弱|最优|最热)/
// 升序（"最糟糕"那一端）。「后 N 名」也是升序那一端。
const ASC_RE = /(最低|最差|最少|最小|最弱|倒数|后\s*(\d{1,3}|[一二三四五六七八九十]{1,3})\s*(名|个|位|人|条|项)?)/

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
// 环比（两个**时间段**的对比）：这一版还不做，但必须认出来并如实说明，
// 否则「和上个月比」会被当成一个普通筛条件，静默答成单月数字
const COMPARE_RANGE_RE = /(环比|同比|(比|和|与)\s*(上|本|这|去)(个)?月(相)?比|(上|本|这)(个)?月(比|与|和).*比)/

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
 * @returns {null|{
 *   mode: 'rank'|'group'|'trend'|'compare',
 *   raw: string,                  触发原话（回显与警告用）
 *   n?: number, dir?: 'desc'|'asc', byGroup?: string|null, metric?: string|null,
 *   key?: string|null, unit?: 'month'|'week'|'day', buckets?: number,
 *   sides?: Array<{kind:string, value:string}|{kind:'range', from:Object, to:Object}>|null
 * }}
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
    const numStr = (q.match(/(前|后)\s*(\d{1,3}|[一二三四五六七八九十]{1,3})\s*(名|个|位|人|条|项)?/) || [])[2]
    // 用 `=== null` 判"没写"，不能用 `||` —— 「前0名」的 0 会被 `||` 当成"没写"
    // 而退回默认 5 名，正好和用户说的相反（他可能是想试探性地问 0 条）
    const parsed = cnNum(numStr)
    const n = parsed === null ? DEFAULT_TOP_N : parsed
    return {
      mode: 'rank',
      raw: rk[0],
      n: Math.max(1, Math.min(50, n)),
      dir,
      // 「各班成绩排名」= 在**组之间**排名，不是在学生之间排名；
      // 这时分组键不是"输出形态"，是排名的**对象**
      byGroup: groupKey,
      metric
    }
  }

  /* ── ③ 分组 ── */
  if (groupHit || bareGroup) {
    return { mode: 'group', raw: groupHit ? groupHit[0] : (q.match(GROUP_BARE_RE) || ['分布'])[0], key: groupKey, metric }
  }

  /* ── ④ 趋势 ── */
  if (TREND_RE.test(q)) {
    const unit = TREND_WEEK_RE.test(q) ? 'week' : TREND_DAY_RE.test(q) ? 'day' : 'month'
    // 桶数取自「近 N 个月 / 最近 N 周」，没有就按月 6 桶、按周 8 桶、按天 14 桶
    const m = q.match(/(?:最近|近)\s*(\d{1,2})\s*(个?月|周|天)/)
    const asked = m ? Number(m[1]) : null
    const buckets = asked && asked > 0 ? Math.min(24, asked)
      : unit === 'week' ? 8 : unit === 'day' ? 14 : 6
    return { mode: 'trend', raw: q.match(TREND_RE)[0], unit, buckets, metric }
  }

  /* ── ⑤ 只说"对比"没说跟谁比（含环比）── */
  if (COMPARE_RE.test(q) || COMPARE_RANGE_RE.test(q)) {
    // 环比要对比两个时间段，这一版不做 —— 认出来并如实说明，不静默降级
    const isRange = COMPARE_RANGE_RE.test(q)
    return {
      mode: 'compare',
      raw: isRange ? q.match(COMPARE_RANGE_RE)[0] : q.match(COMPARE_RE)[0],
      sides: null,
      rangeCompare: isRange,
      metric
    }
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
 * @returns {Array|null} 恰好两侧才有意义；不足两侧返回 null（交回上层走概览）
 */
function compareSides(q, ctx = {}) {
  if (!/(对比|相比|比较|差距|比|哪个|哪边|谁|vs|VS|V|和|与|跟)/.test(q)) return null

  // 两个班级
  const tokens = (ctx.classTokens || []).map(t => ({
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

/**
 * 形态写成人话，用于回显与"用不上"的警告。
 * 只在**说清了这个形态是什么**的时候返回值 —— 「没听出要对比哪两方」这种情况
 * 由上层单独说，不要在这里编一句像模像样的说明糊过去。
 */
export function describeShape(shape) {
  if (!shape) return ''
  if (shape.mode === 'rank') {
    const scope = shape.byGroup ? `${shape.byGroup === 'subject' ? '按科目' : shape.byGroup === 'class' ? '按班级' : '按组'}的` : ''
    return `${scope}${shape.dir === 'asc' ? '后' : '前'} ${shape.n} 名`
  }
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
    return `${shape.sides[0].label} 与 ${shape.sides[1].label} 对比`
  }
  return ''
}

/** 有没有抽出任何形态 */
export function hasShape(s) {
  return !!(s && s.mode)
}
