/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 查询原语（确定性层的地基）
 *
 * 七个原语：filterBy / groupBy / topN / compare / joinStudent / trend / queryByStudent，
 * 外加三个纯数值小工具（sumBy / avgBy / rate）——它们是前七个的实现材料，
 * 也直接给意图用。全部是**纯函数**：不 import store、不读全局、不改入参。
 *
 * ── 为什么要这一层 ────────────────────────────────────────────────
 * 原先每个意图都手写一遍"遍历 + 累加 + 除 + 取前 N"，11 个意图 11 套写法。
 * 加一类新问题要重抄 40 行，于是覆盖面撑不开；更糟的是**每种写法各有一套
 * 边界处理**（除以零、空集合、字段缺失），同一类问题换个意图问就可能得到
 * 不同的口径。原语把这三种边界**一次性处理掉**，意图层只表达业务。
 *
 * ── 三条硬约定 ────────────────────────────────────────────────────
 * 1. **算不出来就返回 null，绝不返回 NaN / Infinity**。0 条记录算平均分是
 *    "没有数据"，不是 NaN，更不是 1.87e+98（那个荒唐数字就是这么来的）。
 *    调用方拿到 null 才可能如实说"算不出来"。
 * 2. **key 既能传字段名也能传取数函数**。视图里的私有 computed 取不到，
 *    但字段常常是嵌套的（`s.student.name`），函数形态让调用方自己决定。
 * 3. **输出顺序确定**。分组按 key 升序，排名按值排序且同值时保持原序 ——
 *    否则同样的数据每次跑出不同顺序，界面看着像在抽风，测试也没法断言。
 *
 * ── 与视图口径的关系 ──────────────────────────────────────────────
 * 这里**不定义任何业务口径**（及格线是 0.6 还是 0.7、分母含不含未填满分）。
 * 口径在 `answerBuilders.js` 的各意图 builder 里，且有 `schema.js` 登记。原语只做搬运和聚合，
 * 一旦把口径塞进来，它就会变成第二个口径来源 —— 那正是要消除的东西。
 */

/* ────────────────────────────── 取数 ────────────────────────────── */

/**
 * 把字段名 / 取数函数统一成取数函数。
 * 支持 'a'、'a.b' 这种路径串 —— 学生姓名在多数集合里是 `studentName`，
 * 但在跨表关联后可能是 `student.name`，写法统一就不必到处写箭头函数。
 */
/** @param {any} key */
function accessor(key) {
  if (typeof key === 'function') return key
  if (typeof key === 'string' && key.includes('.')) {
    const parts = key.split('.')
    return (/** @type {any} */ x) => parts.reduce((/** @type {any} */ acc, /** @type {any} */ p) => (acc == null ? acc : acc[p]), x)
  }
  return (/** @type {any} */ x) => (x == null ? undefined : x[key])
}

/** 数值化：只有真正有限的 number 才算数（'88%' 这种字符串不当数字用） */
/** @param {any} v */
function num(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/* ────────────────────────────── 数值小工具 ────────────────────────────── */

/** 求和；没有可用的数就返回 null（空集合的和是"没有"，不是 0 —— 0 会被当成"合计为零"）
 * @param {any} collection
 * @param {any} key
 */
export function sumBy(collection, key) {
  const get = accessor(key)
  let sum = 0
  let n = 0
  for (const item of collection || []) {
    const v = num(get(item))
    if (v === null) continue
    sum += v
    n++
  }
  return n ? sum : null
}

/** 平均；**没有可用的数就返回 null**（见文件头第 1 条约定）
 * @param {any} collection
 * @param {any} key
 */
export function avgBy(collection, key) {
  const get = accessor(key)
  let sum = 0
  let n = 0
  for (const item of collection || []) {
    const v = num(get(item))
    if (v === null) continue
    sum += v
    n++
  }
  return n ? sum / n : null
}

/**
 * 占比，返回**百分数**（0~100）而不是小数。
 * 分母为 0 或非法时返回 null —— "0/0" 是"没有数据"，返回 0% 会被念成"完成率为零"。
 * @param {any} part
 * @param {any} whole
 */
export function rate(part, whole) {
  const p = num(part)
  const w = num(whole)
  if (p === null || w === null || w === 0) return null
  return p / w * 100
}

/* ────────────────────────────── 六个原语 ────────────────────────────── */

/** 筛选。predicate 收到 (item, index)。
 * @param {any} collection
 * @param {any} predicate
 */
export function filterBy(collection, predicate) {
  if (typeof predicate !== 'function') return [...(collection || [])]
  return (collection || []).filter(predicate)
}

/**
 * 分组计数。返回 `[{ key, items, value }]`，按 key 升序。
 *
 * @param {any[]} collection
 * @param {string|Function} key 分组依据；取不到值时归入 `（未填）` 而不是丢掉 ——
 *   丢掉会让各组之和小于总数，"还有 3 条去哪了"是排查起来最费劲的一类问题
 * @param {Function} [agg] 聚合函数，收到 (items, key)；默认取条数
 */
export function groupBy(collection, key, agg) {
  const get = accessor(key)
  const buckets = new Map()
  for (const item of collection || []) {
    let k = get(item)
    if (k === undefined || k === null || k === '') k = UNFILLED_KEY
    k = String(k)
    if (!buckets.has(k)) buckets.set(k, [])
    buckets.get(k).push(item)
  }
  const out = [...buckets.entries()].map(([k, items]) => ({
    key: k,
    items,
    value: typeof agg === 'function' ? agg(items, k) : items.length
  }))
  out.sort((a, b) => compareGroupKeys(a.key, b.key))
  return out
}

/**
 * 分组键的排序（审计 U7）。
 *
 * ⚠️ 原先直接用 `<` / `>` 比字符串，那是**按 UTF-16 码位**排：`'10'` 排在 `'2'` 前面、
 * 中文键按码位排出来也不是人读的顺序。而这个顺序会**进 AI 回答**（"按班级分组：
 * 计算机10班 …… 计算机2班"），用户一眼就能看出不对，却只会觉得"AI 有点笨"。
 *
 * 两条规则，各管一类键：
 *   · 纯数字（`'2'` / `'10'`，含带小数）→ 按数值比 —— 年级、门次、序号都是这类；
 *   · 其余（中文班级名、学科名）→ `Intl.Collator('zh')`，这才是人看到的顺序
 *     （拼音序，数字按数值感知）。Collator 实例建一次复用：它构造不便宜。
 */
const zhCollator = new Intl.Collator('zh', { numeric: true, sensitivity: 'base' })

/** 「没填」那一桶的键名（分组时用它兜底，排序时它固定排最后） */
const UNFILLED_KEY = '（未填）'

/**
 * @param {any} a
 * @param {any} b
 */
function compareGroupKeys(a, b) {
  const ka = String(a)
  const kb = String(b)
  // 「未填」排在最后：它是"没有值"，不是字典里的第一个词 ——
  // 让 AI 的回答以"（未填）6 人"开头，读者会以为那就是最重要的一组
  if (ka === UNFILLED_KEY || kb === UNFILLED_KEY) {
    if (ka === kb) return 0
    return ka === UNFILLED_KEY ? 1 : -1
  }
  const na = Number(ka)
  const nb = Number(kb)
  const aNum = ka.trim() !== '' && Number.isFinite(na)
  const bNum = kb.trim() !== '' && Number.isFinite(nb)
  if (aNum && bNum && na !== nb) return na - nb
  return zhCollator.compare(ka, kb)
}

/**
 * 排名：按 key 取值排序后取前 n 条。
 *
 * @param {any[]} collection
 * @param {string|Function} key 参与排序的数值字段
 * @param {number} [n=5]
 * @param {'asc'|'desc'} [dir='desc'] desc = 从大到小（"最高的 5 人"）
 * @returns {Array<{ value: number, item: Object }>} 取不到数值的项**直接排除**
 *   （它们既不能算最高也不能算最低；混进去会挤掉真正该上榜的人）
 */
export function topN(collection, key, n = 5, dir = 'desc') {
  const get = accessor(key)
  const rows = []
  for (const item of collection || []) {
    const v = num(get(item))
    if (v === null) continue
    rows.push({ value: v, item })
  }
  // 同值时按原顺序 —— Array.prototype.sort 在 V8 上已稳定，这里显式说明依赖它
  rows.sort((a, b) => (dir === 'asc' ? a.value - b.value : b.value - a.value))
  return rows.slice(0, Math.max(0, n))
}

/**
 * 两数相比，用于环比与班级对比。
 *
 * @returns {{ a: number|null, b: number|null, abs: number|null, pct: number|null,
 *             dir: 'up'|'down'|'flat'|'na' } | null}
 *   两者都拿不到数值 → null（整个比较不成立）。
 *   只有一边拿不到 → `dir: 'na'`、abs/pct 均为 null。**不把缺失当作 0**：
 *   把"上月没有记录"算成 0 会得出"本月暴涨 100%"，那是编出来的结论。
 *   pct 是**百分数**；b 为 0 时 pct 为 null（"从 0 涨到 5"没有百分比可言，
 *   硬算成 Infinity% 会被念成"增长了无限倍"）。
 * @param {any} a
 * @param {any} b
 */
export function compare(a, b) {
  const x = num(a)
  const y = num(b)
  if (x === null && y === null) return null
  if (x === null || y === null) return { a: x, b: y, abs: null, pct: null, dir: 'na' }
  const abs = x - y
  return {
    a: x,
    b: y,
    abs,
    pct: y === 0 ? null : abs / y * 100,
    dir: abs > 0 ? 'up' : abs < 0 ? 'down' : 'flat'
  }
}

/**
 * 按学生关联：把集合里的记录挂到学生档案上。
 *
 * 两种关联键，**先 id 后姓名**：id 稳（改了名还能对上），姓名会重名也会改。
 * 只认姓名时若同一姓名对应多个学生，`student` 记为 null 并把 `ambiguous` 置真
 * —— 宁可不关联，也不能随便挑一个：挑错等于把 A 的记录算到 B 头上。
 *
 * @param {any[]} collection 记录集合
 * @param {any[]} students 学生档案
 * @param {string|Function} [ref] 取学生标识（id 或姓名）的方式；
 *   默认先看 `studentId` 再看 `studentName`
 * @returns {Array<{ item: any, student: any, ambiguous: boolean }>}
 */
export function joinStudent(collection, students, ref) {
  const byId = new Map()
  const byName = new Map()
  for (const s of students || []) {
    if (s && s.id) byId.set(String(s.id), s)
    const n = s && s.name
    if (n) {
      const list = byName.get(n) || []
      list.push(s)
      byName.set(n, list)
    }
  }

  return (collection || []).map((item) => {
    // 显式指定了关联字段就只用它（调用方知道自己的数据长什么样）；
    // 默认则先试 id 再试姓名。
    if (ref !== undefined && ref !== null) {
      const get = accessor(ref)
      const v = get(item)
      if (v === null || v === undefined || v === '') return { item, student: null, ambiguous: false }
      const hit = byId.get(String(v))
      if (hit) return { item, student: hit, ambiguous: false }
      const list = byName.get(v) || []
      if (list.length === 1) return { item, student: list[0], ambiguous: false }
      return { item, student: null, ambiguous: list.length > 1 }
    }

    const sid = item && item.studentId
    if (sid && byId.has(String(sid))) return { item, student: byId.get(String(sid)), ambiguous: false }
    const name = item && item.studentName
    if (!name) return { item, student: null, ambiguous: false }
    const list = byName.get(name) || []
    if (list.length === 1) return { item, student: list[0], ambiguous: false }
    return { item, student: null, ambiguous: list.length > 1 }
  })
}

/**
 * 按学生聚合：先把记录按学生分组、对每组套一个度量，再给出**人均口径**。
 *
 * ── 为什么单独立一个原语 ──────────────────────────────────────────
 * "把记录摊到人头上"这件事有两个消费者，而且它们必须给出同一个答案：
 *   · 排行榜（谁挂科最多）—— 分组 → 算度量 → 排序取前 N；
 *   · 人均问法（每人平均几门不及格）—— 分组 → 算度量 → **求和再除以人数**。
 * 两处各写一遍遍历，迟早会在"没署名的记录算谁的""一条记录都没有的学生算不算分母"
 * 上分叉 —— 而这两个问题的两个答案都**看起来很正常**：榜上少一个人、人均值差一小截，
 * 屏幕上没有任何一处能让人察觉。
 *
 * ── 分母是谁（这一层唯一真正难的地方）────────────────────────────
 * `count` 与 `avg` 的分母是**有可用记录的学生的数量**，不是"在册学生数"。
 * 这不是随便定的：一条记录都没有的学生，在这里根本无从取值（算成 0 就把
 * "没登记"说成了"没挂科"）。但两者相差多少必须是**用户看得见的** ——
 * 传了 `roster`（学生名册）就回报 `missing`，让调用方能把这句话说出来。
 * 不传就不报 —— 报一个自己都算不准的数比不报更坏。
 *
 * @param {any[]} collection 记录集合
 * @param {Object} [opts]
 * @param {string|Function} [opts.key='studentName'] 记录上的学生标识
 * @param {Function} [opts.metric] 对每个学生的记录算一个数 `(rows, name) => number|null`；
 *   默认取条数。**返回 null / 非有限数的人会被排除**（与 topN 同一条约定：
 *   算不出来的人既不能上榜也不能拉低人均）
 * @param {string} [opts.dir='desc'] 排序方向（'desc' 从多到少）
 * @param {number} [opts.limit] 只要前 N 个；不传就是全部
 * @param {any[]} [opts.roster] 学生名册（用于回报"有多少人没有任何记录"）
 * @param {Function} [opts.classOf] 取某个学生的班级，用于给榜上的名字带班级
 * @returns {{ rows: Array<{name:string, class:string|null, value:number, rows:any[]}>,
 *             count: number, total: number, avg: number|null,
 *             missing: number|null, rosterSize: number|null }}
 *   count = 参与统计的学生数（= rows 的长度，**不含**被 limit 截掉的）；
 *   total = 各人度量之和；avg = total / count（无人可用时 null）；
 *   missing = roster 里一条记录都没有的人数（没传 roster 时 null）
 */
export function queryByStudent(collection, opts = {}) {
  const { key = 'studentName', metric, dir = 'desc', limit = null, roster = null, classOf = null } = opts
  const rows = collection || []
  const agg = typeof metric === 'function' ? metric : (/** @type {any} */ items) => items.length
  const get = accessor(key)

  /** @type {any[]} */
  const per = []
  for (const item of rows) {
    const raw = get(item)
    if (raw === undefined || raw === null) continue // 没署名的记录不摊到任何人头上
    // 先 trim 再判空：全是空白的"姓名"（导表常见）不当一个人，
    // 否则它会占掉分母的一格，还排在榜上多出一行看不见名字的人。
    // 同一份数据里「张伟」和「张伟 」也必须合成一个人 —— 按原名当键就会分裂成两行。
    const k = String(raw).trim()
    if (!k) continue
    const hit = per.find(p => p.name === k)
    if (hit) hit.rows.push(item)
    else per.push({ name: k, class: null, value: 0, rows: [item] })
  }

  const scored = []
  for (const p of per) {
    const v = agg(p.rows, p.name)
    if (v === null || v === undefined || !Number.isFinite(v)) continue
    scored.push({ name: p.name, class: classOf ? (classOf(p.name) || null) : null, value: v, rows: p.rows })
  }
  // 同值时保持先到先得（不依赖中文排序规则，与 topN 一致）
  scored.sort((a, b) => (dir === 'asc' ? a.value - b.value : b.value - a.value))

  const count = scored.length
  const total = scored.reduce((acc, r) => acc + r.value, 0)
  const avg = count ? total / count : null

  let missing = null
  if (Array.isArray(roster)) {
    const seen = new Set(scored.map(r => r.name))
    // 与上面同一套 trim 规则，否则名册里「张伟 」会被判成"一条记录都没有"，
    // 于是分母说明里凭空多出一个没记录的人（而这个人其实是有的）
    missing = roster.filter(s => {
      const n = s && s.name ? String(s.name).trim() : ''
      return n && !seen.has(n)
    }).length
  }

  return {
    rows: limit === null ? scored : scored.slice(0, Math.max(0, limit)),
    count,
    total,
    avg,
    missing,
    rosterSize: Array.isArray(roster) ? roster.filter(s => s && String(s.name || '').trim()).length : null
  }
}

/**
 * 时间分桶计数：按日 / 周 / 月把记录装进连续的桶里。
 *
 * **空桶要保留**。手写实现最常见的错就是只统计有记录的桶，于是趋势图/趋势句里
 * 「上个月 0 次」这一段凭空消失，读起来像那个月根本不存在。
 *
 * @param {any[]} collection
 * @param {string|Function} dateKey 日期字段，取 'YYYY-MM-DD'
 * @param {Object} [opts]
 * @param {number} [opts.buckets=6] 返回几个桶（含当前桶，往前数）
 * @param {'day'|'week'|'month'} [opts.unit='month']
 * @param {Date|string} [opts.now] 参照时刻，默认今天（测试用）
 * @returns {Array<{ bucket: string, label: string, count: number, items: any[] }>} 由旧到新
 */
export function trend(collection, dateKey, opts = {}) {
  const { buckets = 6, unit = 'month' } = opts
  const get = accessor(dateKey)
  const base = opts.now ? new Date(opts.now) : new Date()
  const n = Math.max(1, buckets)

  // 桶键：日 'YYYY-MM-DD'、月 'YYYY-MM'、周取该周周一的日期
  const keyOf = (/** @type {any} */ d) => {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    if (unit === 'month') return `${y}-${m}`
    if (unit === 'week') {
      const day = new Date(y, d.getMonth(), d.getDate())
      const dow = (day.getDay() + 6) % 7 // 周一为一周之始
      day.setDate(day.getDate() - dow)
      return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
    }
    return `${y}-${m}-${String(d.getDate()).padStart(2, '0')}`
  }
  const step = (/** @type {any} */ d, /** @type {any} */ k) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
    // 按月加减一律从「1 号」起算：从 31 号做 setMonth 会溢出到下下个月
    // （3-31 减 1 月 = 3-03），导致分桶缺月、重复月、落在那两个月的记录被丢。
    if (unit === 'month') { x.setDate(1); x.setMonth(x.getMonth() + k) }
    else if (unit === 'week') x.setDate(x.getDate() + k * 7)
    else x.setDate(x.getDate() + k)
    return x
  }

  /** @type {any[]} */
  const slots = []
  for (let i = n - 1; i >= 0; i--) {
    const d = step(base, -i)
    slots.push({ bucket: keyOf(d), label: keyOf(d), count: 0, items: [] })
  }
  const index = new Map(slots.map((s, i) => [s.bucket, i]))

  for (const item of collection || []) {
    const raw = get(item)
    if (!raw) continue
    const d = raw instanceof Date ? raw : new Date(String(raw).slice(0, 10))
    if (Number.isNaN(d.getTime())) continue
    const i = index.get(keyOf(d))
    if (i === undefined) continue // 落在窗口之外的不计入（不是错误，只是不在这一屏）
    slots[i].count++
    slots[i].items.push(item)
  }
  return slots
}
