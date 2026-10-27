/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * P14 学生画像标签体系
 *
 * 基于全平台数据自动为学生打「画像标签」：
 * 挂科 / 补考重修 / 心理关注 / 贫困认定 / 获奖 / 班干部 / 宿舍长 / 校外住宿 / 处分 / 待回访
 *
 * · 标签类型映射 el-tag type（danger / warning / success / primary / info）
 * · 同一学生同一类标签只出一个（去重），卡片上最多展示 4 个，其余折叠为 +N
 *
 * ── 2026-10 改索引（评审 2.3）────────────────────────────────────────
 * 原先 studentTags(store, student) 每调用一次就把十个集合各扫一遍，而调用点在渲染路径上：
 * 学生列表逐卡一次（Students.vue 的 v-for）、按标签筛选时逐学生一次、导出时逐学生一次。
 * 60 张卡 × 5000 条成绩就是几十万次比较，且**每次数据变更后第一帧重算一遍**。
 * 现在按「学生名 → 标签」建一次索引，复杂度从 O(学生 × 全部记录) 降到 O(全部记录)。
 *
 * 索引的失效判据是 store.dataRevision —— 那是 appStore 里**唯一的写入漏斗**上的计数器，
 * 每有一条数据被改动就 +1（见 appStore 的注释）。用它而不是「每次自己算一遍脏」：
 * 判据只有一处，不会出现「某个写入口忘了标脏 → 标签永远停在旧值」。
 *
 * 两处**有意保留**的语义（别当 bug 修）：
 *   · 传进来的 store 没有 dataRevision（测试里的普通对象）时**不缓存**，每次都重算 ——
 *     缓存键是 revision，没有它就没有可靠的失效判据，宁可慢也不能串味；
 *   · 「待回访」里的 today 在建索引那一刻取定。跨零点而中间没有任何数据改动时，
 *     这一条会晚一天才翻转（只影响「刚好今天到期」的那几条，下一次任意写入即修正）。
 */
import { latestOf, scoreRatio, PASS_RATIO } from './scoreStats'

const TAG_DEFS = [
  { key: 'fail', label: '挂科', type: 'danger', sort: 0 },
  { key: 'retake', label: '补考/重修', type: 'warning', sort: 1 },
  { key: 'psych', label: '心理关注', type: 'danger', sort: 2 },
  { key: 'poor', label: '贫困认定', type: 'warning', sort: 3 },
  { key: 'honor', label: '获奖', type: 'success', sort: 4 },
  { key: 'cadre', label: '班干部', type: 'primary', sort: 5 },
  { key: 'dormhead', label: '宿舍长', type: 'primary', sort: 6 },
  { key: 'outside', label: '校外住宿', type: 'info', sort: 7 },
  { key: 'discipline', label: '处分', type: 'danger', sort: 8 },
  { key: 'followup', label: '待回访', type: 'warning', sort: 9 }
]

/** @type {Record<string, any>} */
const DEF_BY_KEY = {}
for (const d of TAG_DEFS) DEF_BY_KEY[d.key] = d

/** 取学生名的三个口径：多数集合是 studentName，心理/重点学生两种写法都见过，宿舍长存在 head 上 */
const BY_NAME = (/** @type {any} */ r) => r && r.studentName
const BY_NAME_OR_LOOSE = (/** @type {any} */ r) => r && (r.studentName || r.student_name)
const BY_HEAD = (/** @type {any} */ r) => r && r.head

/** 一组记录按学生名分桶。名字为空的记录直接丢弃（无法归属）。 */
/**
 * @param {any} records
 * @param {any} nameOf
 */
function bucketBy(records, nameOf) {
  const map = new Map()
  for (const r of Array.isArray(records) ? records : []) {
    const n = nameOf(r)
    if (!n) continue
    const list = map.get(n)
    if (list) list.push(r)
    else map.set(n, [r])
  }
  return map
}

/**
 * 对**一个名字**算标签。谓词与改造前逐字一致，只是从「扫全表」换成「扫这个人的桶」。
 * 每一段各自 try/catch（与原来一样）：某一类数据畸形不该让这个学生的其它标签消失。
 * @param {any} bucket
 * @param {any} name
 */
function tagsForName(bucket, name) {
  const hit = new Set()
  const found = []
  const at = (/** @type {any} */ key) => bucket[key].get(name) || []

  // 1) 挂科 / 补考重修（成绩：取每科最新记录判不及格；有任何补考/重修记录即标记）
  try {
    const recs = at('scores')
    const latest = []
    const bySubject = new Map()
    for (const r of recs) {
      const key = r.subject || r.course || '未知'
      if (!bySubject.has(key)) bySubject.set(key, [])
      bySubject.get(key).push(r)
    }
    for (const list of bySubject.values()) latest.push(latestOf(list))
    if (latest.some((/** @type {any} */ r) => r && (scoreRatio(r) < PASS_RATIO))) hit.add('fail')
    if (recs.some((/** @type {any} */ r) => /补考|重修/.test(r.examName || ''))) hit.add('retake')
  } catch (_) { /* 成绩缺失不打断 */ }

  // 2) 心理关注（心理摸排 crisis 或 关注名单 L1+ 且类别心理）
  try {
    const psychHit = at('psych').some((/** @type {any} */ p) =>
      p.riskLevel === '危机' || p.mood === '雨' || p.crisis)
    const focusHit = at('focus').some((/** @type {any} */ f) =>
      f.level && f.level !== 'L0' && (f.category === '心理' || f.category === '心理危机'))
    if (psychHit || focusHit) hit.add('psych')
  } catch (_) {}

  // 3) 贫困认定
  try {
    if (at('finance').some((/** @type {any} */ f) => f.level && f.level !== '无' && f.level !== '未认定')) hit.add('poor')
  } catch (_) {}

  // 4) 获奖（荣誉 / 科创获奖 / 科创成果）
  //   原先读的是 store.scholarship 与 store.competition —— store 上不存在的两个键，
  //   带 || [] 兜底所以不报错，只是「获奖」永远数不到科创那两类（评审 0.7）。
  try {
    const has = at('honor').length || at('compAwards').length || at('compWorks').length
    if (has) hit.add('honor')
  } catch (_) {}

  // 5) 班干部 / 宿舍长
  try {
    if (at('org').some((/** @type {any} */ o) => o.position)) hit.add('cadre')
    if (at('dorm').length) hit.add('dormhead')
  } catch (_) {}

  // 6) 校外住宿中
  try {
    if (at('stay').some((/** @type {any} */ x) => x.status === '校外住宿')) hit.add('outside')
  } catch (_) {}

  // 7) 处分
  try {
    if (at('discipline').length) hit.add('discipline')
  } catch (_) {}

  // 8) 待回访（谈话需回访且逾期）
  try {
    const today = new Date().toISOString().slice(0, 10)
    if (at('talks').some((/** @type {any} */ t) => t.followUp && !t.followUpDone && t.followUpDate && t.followUpDate < today)) hit.add('followup')
  } catch (_) {}

  for (const k of hit) found.push(DEF_BY_KEY[k])
  return found.sort((a, b) => a.sort - b.sort)
}

/**
 * 建索引：每个集合按学生名分一次桶，再对**出现过的每个名字**算一遍标签。
 * @returns {Map<string, any[]>} 名字 → 标签数组（已按严重度排序）
 * @param {any} store
 */
export function buildTagIndex(store) {
  const s = store || {}
  const bucket = {
    scores: bucketBy(s.scores, BY_NAME),
    psych: bucketBy(s.psych, BY_NAME_OR_LOOSE),
    focus: bucketBy(s.focus, BY_NAME_OR_LOOSE),
    finance: bucketBy(s.finance, BY_NAME),
    honor: bucketBy(s.honor, BY_NAME),
    compAwards: bucketBy(s.compAwards, BY_NAME),
    compWorks: bucketBy(s.compWorks, BY_NAME),
    org: bucketBy(s.org, BY_NAME),
    stay: bucketBy(s.stay, BY_NAME),
    discipline: bucketBy(s.discipline, BY_NAME),
    talks: bucketBy(s.talks, BY_NAME),
    dorm: bucketBy(s.dorm, BY_HEAD)
  }
  const names = new Set()
  for (const b of Object.values(bucket)) for (const n of b.keys()) names.add(n)
  const index = new Map()
  for (const name of names) index.set(name, tagsForName(bucket, name))
  return index
}

/** 按 dataRevision 缓存的索引（见文件头：没有 revision 就不缓存） */
/** @type {any} */
let cachedIndex = null
/** @type {any} */
let cachedRev = null

/** @param {any} store */
function indexFor(store) {
  const rev = (store && typeof store.dataRevision === 'number') ? store.dataRevision : null
  if (rev !== null && cachedIndex && cachedRev === rev) return cachedIndex
  const index = buildTagIndex(store)
  if (rev !== null) {
    cachedIndex = index
    cachedRev = rev
  }
  return index
}

/** 计算单个学生的画像标签（按严重度排序）。
 * @param {any} store
 * @param {any} student
 */
export function studentTags (store, student) {
  if (!store || !student || !student.name) return []
  return indexFor(store).get(student.name) || []
}

/** 按标签筛选学生（标签 key → 判定函数）。
 * @param {any} store
 * @param {any} student
 * @param {any} tagKey
 */
export function studentHasTag (store, student, tagKey) {
  return studentTags(store, student).some((/** @type {any} */ t) => t.key === tagKey)
}

export { TAG_DEFS }
