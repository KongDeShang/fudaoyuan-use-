/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 从问句里抽取**筛选条件**（班级 / 性别 / 时间范围）。
 *
 * ── 为什么要有这一层 ──────────────────────────────────────────────
 * 这批之前，`answer.js` 的每个意图都是"取全量 → 按固定口径算 → 逐行输出"，
 * 于是「三班的成绩怎么样」和「成绩怎么样」得到**逐字相同**的回答：
 * 用户明明点名了一个班，拿到的却是全年级的数。
 * 这不是"少答一点"，是**答非所问** —— 而它看起来完全正常（数字都在、口径也写着），
 * 所以谁也不会发现。
 *
 * ── 三条约定 ────────────────────────────────────────────────────
 * 1. **只认真正有把握的说法**。抽不出来就返回 null，让调用方照旧算全量 ——
 *    宁可答"全量"，也不要猜一个筛选条件出来（猜错了是**错答**，不猜只是答宽了）。
 * 2. **时间一律落到 `YYYY-MM-DD` 字符串上比大小**，不经过 `Date`。
 *    理由与 `utils/taskStats.js` 顶部那段相同：`new Date('2026-10-02')` 按 UTC 解析，
 *    东八区是当天 08:00、西五区是**前一天 19:00**，同一个日期在不同时区会落到不同的天。
 *    记录里的日期本身就是 `YYYY-MM-DD` 字符串，直接比字符串既准确又省事。
 * 3. **抽出来的东西要能回显**。用户说"九月份"，回答里必须看得见
 *    "2026-09-01 ~ 2026-09-30" —— 否则他没法判断 AI 是不是听成了别的月份。
 *    解析错了但没回显，是最难发现的一类错。
 */

import { ETHNICITIES } from '../utils/constants/dict'

const pad = (/** @type {any} */ n) => String(n).padStart(2, '0')
const ymd = (/** @type {any} */ y, /** @type {any} */ m, /** @type {any} */ d) => `${y}-${pad(m)}-${pad(d)}`

/**
 * 某年某月的天数（m 是 1–12）
 * @param {any} y
 * @param {any} m
 */
function daysInMonth(y, m) {
  return new Date(y, m, 0).getDate()
}

/**
 * 整月范围（m 是 1–12）
 * @param {any} y
 * @param {any} m
 */
function monthRange(y, m) {
  return { start: ymd(y, m, 1), end: ymd(y, m, daysInMonth(y, m)) }
}

/**
 * 把 Date 加减 n 个月，返回 {y, m}。用 Date 自身的月末回绕，避免手写进位
 * @param {any} y
 * @param {any} m
 * @param {any} delta
 */
function shiftMonth(y, m, delta) {
  const d = new Date(y, m - 1 + delta, 1)
  return { y: d.getFullYear(), m: d.getMonth() + 1 }
}

// 「两」也是二：中文口语里「近两周」「近两天」「两个月」用的是两，不是二。
// 少了它，这些问法连数字都抽不出来（阶段 3 撞出来的第二个同类缺口）。
/** @type {Record<string, number>} */
const CN_DIGITS = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

/**
 * 中文数字转阿拉伯数字，只覆盖 1–12（月份够用）
 * @param {any} s
 */
function cnNum(s) {
  if (!s) return null
  if (s === '十') return 10
  if (s.startsWith('十')) return 10 + (CN_DIGITS[s[1]] || 0)
  if (s.endsWith('十')) return (CN_DIGITS[s[0]] || 0) * 10
  if (s.includes('十')) {
    const [a, b] = s.split('十')
    return (CN_DIGITS[a] || 0) * 10 + (CN_DIGITS[b] || 0)
  }
  return CN_DIGITS[s] || null
}

/**
 * 解析时间范围。
 *
 * @param {string} question
 * @param {Date} [now] 便于测试注入
 * @returns {{key:string,label:string,start:string,end:string,raw:string}|null}
 *   start/end 都是**闭区间**的 `YYYY-MM-DD`。解析不出来返回 null（调用方照旧算全量）。
 *
 * ── 两处需要说明的约定 ────────────────────────────────────────────
 * · **光说月份不说年份**（「九月份」）：若那个月**已经过了**就取今年，**还没到**就取去年。
 *   人在十月说"九月"指的一定是刚过去的九月，说"十二月"多半指去年十二月 ——
 *   按"最近的那个该月"理解，比按自然年理解更贴近意图。
 * · **学期**：秋季学期 = 9/1 ~ 次年 1/31，春季学期 = 2/1 ~ 8/31（国内高校通行）。
 *   「上/下学期」按**相对于现在**理解，不是按自然年 —— 十月说"上学期"，
 *   指的是刚过去的那个春季学期（当年 2–8 月），不是去年春天。
 *   这是本模块**新引入**的约定（系统里原先没有"学期"这个口径），
 *   所以单独登记在 schema.js 的 METRICS 里，不是随手定的。
 */
export function parseTimeRange(question, now = new Date()) {
  const q = String(question || '')
  if (!q) return null
  const Y = now.getFullYear()
  const M = now.getMonth() + 1
  const D = now.getDate()

  const mk = (/** @type {any} */ key, /** @type {any} */ label, /** @type {any} */ start, /** @type {any} */ end, /** @type {any} */ raw) => ({ key, label, start, end, raw })

  /** 年份词 → 相对今年的偏移。整年分支与「年 + 月」分支共用，免得两处各写一份再走偏 */
  const yearDelta = (/** @type {any} */ w) => (w === '今年' || w === '本年' ? 0
    : w === '去年' || w === '上一年' ? -1
      : w === '前年' ? -2 : 1)

  /* ── 本/上/下 个月 ── */
  let m = q.match(/(上|本|这|下)个?月/)
  if (m) {
    const which = m[1]
    const delta = which === '上' ? -1 : which === '下' ? 1 : 0
    const { y, m: mm } = shiftMonth(Y, M, delta)
    const name = which === '上' ? '上个月' : which === '下' ? '下个月' : '本月'
    const r = monthRange(y, mm)
    return mk(`month:${y}-${pad(mm)}`, `${name}（${r.start} ~ ${r.end}）`, r.start, r.end, m[0])
  }

  /**
   * ── 具体某一天：2026-09-30 / 2026/9/30 / 2026年9月30日 / 去年9月30日 ──
   *
   * ⚠️ **必须排在所有「月」「年」分支之前**，而且这个顺序不是风格问题：
   * `2026-09-30 的考勤` 原先会命中下面那条 `2026-09` 的月份正则（它带 `(?!\d)`，
   * 但 `-` 不是数字，所以照样命中），把"那一天"放大成"那一整月" ——
   * 时间条件宽了 30 倍，答案里的数字全是整月的，而回显标签写着 09-01~09-30，
   * 用户多半读成"就是那天要的"。`2026年9月30日` 同理：那条「年+月」正则
   * 在 `月` 处就收尾了，"30日"被整个丢掉。
   * 日期一旦被放大就**不可恢复**（后面没有任何一步知道原话里还有"30 日"）,
   * 所以只能在这里先认最具体的那一种说法。
   */
  const dayHit = (/** @type {any} */ y, /** @type {any} */ mm, /** @type {any} */ dd, /** @type {any} */ raw) => {
    if (!(mm >= 1 && mm <= 12) || !(dd >= 1 && dd <= 31)) return null
    const d = ymd(y, mm, dd)
    // 回验"这一天真的存在"：2026-02-30 / 2026-9-31 这类写法不该被静默收下
    const real = new Date(`${d}T00:00:00`)
    if (real.getFullYear() !== y || real.getMonth() + 1 !== mm || real.getDate() !== dd) return null
    return mk(`day:${d}`, `${y} 年 ${mm} 月 ${dd} 日（${d}）`, d, d, raw)
  }

  /* ① 显式日期（含中文的年/月/日写法） */
  m = q.match(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*[日号]?/)
  if (m) {
    const hit = dayHit(Number(m[1]), Number(m[2]), Number(m[3]), m[0])
    if (hit) return hit
  }
  /* ② 带年份词的日期：去年9月30日 / 今年12月1号 */
  m = q.match(/(今年|本年|去年|上一年|明年|下一年|前年)\s*(\d{1,2})\s*[月/-]\s*(\d{1,2})\s*[日号]?/)
  if (m) {
    const hit = dayHit(Y + yearDelta(m[1]), Number(m[2]), Number(m[3]), m[0])
    if (hit) return hit
  }

  /* ── 去年 12 月 / 今年 3 月：必须排在整年分支之前 ──
     整年那条正则匹配的是「去年」，它会先一步吃掉「去年12月」里的"去年"，
     于是"去年12月挂科情况"被答成"去年全年"。月份信息在整年分支里是不可恢复的，
     所以先把「年 + 月」这种更具体、更长的说法摘出来。 */
  m = q.match(/(今年|本年|去年|上一年|明年|下一年|前年)\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*月份?/)
  if (m) {
    const mm = /^\d+$/.test(m[2]) ? Number(m[2]) : cnNum(m[2])
    if (mm && mm >= 1 && mm <= 12) {
      const y = Y + yearDelta(m[1])
      const r = monthRange(y, mm)
      return mk(`month:${y}-${pad(mm)}`, `${y} 年 ${mm} 月（${r.start} ~ ${r.end}）`, r.start, r.end, m[0])
    }
  }

  /* ── 今年 / 去年 / 明年 / 前年 ── */
  m = q.match(/(今年|本年|去年|上一年|明年|下一年|前年)/)
  if (m) {
    const delta = yearDelta(m[1])
    const y = Y + delta
    return mk(`year:${y}`, `${y} 年（${y}-01-01 ~ ${y}-12-31）`, ymd(y, 1, 1), ymd(y, 12, 31), m[0])
  }

  /* ── 2026 年 9 月 / 2026年9月份 ── */
  m = q.match(/(\d{4})\s*年\s*(\d{1,2})\s*月份?/)
  if (m) {
    const y = Number(m[1])
    const mm = Number(m[2])
    if (mm >= 1 && mm <= 12) {
      const r = monthRange(y, mm)
      return mk(`month:${y}-${pad(mm)}`, `${y} 年 ${mm} 月（${r.start} ~ ${r.end}）`, r.start, r.end, m[0])
    }
  }

  /* ── 2026-09 ── */
  m = q.match(/(\d{4})-(\d{1,2})(?!\d)/)
  if (m) {
    const y = Number(m[1])
    const mm = Number(m[2])
    if (mm >= 1 && mm <= 12) {
      const r = monthRange(y, mm)
      return mk(`month:${y}-${pad(mm)}`, `${y} 年 ${mm} 月（${r.start} ~ ${r.end}）`, r.start, r.end, m[0])
    }
  }

  /* ── 2026 年（整年）── */
  m = q.match(/(\d{4})\s*年(?!\s*\d)/)
  if (m) {
    const y = Number(m[1])
    return mk(`year:${y}`, `${y} 年（${y}-01-01 ~ ${y}-12-31）`, ymd(y, 1, 1), ymd(y, 12, 31), m[0])
  }

  /* ── 最近 N 天 / 周 / 个月 ── */
  // ⚠️ 数字那一支**必须同时认中文数字**：「近三个月」「最近三周」才是中文用户的自然写法，
  // 而这里原先只写了 `(\d+)` —— 于是「近三个月的考勤」**抽不出时间条件**，
  // 回答就会静默按本月口径给出（连"条件用不上"的提示都没有，因为压根没识别出条件）。
  // 与上面「年 + 月」那条分支同法：先看是不是阿拉伯数字，不是就交给 cnNum。
  m = q.match(/(?:最近|近)\s*(\d+|[一二两三四五六七八九十]{1,3})\s*(天|日|周|个?月|星期)/)
  if (m) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : cnNum(m[1])
    if (n !== null && n > 0) {
      const unit = m[2]
      if (unit === '天' || unit === '日') {
        const d0 = new Date(Y, M - 1, D - (n - 1))
        return mk(`last:${n}d`, `最近 ${n} 天（${ymd(d0.getFullYear(), d0.getMonth() + 1, d0.getDate())} ~ ${ymd(Y, M, D)}）`,
          ymd(d0.getFullYear(), d0.getMonth() + 1, d0.getDate()), ymd(Y, M, D), m[0])
      }
      if (unit === '周' || unit === '星期') {
        const d0 = new Date(Y, M - 1, D - (n * 7 - 1))
        return mk(`last:${n}w`, `最近 ${n} 周（${ymd(d0.getFullYear(), d0.getMonth() + 1, d0.getDate())} ~ ${ymd(Y, M, D)}）`,
          ymd(d0.getFullYear(), d0.getMonth() + 1, d0.getDate()), ymd(Y, M, D), m[0])
      }
      const { y, m: mm } = shiftMonth(Y, M, -(n - 1))
      const r = monthRange(y, mm)
      return mk(`last:${n}m`, `最近 ${n} 个月（${r.start} ~ ${ymd(Y, M, D)}）`, r.start, ymd(Y, M, D), m[0])
    }
  }

  /* ── 本/上 周 ── */
  m = q.match(/(本|这|上)(?:个)?(?:周|星期)(?!\d)/)
  if (m) {
    const delta = m[1] === '上' ? -7 : 0
    const dow = (now.getDay() + 6) % 7    // 周一 = 0
    const mon = new Date(Y, M - 1, D - dow + delta)
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6)
    const name = m[1] === '上' ? '上周' : '本周'
    const s = ymd(mon.getFullYear(), mon.getMonth() + 1, mon.getDate())
    const e = ymd(sun.getFullYear(), sun.getMonth() + 1, sun.getDate())
    return mk(`week:${s}`, `${name}（${s} ~ ${e}）`, s, e, m[0])
  }

  /* ── 今天 / 昨天 / 前天 ── */
  m = q.match(/(今天|今日|昨天|昨日|前天)/)
  if (m) {
    const back = m[1] === '今天' || m[1] === '今日' ? 0 : m[1] === '前天' ? 2 : 1
    const d0 = new Date(Y, M - 1, D - back)
    const s = ymd(d0.getFullYear(), d0.getMonth() + 1, d0.getDate())
    const name = back === 0 ? '今天' : back === 1 ? '昨天' : '前天'
    return mk(`day:${s}`, `${name}（${s}）`, s, s, m[0])
  }

  /* ── 本学期 / 这学期 / 上学期 / 下学期 ── */
  m = q.match(/(上|本|这|下)(?:个)?学期/)
  if (m) {
    // 学期编号：一学年两个，「秋季学期 A(ay) = 9/1/ay ~ 1/31/(ay+1)」在前、
    // 「春季学期 B(ay) = 2/1/(ay+1) ~ 8/31/(ay+1)」在后。
    // 把第 n 个学期编成序号 k，上/下个学期就只是 k∓1，不用再分支讨论
    // "现在是几月、该往哪边跨年"—— 那种分支正是这类代码最容易写错的地方。
    const rangeOfK = (/** @type {any} */ k) => {
      if (k % 2 === 0) {
        const ay = k / 2
        return { key: `term:${ay}A`, label: `${ay} 年秋季学期`, start: ymd(ay, 9, 1), end: ymd(ay + 1, 1, 31) }
      }
      const ay = (k - 1) / 2
      return { key: `term:${ay}B`, label: `${ay + 1} 年春季学期`, start: ymd(ay + 1, 2, 1), end: ymd(ay + 1, 8, 31) }
    }
    // 当前处在哪个学期：9 月–次年 1 月在秋季学期，2–8 月在春季学期
    const nowK = M >= 9 ? 2 * Y : M === 1 ? 2 * (Y - 1) : 2 * (Y - 1) + 1
    const delta = m[1] === '上' ? -1 : m[1] === '下' ? 1 : 0
    const r = rangeOfK(nowK + delta)
    const name = delta === 0 ? '本学期' : delta < 0 ? '上学期' : '下学期'
    return mk(r.key, `${name} · ${r.label}（${r.start} ~ ${r.end}）`, r.start, r.end, m[0])
  }

  /* ── 上半年 / 下半年 ── */
  m = q.match(/(上|下)半年/)
  if (m) {
    const first = m[1] === '上'
    const s = first ? ymd(Y, 1, 1) : ymd(Y, 7, 1)
    const e = first ? ymd(Y, 6, 30) : ymd(Y, 12, 31)
    return mk(`half:${Y}${first ? 'H1' : 'H2'}`, `${Y} 年${m[1]}半年（${s} ~ ${e}）`, s, e, m[0])
  }

  /* ── 光说月份：「九月」「九月份」「9月」── */
  m = q.match(/([一二三四五六七八九十]{1,3}|\d{1,2})\s*月份?(?!\d)/)
  if (m) {
    const mm = /^\d+$/.test(m[1]) ? Number(m[1]) : cnNum(m[1])
    // 中文数字里不含 0，'〇' 也没登记，所以 cnNum 返回 null 时就是不认识，别当数字用
    if (mm && mm >= 1 && mm <= 12) {
      const y = mm > M ? Y - 1 : Y          // 还没到 → 指去年那个月（见函数头注释）
      const r = monthRange(y, mm)
      const suffix = mm > M ? '（去年）' : ''
      return mk(`month:${y}-${pad(mm)}`, `${y} 年 ${mm} 月${suffix}（${r.start} ~ ${r.end}）`, r.start, r.end, m[0])
    }
  }

  return null
}

/**
 * 从问句里抽出**所有**能确定的班级，按在问句里出现的顺序。
 *
 * 为什么要"所有"而不只是第一个：对比类问法（「24安全1班和24材料1班的成绩哪个好」）
 * 要的是**两个**。只抽一个的话，那种问法会被答成"某一个班的成绩"——
 * 用户明明在比较，收到的却是单侧数字，而且看不出少了一半。
 *
 * 两种说法都能认，规则与 `extractClassFilter` 完全一致（区别只在这里返回全部）：
 *   · **全名**（`24安全1班`）—— 在册班级名原样出现，唯一
 *   · **简称**（`安全1班`）—— 只有当它是**恰好一个**在册班级的后缀时才算
 *
 * **重叠要剔掉**：`24安全1班` 里本身就含有唯一的后缀 `安全1班`，
 * 两个都会命中，不去重的话一个班级会被数成两个 —— 于是「一班和二班对比」
 * 变成"一班和自己对比"。做法是：候选按出现位置从左到右、同位置长的优先，
 * 与已接受的区间重叠的一律丢弃。
 *
 * @returns {Array<{value:string, raw:string, index:number}>}
 */
/**
 * @param {any} question
 * @param {any[]} students
 */
export function classTokens(question, students = []) {
  const q = String(question || '')
  if (!q) return []
  const classes = [...new Set((students || []).map(s => s && s.class).filter(Boolean))]
  if (!classes.length) return []

  // 候选：全名（长的优先，免得「24安全1班」被自己的短后缀先截走）
  const cands = []
  for (const c of [...classes].sort((a, b) => b.length - a.length)) {
    let from = 0
    for (;;) {
      const i = q.indexOf(c, from)
      if (i < 0) break
      cands.push({ value: c, raw: c, index: i, len: c.length })
      from = i + 1
    }
  }

  // 候选：简称 —— 在册班级的所有"去头"后缀，只留**唯一**的那些
  const uniqueSuffix = new Set()
  for (const c of classes) {
    for (let i = 1; i < c.length; i++) {
      const suf = c.slice(i)
      if (suf.length < 2 || !suf.endsWith('班')) continue
      if (classes.filter(x => x.endsWith(suf)).length === 1) uniqueSuffix.add(suf)
    }
  }
  for (const suf of uniqueSuffix) {
    let from = 0
    for (;;) {
      const i = q.indexOf(suf, from)
      if (i < 0) break
      cands.push({ value: classes.find(c => c.endsWith(suf)), raw: suf, index: i, len: suf.length })
      from = i + 1
    }
  }

  cands.sort((a, b) => (a.index - b.index) || (b.len - a.len))
  /** @type {any[]} */
  const taken = []
  /** @type {any[]} */
  const out = []
  const seen = new Set()
  for (const c of cands) {
    const end = c.index + c.len
    if (taken.some(t => c.index < t[1] && t[0] < end)) continue   // 与已接受的区间重叠
    if (seen.has(c.value)) continue                              // 同一个班说了两遍，只算一次
    taken.push([c.index, end])
    seen.add(c.value)
    out.push({ value: c.value, raw: c.raw, index: c.index })
  }
  return out
}

/**
 * 只说了一个**含糊**简称时的候选班级（「1班」同时对应 4 个班）。
 * 只有在 `classTokens` 一个都没抽出来时才有意义 —— 说清了就用不着问。
 *
 * @returns {{raw:string, options:string[]}|null}
 */
/**
 * @param {any} question
 * @param {any[]} students
 */
export function ambiguousClassToken(question, students = []) {
  const q = String(question || '')
  if (!q) return null
  const classes = [...new Set((students || []).map(s => s && s.class).filter(Boolean))]
  const map = new Map()
  for (const c of classes) {
    for (let i = 1; i < c.length; i++) {
      const suf = c.slice(i)
      if (suf.length < 2 || !suf.endsWith('班')) continue
      const hit = classes.filter(x => x.endsWith(suf))
      if (hit.length > 1 && !map.has(suf)) map.set(suf, hit)
    }
  }
  const amb = [...map.keys()].filter(s => q.includes(s)).sort((a, b) => b.length - a.length)
  return amb.length ? { raw: amb[0], options: map.get(amb[0]) } : null
}

/**
 * 从问句里抽班级（单个）。
 *
 * 为什么简称的可用性要逐一验证，而不是抽一个 `[数字]班` 出来直接用：
 * 本项目的班级是「24安全1班」「24材料1班」这种 `年级+专业+序号+班` 的写法，
 * 八个班里 `1班` 有四个、`2班` 有四个。光凭「1班」去匹配，正确答案是**四个班之一**，
 * 也就是 25% 的猜中率 —— 而猜错的那 75% 说出来一模一样像对的
 * （"24材料1班 共 30 人"位数正确、格式正确、只在班级名上错了）。
 * 所以：**唯一才用，不唯一就交回上层去问**，绝不猜。
 *
 * 实现上按"在册班级的所有后缀里，哪个唯一、且在问句里出现得最长"来取。
 * 顺序不能反过来（先正则截 `1班` 再判唯一）：那样「安全1班」会被截成 `1班`，
 * 判成不唯一 —— 明明说清楚了，反而答不出。
 *
 * 返回写成带可选字段的**单一形状**（这一版 TS 不对 JSDoc 联合做收窄，
 * 调用方 `cls.value` 会报「另一支没有 value」）：
 * 认出来了给 value、有歧义给 ambiguous，两者必有其一（都没有就返回 null）。
 *
 * @returns {{value?:string, ambiguous?:string[], raw?:string}|null}
 */
/**
 * @param {any} question
 * @param {any[]} students
 */
export function extractClassFilter(question, students = []) {
  const tokens = classTokens(question, students)
  if (tokens.length) return { value: tokens[0].value, raw: tokens[0].raw }
  const amb = ambiguousClassToken(question, students)
  return amb ? { ambiguous: amb.options, raw: amb.raw } : null
}

/** 性别筛选。只认「男生/女生」这种明确说法，不收单独的「男」「女」（会误伤「男女比例」这类问法） */
/** @param {any} question */
export function extractGender(question) {
  const q = String(question || '')
  if (/男生|男同学/.test(q)) return { value: '男', raw: '男生' }
  if (/女生|女同学/.test(q)) return { value: '女', raw: '女生' }
  return null
}

/* ─────────────────────── 学生档案属性筛选（籍贯/民族/政治面貌/宿舍/关注/贫困/职务） ─────────────────────── */

/**
 * 民族词表 = `constants/dict.js` 的 ETHNICITIES（56 个）。
 *
 * 这里原先**又抄了一份**，只抄了 33 个 —— 那 23 个被漏掉的民族（门巴族、
 * 珞巴族、基诺族……）会有一个说不通的现象：档案里选得出来、按民族筛得出来，
 * 但对 AI 说「珞巴族的学生」它认不出。数据里的民族值本来也会并入词表，
 * 所以只有"库里还没有这个人"时才露馅 —— 恰恰是最需要它去找人的时候。
 * 现在直接引用字典那一份，字典加一个民族，AI 同时就认得（tests/enums.test.js
 * 会盯着常量出处，这份抄本不许回来）。
 */
const NATION_WORDS = ETHNICITIES

/** 政治面貌固定词。注意「入党积极分子/发展对象」刻意不进这张表 —— 那是党团发展阶段，归 party 域 */
const POLITIC_WORDS = ['中共预备党员','预备党员','中共党员','共青团员','群众','党员','团员']

/** 班委职务固定词 */
const ROLE_WORDS = ['班长','团支书','副班长','副团支书','学习委员','生活委员','心理委员','组织委员','宣传委员','体育委员','文艺委员','宿舍长','班委','班干部']

/**
 * 从学生档案里收集可筛的属性词（数据驱动：词表跟着数据走，新录入一个民族/籍贯
 * 就自动能筛，不需要改代码）。只收短词（≥2 字），避免「汉族」拆成「汉」这种单字误伤。
 *
 * @returns {{places:Set<string>, nations:Set<string>, politics:Set<string>, dorms:Set<string>}}
 */
/** @param {any[]} students */
function collectStudentAttrVocab(students = []) {
  const places = new Set()
  const nations = new Set()
  const politics = new Set()
  const dorms = new Set()
  for (const s of students) {
    if (!s) continue
    const hp = String(s.hometown || s.nativePlace || '')
    if (hp && hp.length >= 2) {
      places.add(hp)
      // 「云南·昆明」拆成「云南」「昆明」两个地名词，都算可筛
      for (const part of hp.split(/[·、,，\s]+/)) {
        if (!part || part.length < 2) continue
        places.add(part)
        // 真实数据里省/市带后缀（云南省·曲靖市），口语会问「云南籍」「曲靖的」——
        // 去掉 省/市/自治区 后缀再存一份，让「云南籍的女生」能命中「云南省」
        const bare = part.replace(/(?:省|市|壮族自治区|回族自治区|维吾尔自治区|自治区)$/, '')
        if (bare !== part && bare.length >= 2) places.add(bare)
      }
    }
    const na = String(s.nation || '')
    if (na && na.length >= 2) nations.add(na)
    const po = String(s.politicalStatus || '')
    if (po && po.length >= 2) politics.add(po)
    const db = String(s.dormBuilding || '')
    if (db && db.length >= 2) dorms.add(db)
  }
  return { places, nations, politics, dorms }
}

/** 问句里某个值前是不是带否定（不是/非/除了/排除…）—— 取该值前 3 个字符判断 */
/**
 * @param {any} question
 * @param {any} value
 */
export function negated(question, value) {
  const q = String(question || '')
  const idx = q.indexOf(String(value || ''))
  if (idx < 0) return false
  // 「不住2号楼」里的否定是"不+住"，取不到固定词结尾 —— 放宽到前 3 个字符
  // 里出现否定字（不/非/未/除了…）就算。误伤面小：只有属性值紧跟其后才查。
  return /(?:不是|并非|非|除了|除开|排除|不包括|没有|未|不)/.test(q.slice(Math.max(0, idx - 3), idx))
}

/** 问句里命中的**最长**词（词表里多个词都可能出现时取最长的那个，更具体） */
/**
 * @param {any} question
 * @param {any[]} words
 */
function longestHit(question, words) {
  let best = ''
  for (const w of words) {
    if (w.length > best.length && question.includes(w)) best = w
  }
  return best || null
}

/**
 * 从问句里抽**学生档案属性**筛选条件（籍贯 / 民族 / 政治面貌 / 宿舍 / 关注等级 / 贫困等级 / 班委职务）。
 *
 * 与班级/性别/时间同一套约定：**只认真正有把握的说法**，抽不出来就返回 null；
 * 抽出来的每一项都能回显（describeFilters 里能看到"按哪个词理解"）。
 *
 * @param {string} question
 * @param {Array<any>} [students] 在册学生（用于收集可筛的属性词表）
 * @returns {{nativePlace?:string, nation?:string, political?:string, dorm?:string,
 *            focusLevel?:{value?:string, any?:boolean},
 *            poverty?:{value?:string, any?:boolean}, role?:string, raw:string[]}|null}
 */
export function extractStudentFilters(question, students = []) {
  const q = String(question || '')
  if (!q) return null
  const vocab = collectStudentAttrVocab(students)
  const raw = []
  /** @type {Record<string, any>} */
  const out = {}

  // ── 籍贯：数据里的地名（如「云南」「昆明」「云南·昆明」）──
  const place = longestHit(q, [...vocab.places])
  if (place) { out.nativePlace = place; raw.push(place) }

  // ── 民族：数据值 + 常见民族词 ──
  const nation = longestHit(q, [...vocab.nations, ...NATION_WORDS])
  if (nation) { out.nation = nation; raw.push(nation) }

  // ── 政治面貌：数据值 + 固定词 ──
  const politic = longestHit(q, [...vocab.politics, ...POLITIC_WORDS])
  if (politic) { out.political = politic; raw.push(politic) }

  // ── 宿舍：楼栋（2号楼/2栋）或明确说「住 301」的房间号 ──
  let dorm = null
  const bld = q.match(/(\d+)\s*[号楼栋]|(?:第)([\d一二三四五六七八九十]+)\s*号楼/)
  if (bld) {
    const n = bld[1] || bld[2]
    dorm = `${n}号楼`
  } else {
    const rm = q.match(/(?:住|在)\s*(?:宿舍)?\s*([0-9]{3})/)
    if (rm) dorm = rm[1]
  }
  if (dorm) { out.dorm = dorm; raw.push(dorm) }

  // ── 关注等级：L1/L2/L3 或「一级/二级/三级关注」；只说「重点/重点关注」= 任一非 L0 ──
  const lv = q.match(/(?:^|[^a-zA-Z])(L[1-3])(?:$|[^a-zA-Z0-9])/)
  if (lv) {
    out.focusLevel = { value: lv[1].toUpperCase() }
    raw.push(lv[1])
  } else {
    const cn = q.match(/([一二三])级(?:关注|预警|重点|帮扶)/)
    if (cn) {
      out.focusLevel = { value: 'L' + ('一二三'.indexOf(cn[1]) + 1) }
      raw.push(`${cn[1]}级`)
    }
  }

  // ── 贫困等级：A/B/C 类或文字等级；只说「贫困/困难」= 有贫困认定记录即可 ──
  const pv = q.match(/([ABC])类?(?:助学金|贫困|困难|认定)/)
  if (pv) {
    out.poverty = { value: pv[1] }
    raw.push(`${pv[1]}类`)
  } else {
    // 「困难生/贫困生」口语词刻意不在这里 —— 那是 finance 域（家庭困难学生列表）的活
    const pw = longestHit(q, ['特别困难', '一般困难', '重点保障', '低保', '建档立卡'])
    if (pw) { out.poverty = { value: pw }; raw.push(pw) }
  }

  // ── 班委职务 ──
  const role = longestHit(q, ROLE_WORDS)
  if (role) { out.role = role; raw.push(role) }

  if (!Object.keys(out).length) return null
  return { ...out, raw }
}

/** @param {any} f */
export function hasAnyStudentFilter(f) {
  const stu = f && f.student
  if (!stu) return false
  return ['nativePlace', 'nation', 'political', 'dorm', 'focusLevel', 'poverty', 'role']
    .some(k => stu[k] !== undefined && stu[k] !== null)
}

/**
 * 一条学生档案是否满足筛选条件（含学生属性 / 班级 / 性别）。
 *
 * 关注等级、贫困等级、班委职务都**不在学生档案本身上**，要拿 `studentName` 去
 * focus / finance / org 集合里查 —— 查不到记录一律不匹配（筛选是缩小范围的动作，
 * 把"没登记过的人"放进来等于把范围放大回全量）。
 *
 * @param {any} s 学生档案记录
 * @param {any} filters extractQueryFilters 的产物
 * @param {any} [store] 含 focus/finance/org 集合，用于按姓名查等级/职务
 */
export function studentMatches(s, filters, store = {}) {
  if (!s) return false
  const f = filters || {}
  const ng = (/** @type {any} */ k) => !!(f.negations && f.negations[k])
  if (f.class) {
    const hit = String(s.class || '') === String(f.class)
    if (hit === ng('class')) return false
  }
  if (f.gender) {
    const hit = String(s.gender || '') === String(f.gender)
    if (hit === ng('gender')) return false
  }
  const stu = f.student
  if (!stu) return true

  if (stu.nativePlace) {
    const hit = String(s.hometown || s.nativePlace || '').includes(stu.nativePlace)
    if (hit === ng('nativePlace')) return false
  }
  if (stu.nation) {
    const hit = String(s.nation || '').includes(stu.nation)
    if (hit === ng('nation')) return false
  }
  if (stu.political) {
    const hit = String(s.politicalStatus || '').includes(stu.political)
    if (hit === ng('political')) return false
  }
  if (stu.dorm) {
    const hit = (String(s.dormBuilding || '') + String(s.dormRoom || '')).includes(stu.dorm)
    if (hit === ng('dorm')) return false
  }
  if (stu.focusLevel) {
    const rec = (store.focus || []).find((/** @type {any} */ r) => r && r.studentName === s.name && r.level)
    if (!rec) return false
    if (stu.focusLevel.value && !String(rec.level).toUpperCase().includes(stu.focusLevel.value)) return false
  }
  if (stu.poverty) {
    const rec = (store.finance || []).find((/** @type {any} */ r) => r && r.studentName === s.name && (r.level || r.status))
    if (!rec) return false
    if (stu.poverty.value && !String(rec.level || rec.status || '').includes(stu.poverty.value)) return false
  }
  if (stu.role) {
    const rec = (store.org || []).find((/** @type {any} */ r) => r && r.studentName === s.name && r.role)
    if (!rec) return false
    if (!String(rec.role).includes(stu.role)) return false
  }
  return true
}


/**
 * 汇总：一次把三类筛选都抽出来。
 *
 * @param {string} question
 * @param {{students?:Array<any>, now?:Date}} [ctx]
 * @returns {any}
 *   四个字段各自可能为 null。`raw` 是命中的原话，用于回显时说明"是按哪个词理解的"。
 */
export function extractQueryFilters(question, ctx = {}) {
  const range = parseTimeRange(question, ctx.now)
  const cls = extractClassFilter(question, ctx.students || [])
  const gender = extractGender(question)
  const student = extractStudentFilters(question, ctx.students || [])
  /** @type {Record<string, any>} */
  const out = {
    range,
    class: cls && cls.value ? cls.value : null,
    gender: gender ? gender.value : null,
    student,
    ambiguousClass: cls && cls.ambiguous ? { raw: cls.raw, options: cls.ambiguous } : null,
    negations: null,
    raw: []
  }
  // 否定条件：「不是云南籍的女生」「非计算机1班的学生」→ 反向筛。
  // 只在**抽到了值**时才记否定，否则"没抽到"与"反向抽到"分不清。
  /** @type {Record<string, any>} */
  const negations = {}
  if (cls && cls.value && negated(question, cls.raw)) negations.class = true
  if (gender && negated(question, gender.raw)) negations.gender = true
  if (student) {
    for (const k of ['nativePlace', 'nation', 'political', 'dorm']) {
      if ((/** @type {any} */ (student))[k] && negated(question, (/** @type {any} */ (student))[k])) negations[k] = true
    }
  }
  if (Object.keys(negations).length) out.negations = negations
  if (range) out.raw.push(range.raw)
  if (cls) out.raw.push(cls.raw)
  if (gender) out.raw.push(gender.raw)
  if (student) out.raw.push(...student.raw)
  return out
}

/** @param {any} f */
export function hasAnyFilter(f) {
  return !!(f && (f.range || f.class || f.gender || f.status || hasAnyStudentFilter(f)))
}

/**
 * 把条件写成人话，用于**回显**（回答的第一行）。
 *
 * 回显是这一层的一半价值：用户说"九月份"，看到的必须是
 * "2026-09-01 ~ 2026-09-30"，否则他没法判断 AI 是不是听成了别的月份。
 */
/** @param {any} f */
export function describeFilters(f) {
  if (!f) return ''
  const parts = []
  const ng = (/** @type {any} */ k) => (f.negations && f.negations[k] ? '非' : '')
  if (f.class) parts.push(`班级 ${ng('class')}${f.class}`)
  if (f.gender) parts.push(`性别 ${ng('gender')}${f.gender}`)
  if (f.status && f.status.label) parts.push(`状态 ${f.status.label}`)
  const stu = f.student
  if (stu) {
    if (stu.nativePlace) parts.push(`籍贯 ${ng('nativePlace')}${stu.nativePlace}`)
    if (stu.nation) parts.push(`民族 ${ng('nation')}${stu.nation}`)
    if (stu.political) parts.push(`政治面貌 ${ng('political')}${stu.political}`)
    if (stu.dorm) parts.push(`宿舍 ${ng('dorm')}${stu.dorm}`)
    if (stu.focusLevel) parts.push(stu.focusLevel.value ? `关注等级 ${stu.focusLevel.value}` : '重点关注')
    if (stu.poverty) parts.push(stu.poverty.value ? `贫困等级 ${stu.poverty.value}` : '贫困认定')
    if (stu.role) parts.push(`职务 ${stu.role}`)
  }
  if (f.range) parts.push(f.range.label)
  return parts.join(' · ')
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}/

/**
 * 某条记录的日期值落不落在范围内。
 *
 * 取日期串的**前 10 位**再比字符串：记录里偶尔会带时间（导入的表格常见），
 * 直接比整串会让 `2026-09-30T23:00` 这种落在 9 月最后一天的记录被判到 10 月去。
 * 日期比不出来（空值、乱格式）一律算**不匹配** —— 筛选是缩小范围的动作，
 * 把读不懂的日期放进来就等于把范围放大了，用户看到的是"筛了跟没筛一样"。
 */
/**
 * @param {any} value
 * @param {any} range
 */
export function inRange(value, range) {
  if (!range) return true
  const s = String(value || '')
  if (!DATE_RE.test(s)) return false
  const d = s.slice(0, 10)
  return d >= range.start && d <= range.end
}

/* ─────────────────────── 记录 → 学生属性（班级 / 性别） ─────────────────────── */

/**
 * 姓名 → `{name, class, gender}` 的查表函数。
 *
 * **规则与 `appStore.studentNameIndex` 逐条相同**：在读生优先、同名先到先得、
 * 查不到返回 null（不是空对象）。
 *
 * 一样的规则为什么在这里又写一遍：`build*` 函数拿到的是**纯数据 store**
 * （单测里就是一个普通对象，没有 Pinia 的方法），所以这一层不能调 `store.classOf`。
 * 但两条路的**结果必须一样** —— 页面上写着"张三 · 24安全1班"、AI 筛"24安全1班"时
 * 漏掉张三，用户没有任何办法看出哪个是对的。
 * 所以这里不做任何"更聪明"的处理（比如重名时取交集、或按 id 去重）：
 * 一旦比 store 那边多一层判断，两边就会开始分叉。
 *
 * @param {{students?:Array<any>, alumni?:Array<any>}} storeLike
 */
export function studentLookup(storeLike) {
  const map = new Map()
  const src = storeLike || {}
  for (const s of src.students || []) if (s && s.name && !map.has(s.name)) map.set(String(s.name), s)
  for (const s of src.alumni || []) if (s && s.name && !map.has(String(s.name))) map.set(String(s.name), s)
  return (/** @type {any} */ name) => {
    const k = String(name || '')
    return k && map.has(k) ? map.get(k) : null
  }
}

/** 从原话里抽"状态/等级"条件（1b）。
 *
 * 词表是全域合并的一张表（answerFilters.js 的 STATUS_WORDS）：同一句话只可能想要
 * 一种状态，抽到哪个域由各域能力表（FILTER_SPECS.dims）裁 —— 域不认识就说
 * "没用上"，不会静默忽略。
 *
 * 取**最长命中**：'国家奖学金' 要胜过 '国家级'，'已解除' 胜过 '解除'。
 *
 * @param {string} question 用户原话
 * @param {Object<string,string>} words 口语词 → 语义值
 * @returns {{value:string,label:string}|null}
 */
export function extractStatusFilter(question, words) {
  const q = String(question || '')
  if (!q || !words) return null
  let value = null
  let label = ''
  for (const [word, v] of Object.entries(words)) {
    if (word.length > label.length && q.includes(word)) {
      // 词后紧跟"率"的是统计口径问法（不及格率 / 缺勤率），不是筛条件 ——
      // 「三班不及格率」问的是分母含全部成绩的比例，一旦当成筛条件就变成 100%
      const at = q.indexOf(word)
      if (q[at + word.length] === '率') continue
      label = word
      value = v
    }
  }
  return value ? { value, label } : null
}

/**
 * 一条记录是否满足筛条件.
 *
 * @param {any} row 记录
 * @param {{class?:string, gender?:string, range?:Object, status?:{value?:string},
 *   negations?:Record<string, boolean>}} filters **只应包含该域支持的维度**
 *   —— 哪些域支持哪些维度是"策略"，由调用方按能力表裁好再传进来（见
 *   answerFilters.js 的 FILTER_SPECS）。这里只做"能不能匹配"的机械判断。
 * @param {any} spec 该域的字段位置。statusMatch 是各域自己的状态/等级判定
 *   （answerFilters.js 的 FILTER_SPECS 里给），语义值由 STATUS_WORDS 词表给出。
 * @param {any} lookup studentLookup 的结果
 * @param {any} ctx
 *
 * ── 判不出来的记录一律**不匹配** ──
 * 筛选是把范围**缩小**的动作。遇到读不懂的值就放行，等于把范围放大回全量，
 * 用户看到的是"加了条件但数没变"，比报错更难发现。这与 `inRange` 里
 * "日期读不出来就算不匹配"是同一条约定。
 */
export function rowMatches(row, filters, spec, lookup, ctx) {
  if (!filters) return true
  const r = row || {}
  const sp = spec || {}
  const needStudent = !!(filters.class || filters.gender)
  const stu = needStudent && sp.nameField ? (lookup || (() => null))(r[sp.nameField]) : null

  const ng = (/** @type {any} */ k) => !!(filters.negations && filters.negations[k])
  if (filters.class) {
    // 记录自带班级字段的（例：班会记录有 class）优先用记录自己的，
    // 否则去学生档案里查。两者都没有 → 不匹配。
    const cls = sp.classField && r[sp.classField] ? String(r[sp.classField]) : (stu && stu.class) || ''
    const hit = cls === filters.class
    if (hit === ng('class')) return false
  }
  if (filters.gender) {
    const g = (stu && stu.gender) || ''
    const hit = g === filters.gender
    if (hit === ng('gender')) return false
  }
  if (filters.range) {
    if (!sp.dateField) return false
    if (!inRange(r[sp.dateField], filters.range)) return false
  }
  if (filters.status) {
    // 状态/等级匹配交给各域 statusMatch（answerFilters.js FILTER_SPECS）：
    // 语义值由 STATUS_WORDS 词表给出，这里只做机械判断。ctx 传 now（逾期等相对今天的状态要用）
    const sm = sp.statusMatch
    if (!sm || !sm(r, filters.status.value, ctx)) return false
  }
  return true
}

/**
 * 按条件筛一批记录（`rowMatches` 的数组版）。
 * 条件为空时**原样返回同一个数组引用**，不做无谓的复制。
 */
/**
 * @param {any} rows
 * @param {any} filters
 * @param {any} spec
 * @param {any} lookup
 * @param {any} ctx
 */
export function applyRowFilters(rows, filters, spec, lookup, ctx) {
  const list = Array.isArray(rows) ? rows : []
  if (!filters) return list
  return list.filter(r => rowMatches(r, filters, spec, lookup, ctx))
}
