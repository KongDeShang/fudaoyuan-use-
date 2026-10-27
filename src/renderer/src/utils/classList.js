/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 「我管的班级」—— 把班级从一根字符串变成一件事。
 *
 * 起因：用户带 **10 个班 / 300 名学生**，界面却是按「300 个学生摊平 + 筛选」
 * 设计的。班级不是实体，只是学生身上的 `class` 字段：
 *
 *   · `store.classList` 是实时去重后的 `.sort()` —— **字符串排序**，于是
 *     「计算机10班」排在「计算机2班」前面（'1' < '2'）；
 *   · 辅导员在设置里填的 `settings.classes` 全站只被侧边栏那一行摘要读过，
 *     既不能编辑也不能删；
 *   · 同一张班级卡片在 12 个页面各抄一份，圆角三套值、列宽两套、hover 两套。
 *
 * 这里给出三件事，别的模块都从这里取，不再各自算：
 *   ① `sortClasses`     —— 年级 → 专业 → **班号自然序**（修掉字符串排序）
 *   ② `managedClasses`  —— `settings.classes` ∪ 学生里出现过的班名，并标出
 *                          哪些是"登记过但还没人"、哪些是"有人但没登记"
 *   ③ `classStats`      —— 每班人数 / 男女 / 重点关注（**实时从学生算，不落库**）
 *
 * 为什么班级成员不落库：落库就有两份真相 —— 学生转班了、退学了，档案里那份
 * 不会自己跟着变。辅导员看到的班级人数必须是"此刻的真实人数"。
 * 班级**档案**（班主任 / 备注 / 标签）是配置，落在 `settings.classInfo`（见 D1）。
 */
import { isPsychCrisis } from './psych'
import { isRedWarn } from './warnhelp'

/** 查不到班级的学生 / 记录归到这一组（与 useGroupDrill 同一个串） */
export const UNKNOWN_CLASS = '未分班'

/**
 * 班名清单的**兼容读法**：新版是数组，旧版是一根逗号串（`"计科1班,计科2班"`）。
 * 侧边栏那份 `toArr` 是同一件事，但那边在组件里、别的模块取不到。
 * @param {any} v
 */
export function toClassNameList(v) {
  if (Array.isArray(v)) return v.map(x => String(x).trim()).filter(Boolean)
  if (!v) return []
  return String(v).split(/[,，、]/).map(x => x.trim()).filter(Boolean)
}

/**
 * 自然序比较：把连续数字当数字比，其余按拼音。
 *
 * 这条只做一件事：修掉 `'计算机10班' < '计算机2班'`。做法是把串切成
 * 「数字段 / 非数字段」交替的数组，逐段比；两边都是数字段时按数值比
 * （数值相同则短的在前，保证 `'01班'` 与 `'1班'` 的顺序是确定的而不是随机的）。
 *
 * 段类型不一致时（比如 `'1班'` 对 `'计算机1班'`）回落到 localeCompare ——
 * 这种对比在真实数据里不该出现，但**必须给一个确定的结果**：不稳定排序
 * 会让同一个列表每次刷新换个顺序。
 * @param {any} a
 * @param {any} b
 */
export function naturalCompare(a, b) {
  const seg = (/** @type {any} */ s) => String(s ?? '').match(/\d+|\D+/g) || []
  const A = seg(a)
  const B = seg(b)
  const n = Math.max(A.length, B.length)
  for (let i = 0; i < n; i++) {
    const x = A[i]
    const y = B[i]
    if (x === undefined) return -1   // 前缀短的在前（'计科1班' < '计科1班2组'）
    if (y === undefined) return 1
    const xn = /^\d/.test(x)
    const yn = /^\d/.test(y)
    if (xn && yn) {
      const d = Number(x) - Number(y)
      if (d) return d < 0 ? -1 : 1
      if (x.length !== y.length) return x.length - y.length
    } else {
      const c = x.localeCompare(y, 'zh')
      if (c) return c < 0 ? -1 : 1
    }
  }
  return 0
}

/**
 * 班级清单排序：自然序，**「未分班」永远垫底**。
 *
 * 未分班不是一个班，它是「学生表里 class 没填」的兜底分组。按拼音排它会
 * 插在中间（'未' 在 '计' 前面还是后面要看数据），混在十个真班中间很难看。
 * @param {any} list
 */
export function sortClasses(list) {
  return [...list].filter(Boolean).sort(classCompare)
}

/**
 * 两个**班名**的先后：自然序，「未分班」垫底。上面 `sortClasses` 用的就是它。
 * @param {any} a
 * @param {any} b
 */
export function classCompare(a, b) {
  const au = a === UNKNOWN_CLASS
  const bu = b === UNKNOWN_CLASS
  if (au !== bu) return au ? 1 : -1
  return naturalCompare(a, b)
}

/**
 * `groupCount` 的 `sort` 选项：按班名自然序、「未分班」垫底。
 *
 * 类卡片的分组排序此前一律是 `a.label.localeCompare(b.label)`，于是
 * 「计算机10班」排在「计算机2班」前面，而「未分班」按拼音插在十个真班中间。
 * 分组对象是 `{ key, label, count }`，按班名比 —— 取 key 优先（它是分组键，
 * label 只是显示文字）。
 * @param {any} a
 * @param {any} b
 */
export function classGroupSort(a, b) {
  return classCompare(a?.key ?? a?.label, b?.key ?? b?.label)
}

/**
 * 一名学生归到哪个班：**从姓名回查学生档案**，查不到才归「未分班」。
 *
 * 这段 `store.classOf(name) || '未分班'` 此前在九个页面里各写一遍，于是
 * 同一份数据在不同页面上可能落进不同的组（有的页面还顺手拿记录自带的
 * `className` 兜底，有的不拿）。口径只有一处：学生此刻归哪个班。
 * 与 `useGroupDrill` 的默认 `keyOf`、`warnClue` 的分班方式是同一个。
 * @param {any} store
 * @param {any} studentName
 */
export function classNameOf(store, studentName) {
  return store?.classOf?.(studentName) || UNKNOWN_CLASS
}

/**
 * 每个班的人数 / 男女 / 重点关注，**从学生实时算**。
 *
 * 返回 `Map<班名, { className, total, male, female, focus }>`。
 * 用 Map 不用普通对象：班名是任意的（可能是 `'2022'` 这种纯数字串），
 * 普通对象会把数字样式的键提前并按数值排序 —— 这里虽然不依赖顺序，
 * 但下一个调用点未必。
 *
 * 「重点关注」= 在 `store.focus` 里有记录，**或**在 `store.psych` 里属于危机。
 * 这正是 Students.vue 卡片上「重点 N 人」的口径（`getFocusLevel(s) || isCrisis(s)`），
 * 只是原来只在那一个页面算过。
 *
 * 用两张 Set 索引而不是每条学生扫一遍 focus/psych：300 名学生 × 几百条记录
 * 是几十万次比较，卡片每次重渲染都要重来。
 * @param {any} store
 */
export function classStats(store) {
  const focusIds = new Set()
  const focusNames = new Set()
  for (const f of store?.focus || []) {
    if (f.studentId) focusIds.add(f.studentId)
    if (f.studentName) focusNames.add(f.studentName)
  }
  for (const p of store?.psych || []) {
    if (!isPsychCrisis(p)) continue
    if (p.studentId) focusIds.add(p.studentId)
    if (p.studentName) focusNames.add(p.studentName)
  }

  const map = new Map()
  for (const s of store?.students || []) {
    const c = s?.class || UNKNOWN_CLASS
    let g = map.get(c)
    if (!g) {
      g = { className: c, total: 0, male: 0, female: 0, focus: 0 }
      map.set(c, g)
    }
    g.total++
    if (s.gender === '男') g.male++
    else if (s.gender === '女') g.female++
    if ((s.id && focusIds.has(s.id)) || (s.name && focusNames.has(s.name))) g.focus++
  }
  return map
}

/** `classStats` 里查不到的班的兜底，免得每个调用点都写一遍 `|| { total: 0 … }` */
export const EMPTY_STATS = Object.freeze({ className: '', total: 0, male: 0, female: 0, focus: 0 })

/**
 * 我管的班：`settings.classes`（辅导员自己登记的）∪ 学生里出现过的班名。
 *
 * 两边的差集各自有意义，都要留着并标出来：
 *   · 登记了但一个学生都没有 → `total: 0`，卡片上写「还没有学生」——
 *     这是"开学前先把班级建好"的正常状态，不是错误；
 *   · 有学生但没登记 → `registered: false`，卡片上标「未登记」——
 *     多半是导入名单时带进来的班（比如同事临时托管的），辅导员看到才知道要不要认领。
 * 只取一边都会丢信息：只取登记的那边，导入进来的班整个消失；
 * 只取学生那边，刚建好还没导名单的班不存在。
 * @param {any} store
 */
export function managedClasses(store) {
  const stats = classStats(store)
  const registered = toClassNameList(store?.settings?.classes)
  const reg = new Set(registered)
  const names = new Set([...registered, ...stats.keys()])
  names.delete('')          // 空串不是班名（toClassNameList 已经滤过，学生那边没有）
  return sortClasses([...names]).map(className => ({
    className,
    registered: reg.has(className),
    ...(stats.get(className) || { total: 0, male: 0, female: 0, focus: 0 })
  }))
}

/** 某个班的档案（班主任 / 备注 / 标签）；没登记过就返回空对象
 * @param {any} store
 * @param {any} className
 */
export function classInfoOf(store, className) {
  const all = store?.settings?.classInfo
  if (!all || !className) return {}
  return all[className] || {}
}

/** 改某个班的档案；`patch` 里值为空串 / null 的键直接删掉，不留空壳
 * @param {any} store
 * @param {any} className
 * @param {any} patch
 */
export function classInfoPatch(store, className, patch) {
  if (!className) return store?.settings
  const all = { ...(store.settings?.classInfo || {}) }
  const cur = { ...(all[className] || {}) }
  for (const [k, v] of Object.entries(patch || {})) {
    if (v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length)) delete cur[k]
    else cur[k] = v
  }
  if (Object.keys(cur).length) all[className] = cur
  else delete all[className]
  return { ...store.settings, classInfo: all }
}

/**
 * 卡片底部那条线索：这个班有多少人挂着学业预警。
 *
 * 为什么是学业预警：这是辅导员唯一会**主动盯**的班级级信号，而且 300 人
 * 摊平时看不出"哪个班扎堆"。别的栏目想给卡片换一条线索，自己传 `clue` 覆盖。
 *
 * 没有预警时返回空串（**不返回「一切正常」**）——「没查到预警记录」和
 * "这个班确实都好好的"不是一回事，前者更可能是"这学期的摸排还没录"。
 * 要不要把空串显示成「一切正常」，由调用方决定（ClassCard 的 ok 开关）。
 * @param {any} store
 * @param {any} className
 */
export function warnClue(store, className) {
  if (!className) return ''
  // 班级一律从姓名回查学生（与 useGroupDrill 的分组键同一个口径）；查不到才用
  // 记录自带的班级字段兜底 —— 老数据的记录里可能存过 className
  const classOfRecord = (/** @type {any} */ w) => (store?.classOf?.(w.studentName) || '') || w.className || UNKNOWN_CLASS
  const list = (store?.warnhelp || []).filter((/** @type {any} */ w) => classOfRecord(w) === className)
  if (!list.length) return ''
  const red = list.filter(isRedWarn).length
  return red ? `学业预警 ${list.length} 人（红 ${red}）` : `学业预警 ${list.length} 人`
}
