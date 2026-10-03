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

const pad = (n) => String(n).padStart(2, '0')
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`

/** 某年某月的天数（m 是 1–12） */
function daysInMonth(y, m) {
  return new Date(y, m, 0).getDate()
}

/** 整月范围（m 是 1–12） */
function monthRange(y, m) {
  return { start: ymd(y, m, 1), end: ymd(y, m, daysInMonth(y, m)) }
}

/** 把 Date 加减 n 个月，返回 {y, m}。用 Date 自身的月末回绕，避免手写进位 */
function shiftMonth(y, m, delta) {
  const d = new Date(y, m - 1 + delta, 1)
  return { y: d.getFullYear(), m: d.getMonth() + 1 }
}

const CN_DIGITS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

/** 中文数字转阿拉伯数字，只覆盖 1–12（月份够用） */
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

  const mk = (key, label, start, end, raw) => ({ key, label, start, end, raw })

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

  /* ── 今年 / 去年 / 明年 / 前年 ── */
  m = q.match(/(今年|本年|去年|上一年|明年|下一年|前年)/)
  if (m) {
    const delta = m[1] === '今年' || m[1] === '本年' ? 0
      : m[1] === '去年' || m[1] === '上一年' ? -1
        : m[1] === '前年' ? -2 : 1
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
  m = q.match(/(?:最近|近)\s*(\d+)\s*(天|日|周|个?月|星期)/)
  if (m) {
    const n = Number(m[1])
    if (n > 0) {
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
    const rangeOfK = (k) => {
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
 * 从问句里抽班级。
 *
 * 两种说法：
 *   · **全名**（`24安全1班`）—— 在册班级名原样出现，唯一，直接用
 *   · **简称**（`安全1班`、`电气2班`）—— 只有当它是**恰好一个**在册班级的后缀时才用。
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
 * @returns {{value:string,raw:string}|{ambiguous:string[],raw:string}|null}
 */
export function extractClassFilter(question, students = []) {
  const q = String(question || '')
  if (!q) return null
  const classes = [...new Set((students || []).map(s => s && s.class).filter(Boolean))]
  if (!classes.length) return null

  // ① 全名原样出现（长的优先，免得「24安全1班」被自己的短后缀先截走）
  const byLen = [...classes].sort((a, b) => b.length - a.length)
  for (const c of byLen) {
    if (q.includes(c)) return { value: c, raw: c }
  }

  // ② 简称：在册班级的所有"去头"后缀，只留**唯一**的那些
  const uniqueSuffix = new Set()
  const ambiguousSuffix = new Map()   // 后缀 → 命中的班级们（用于回话时说清是哪几个）
  for (const c of classes) {
    for (let i = 1; i < c.length; i++) {
      const suf = c.slice(i)
      if (suf.length < 2 || !suf.endsWith('班')) continue
      const hit = classes.filter(x => x.endsWith(suf))
      if (hit.length === 1) uniqueSuffix.add(suf)
      else if (!ambiguousSuffix.has(suf)) ambiguousSuffix.set(suf, hit)
    }
  }

  // 唯一后缀里取**在问句中出现的最长者**（「安全1班」优先于「全1班」）
  const present = [...uniqueSuffix].filter(s => q.includes(s)).sort((a, b) => b.length - a.length)
  if (present.length) return { value: classes.find(c => c.endsWith(present[0])), raw: present[0] }

  // ③ 只说了含糊的简称（「1班」）—— 交回上层去问，别猜
  const amb = [...ambiguousSuffix.keys()].filter(s => q.includes(s)).sort((a, b) => b.length - a.length)
  if (amb.length) return { ambiguous: ambiguousSuffix.get(amb[0]), raw: amb[0] }
  return null
}

/** 性别筛选。只认「男生/女生」这种明确说法，不收单独的「男」「女」（会误伤「男女比例」这类问法） */
export function extractGender(question) {
  const q = String(question || '')
  if (/男生|男同学/.test(q)) return { value: '男', raw: '男生' }
  if (/女生|女同学/.test(q)) return { value: '女', raw: '女生' }
  return null
}

/**
 * 汇总：一次把三类筛选都抽出来。
 *
 * @param {string} question
 * @param {{students?:Array, now?:Date}} [ctx]
 * @returns {{range, class, gender, ambiguousClass, raw:string[]}}
 *   四个字段各自可能为 null。`raw` 是命中的原话，用于回显时说明"是按哪个词理解的"。
 */
export function extractQueryFilters(question, ctx = {}) {
  const range = parseTimeRange(question, ctx.now)
  const cls = extractClassFilter(question, ctx.students || [])
  const gender = extractGender(question)
  const out = {
    range,
    class: cls && cls.value ? cls.value : null,
    gender: gender ? gender.value : null,
    ambiguousClass: cls && cls.ambiguous ? { raw: cls.raw, options: cls.ambiguous } : null,
    raw: []
  }
  if (range) out.raw.push(range.raw)
  if (cls) out.raw.push(cls.raw)
  if (gender) out.raw.push(gender.raw)
  return out
}

/** 有没有抽出任何可用条件（只有明确条件才算，含糊的班级不算） */
export function hasAnyFilter(f) {
  return !!(f && (f.range || f.class || f.gender))
}

/**
 * 把条件写成人话，用于**回显**（回答的第一行）。
 *
 * 回显是这一层的一半价值：用户说"九月份"，看到的必须是
 * "2026-09-01 ~ 2026-09-30"，否则他没法判断 AI 是不是听成了别的月份。
 */
export function describeFilters(f) {
  if (!f) return ''
  const parts = []
  if (f.class) parts.push(`班级 ${f.class}`)
  if (f.gender) parts.push(`性别 ${f.gender}`)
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
 * @param {{students?:Array, alumni?:Array}} storeLike
 */
export function studentLookup(storeLike) {
  const map = new Map()
  const src = storeLike || {}
  for (const s of src.students || []) if (s && s.name && !map.has(s.name)) map.set(String(s.name), s)
  for (const s of src.alumni || []) if (s && s.name && !map.has(String(s.name))) map.set(String(s.name), s)
  return (name) => {
    const k = String(name || '')
    return k && map.has(k) ? map.get(k) : null
  }
}

/**
 * 一条记录是否满足筛条件。
 *
 * @param {Object} row 记录
 * @param {{class?:string, gender?:string, range?:Object}} filters **只应包含该域支持的维度**
 *   —— 哪些域支持哪些维度是"策略"，由调用方按能力表裁好再传进来（见 answer.js
 *   的 FILTER_SPECS）。这里只做"能不能匹配"的机械判断。
 * @param {{nameField?:string, classField?:string, dateField?:string}} spec 该域的字段位置
 * @param {(name:string)=>Object|null} lookup studentLookup 的结果
 *
 * ── 判不出来的记录一律**不匹配** ──
 * 筛选是把范围**缩小**的动作。遇到读不懂的值就放行，等于把范围放大回全量，
 * 用户看到的是"加了条件但数没变"，比报错更难发现。这与 `inRange` 里
 * "日期读不出来就算不匹配"是同一条约定。
 */
export function rowMatches(row, filters, spec, lookup) {
  if (!filters) return true
  const r = row || {}
  const sp = spec || {}
  const needStudent = !!(filters.class || filters.gender)
  const stu = needStudent && sp.nameField ? (lookup || (() => null))(r[sp.nameField]) : null

  if (filters.class) {
    // 记录自带班级字段的（例：班会记录有 class）优先用记录自己的，
    // 否则去学生档案里查。两者都没有 → 不匹配。
    const cls = sp.classField && r[sp.classField] ? String(r[sp.classField]) : (stu && stu.class) || ''
    if (cls !== filters.class) return false
  }
  if (filters.gender) {
    const g = (stu && stu.gender) || ''
    if (g !== filters.gender) return false
  }
  if (filters.range) {
    if (!sp.dateField) return false
    if (!inRange(r[sp.dateField], filters.range)) return false
  }
  return true
}

/**
 * 按条件筛一批记录（`rowMatches` 的数组版）。
 * 条件为空时**原样返回同一个数组引用**，不做无谓的复制。
 */
export function applyRowFilters(rows, filters, spec, lookup) {
  const list = Array.isArray(rows) ? rows : []
  if (!filters) return list
  return list.filter(r => rowMatches(r, filters, spec, lookup))
}
