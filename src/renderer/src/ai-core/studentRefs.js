/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 精准跳转的公共件（批次一）。
 *
 * 这一批做的是"AI 回答里的学生和班级能点开"。三块判定都在这里，因为
 * **三处都要用同一套"什么算提到了一个学生"**：
 *   · 1A 结论下面的入口（refs）带上学生身份；
 *   · 1B 结论正文里的姓名变成可点的链接；
 *   · 1D 学生记录类回答追加"看这个班全班"的入口。
 * 分开放的话，某天"正文里能点的名字"和"入口里能点的名字"就会不是同一批人 ——
 * 用户看见正文里的名字是黑的、入口里却有这个人的链接，只会以为界面坏了。
 *
 * 纯函数，不碰 store、不碰 DOM：姓名链接错一个，用户点开的就是**另一个学生的档案**，
 * 这比"没链接"糟得多，所以这套判定必须能在 node 里逐条测。
 */

/**
 * 姓名索引：名单 + 查表。
 *
 * `names` 按**长度降序**排好一次。最长优先不是优化，是正确性：
 * 名单里同时有「王小明」和「小明」时，从左往右扫到「王」的位置就该认出王小明；
 * 短名先试的话，扫到「小」时「小明」就先把这一截吃掉了。
 *
 * @param {string[]} names 全部姓名（可重复，内部去重）
 * @param {Function|null} [lookup] 姓名 → 学生对象的查表（缺省回填姓名本身）
 * @returns {{names: string[], map: Map<string, any>}}
 */
export function buildNameIndex(names, lookup = null) {
  // trim 必须做，而且要**先 trim 再判非空**：一个只含空格的"姓名"（数据里
  // 手改出来过）长度也是 2，会通过下面的长度判断，然后**在正文的每一个空格处命中**
  // —— 整段结论会被切成一片片空链接。这条是写用例时当场撞出来的。
  const uniq = [...new Set((names || []).map(n => String(n || '').trim()).filter(Boolean))]
  // 单字姓名不参与链接：一个「明」字在中文里到处都是，链过去十有八九不是那个人。
  // 数据里真有单字姓名时，用户仍能从结论下面的「打开档案」进 —— 少一条链接，
  // 好过正文里一堆点错了的字。
  const linkable = uniq.filter(n => n.length >= 2)
  linkable.sort((a, b) => b.length - a.length)
  const map = new Map()
  for (const n of uniq) map.set(n, lookup ? lookup(n) : n)
  return { names: linkable, map }
}

/**
 * 由「学生 + 校友」两个名册构建姓名索引（AI 面板正文链接用）。
 *
 * 与 store 的 `studentNameIndex` 同口径：学生在前、校友在后，同名**先到先得**；
 * 单字姓名不参与链接、长名优先，交给 buildNameIndex 统一处理。
 *
 * ⚠️ 2026-11-18（缺陷批 2 补漏）：传进来的名册应当是**单班作用域**读出的数组
 * （班委端 = 绑定班名册）。此前面板直读 `store.studentNames`，班委端库里只要有
 * 跨班数据，历史消息里的外班姓名也会被链成可点 —— 点开就是外班学生的档案。
 *
 * @param {Array<any>} students
 * @param {Array<any>} alumni
 * @returns {{names: string[], map: Map<string, any>}}
 */
export function buildNameIndexFromRosters(students = [], alumni = []) {
  const byName = new Map()
  const list = [
    ...(Array.isArray(students) ? students : []),
    ...(Array.isArray(alumni) ? alumni : [])
  ]
  for (const s of list) {
    const name = String((s && s.name) || '').trim()
    if (name && !byName.has(name)) byName.set(name, s)
  }
  return buildNameIndex([...byName.keys()], (/** @type {string} */ n) => byName.get(n) || null)
}

/**
 * 允许出现在姓名**前面**的字。
 *
 * 中文没有词边界，唯一的硬信号是：一个姓名**很少**紧跟在另一个汉字后面。
 * 「王小明」里扫到「小明」时，前面那个「王」说明这不是一个人名的开头 ——
 * 若名单里恰好有小明的同学，这里不挡就会把「王小明」的一部分链成小明。
 * 反过来「的和与跟」这些字后面接人名是最自然的说法（「张伟的成绩」「和 李娜 一起」），
 * 一律挡住的话，`查张伟的记录` 这种最常见的句子反而点不动。
 *
 * 所以规则是：**前面是汉字，且不是下面这些连接字 → 不链接**。
 * 这条规则会漏掉一些（「打听到张伟」的「到」在表里，但「听说张伟」的「说」不在），
 * 是**故意偏保守**的：少一条能点的名字只是不方便，链错一个人是看到别人的档案。
 */
const CONNECTORS = new Set([
  '的', '和', '与', '跟', '给', '对', '向', '找', '查', '问',
  '让', '叫', '是', '有', '在', '为', '及', '或', '把', '将',
  '从', '到', '同', '请', '帮', '带', '教', '管', '比'
])

const HAN = /[一-龥]/

/**
 * 把一段文本切成「普通片段」和「指向某个学生的片段」。
 *
 * @param {string} text
 * @param {{names: string[], map: Map<string, any>}} index buildNameIndex 的产物
 * @returns {Array<{text: string, name?: string, student?: any}>}
 *   拼起来逐字等于原文（这一点有用例钉着：漏字的话正文就在界面上少了一块）
 */
export function linkifyNames(text, index) {
  const s = String(text || '')
  const names = (index && index.names) || []
  if (!s || !names.length) return [{ text: s }]
  const segs = []
  let buf = ''
  let i = 0
  const flush = () => { if (buf) { segs.push({ text: buf }); buf = '' } }
  while (i < s.length) {
    let hit = null
    for (const n of names) {
      if (!s.startsWith(n, i)) continue
      const prev = i > 0 ? s[i - 1] : ''
      if (prev && HAN.test(prev) && !CONNECTORS.has(prev)) continue
      hit = n
      break
    }
    if (hit) {
      flush()
      segs.push({ text: hit, name: hit, student: index.map.get(hit) })
      i += hit.length
    } else {
      buf += s[i]
      i += 1
    }
  }
  flush()
  return segs
}

/**
 * 一组学生的「打开档案」入口（1A）。
 *
 * 每个学生一条、标签带上姓名：同名同姓的两个人只写「打开档案」的话，
 * 用户点开才发现是另一个人的档案 —— 标签里带名字，点之前就知道会开到谁。
 */
export function studentProfileRefs(/** @type {any} */ students, section = '') {
  return (students || []).filter((/** @type {any} */ s) => s && s.id).map((/** @type {any} */ s) => {
    /** @type {any} */
    const ref = { label: `打开 ${s.name} 的档案`, route: '/students', studentId: String(s.id), studentName: String(s.name || '') }
    if (section) ref.section = section
    return ref
  })
}

/**
 * 「看这个班全班」入口（1D 先行版）。
 *
 * 一个学生记录类回答里提到哪个班，就给出哪个班的入口 —— 用户看完"张伟有 3 条谈话"
 * 之后，下一个动作十有八九是"那我们班呢"。目标页读 `route.query.class` 自动展开
 * （Students.vue / Scores.vue），所以这里只负责把班名放进 query。
 */
export function classRefs(/** @type {any} */ students, kind = 'students') {
  /** @type {string[]} */
  const seen = []
  for (const s of students || []) {
    const c = String((s && s.class) || '').trim()
    if (c && !seen.includes(c)) seen.push(c)
  }
  // 两种去向：`students` 是"这个班还有谁"（名册），`scores` 是"这个班考得怎么样"。
  // 前者是默认 —— 用户问完一个人的情况，下一个动作多半是找同班的人；
  // 只有当这一问本身就在问成绩（见 buildStudentRecordsAnswer 的 domains 判断），
  // 才改指成绩页的班级排名。
  const toScores = kind === 'scores'
  return seen.map(c => ({
    label: toScores ? `看「${c}」全班成绩` : `看「${c}」全班`,
    route: toScores ? '/scores' : '/students',
    className: c,
    query: { class: c }
  }))
}
