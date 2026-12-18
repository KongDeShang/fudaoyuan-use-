/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 模块级导出（模块 7）
 *
 * 每个栏目（模块）单独导出 CSV：AI 问「导出成绩数据 / 导出考勤记录 …」，
 * 就把该模块全量数据生成 CSV —— 记录行一律带「姓名 · 班级 · 性别」学生标识，
 * 方便直接拿去做汇总；内容过长时由 HTML 报告页全量展示、可复制。
 *
 * 设计约束：
 *   · 字段以 schema 的 editorFields 为唯一来源（一处定义，不重复抄中文列名）。
 *   · 导出即读不改：只读 store，不触碰写入路径。
 *   · CSV 转义：字段值含逗号/引号/换行时按 RFC4180 处理。
 */

import { COLLECTIONS } from './schema'

/** 模块导出规格：id → 中文名 + 数据集合 */
export const MODULE_EXPORT_SPECS = {
  scores: { title: '成绩记录', collection: 'scores' },
  attendance: { title: '考勤记录', collection: 'attendance' },
  dorm: { title: '宿舍管理', collection: 'dorm' },
  leave: { title: '假期动向', collection: 'leave' },
  pcontact: { title: '家长联系', collection: 'pcontact' },
  stay: { title: '校外住宿', collection: 'stay' },
  discipline: { title: '记过处分', collection: 'discipline' },
  warnhelp: { title: '学业预警', collection: 'warnhelp' },
  talks: { title: '谈话记录', collection: 'talks' },
  honor: { title: '评优榜样', collection: 'honor' },
  comp: { title: '科创竞赛', collection: 'comp' },
  comp_awards: { title: '竞赛获奖', collection: 'comp_awards' },
  comp_works: { title: '科创成果', collection: 'comp_works' },
  party: { title: '党团发展', collection: 'party' },
  org: { title: '班团组织', collection: 'org' },
  psych: { title: '心理摸排', collection: 'psych' },
  meeting: { title: '主题班会', collection: 'meeting' },
  finance: { title: '家庭困难', collection: 'finance' },
  safety: { title: '安全事件', collection: 'safety' },
  tasks: { title: '工作任务', collection: 'tasks' },
  node: { title: '日程表', collection: 'node' },
  timetable: { title: '课表', collection: 'timetable' },
  focus: { title: '重点关注', collection: 'focus' },
  graduate: { title: '毕业生就业', collection: 'graduate' },
  alumni: { title: '往届毕业生', collection: 'alumni' }
}

/** CSV 单元格转义（RFC4180 + 公式注入防护）
 *
 * 除 RFC4180 的引号包裹外，与 exportSheets.csvEscape 同一口径地对
 * 以 = + - @ 开头的值前置单引号：学生姓名/备注若被恶意写成
 * `=WEBSERVICE(...)`、`+cmd|...` 这类内容，导出后用 Excel 打开会
 * 把单元格当公式执行（数据外泄 / 代码执行）。前置 `'` 让表格软件
 * 把它当纯文本。
 * @param {any} v
 */
function escCell (v) {
  const s = v === null || v === undefined ? '' : String(v)
  const dangerous = /^[=+\-@]/.test(s.trimStart())
  const body = dangerous ? "'" + s : s
  return /[",\n\r]/.test(s) || dangerous ? `"${body.replace(/"/g, '""')}"` : body
}

/** 模块别名词表：用户口语 → 模块 id（按词长降序匹配） */
const MODULE_ALIASES = [
  ['科创成果', 'comp_works'], ['竞赛获奖', 'comp_awards'], ['家庭困难', 'finance'],
  ['记过处分', 'discipline'], ['学业预警', 'warnhelp'], ['家长联系', 'pcontact'],
  ['校外住宿', 'stay'], ['假期动向', 'leave'], ['谈话记录', 'talks'], ['谈心谈话', 'talks'],
  ['宿舍管理', 'dorm'], ['考勤记录', 'attendance'], ['成绩记录', 'scores'],
  ['班团组织', 'org'], ['主题班会', 'meeting'], ['毕业生就业', 'graduate'],
  ['重点关注', 'focus'], ['安全事件', 'safety'], ['工作任务', 'tasks'],
  ['成绩数据', 'scores'], ['考勤数据', 'attendance'], ['宿舍数据', 'dorm'],
  ['假期数据', 'leave'], ['谈话数据', 'talks'], ['荣誉数据', 'honor'],
  ['成绩', 'scores'], ['考勤', 'attendance'], ['宿舍', 'dorm'], ['假期', 'leave'],
  ['家长', 'pcontact'], ['校外', 'stay'], ['记过', 'discipline'], ['处分', 'discipline'],
  ['预警', 'warnhelp'], ['谈话', 'talks'], ['谈心', 'talks'], ['荣誉', 'honor'],
  ['评优', 'honor'], ['科创', 'comp'], ['竞赛', 'comp'], ['获奖', 'comp_awards'],
  ['论文', 'comp_works'], ['专利', 'comp_works'], ['软著', 'comp_works'],
  ['党团', 'party'], ['班团', 'org'], ['心理', 'psych'], ['班会', 'meeting'],
  ['贫困', 'finance'], ['资助', 'finance'], ['困难', 'finance'], ['安全', 'safety'],
  ['任务', 'tasks'], ['日程', 'node'], ['课表', 'timetable'], ['重点', 'focus'],
  ['毕业生', 'graduate'], ['往届', 'alumni']
]

/** 从问句里识别要导出的模块 id（长词优先：竞赛获奖 → comp_awards）
 * @param {any} q
 */
export function extractModuleId (q) {
  if (!q) return null
  const hits = MODULE_ALIASES.filter(([w]) => q.includes(w))
  if (!hits.length) return null
  hits.sort((a, b) => b[0].length - a[0].length)
  return hits[0][1]
}

/** 该模块的列定义（schema 的 editorFields 的 key + label；查不到就退回空列）
 * @param {any} id
 */
function columnsOf (id) {
  const def = COLLECTIONS[id]
  const fields = def && Array.isArray(def.editorFields) ? def.editorFields : (def && Array.isArray(def.fields) ? def.fields : [])
  return fields
}

/**
 * 生成某模块的 CSV 文本。
 * @param {any} store appStore
 * @param {string} id 模块 id（MODULE_EXPORT_SPECS 的键）
 * @returns {{ ok: boolean, csv?: string, rows?: number, reason?: string }}
 */
export function buildModuleCsv (store, id) {
  const spec = (/** @type {Record<string, any>} */ (MODULE_EXPORT_SPECS))[id]
  if (!spec) return { ok: false, reason: `没有「${id}」这个模块的导出定义` }
  const rows = /** @type {any[]} */ (Array.isArray(store[spec.collection]) ? store[spec.collection] : [])
  const cols = columnsOf(id)
  // 学生标识列：只要记录实际带 studentName 就保留（editorFields 里可能没有这一列）
  const linked = rows.length > 0 && rows.some(r => r && r.studentName)
  const dataCols = cols.filter((/** @type {any} */ c) => c.key !== 'studentName')
  const header = [...(linked ? ['学生标识'] : []), ...dataCols.map((/** @type {any} */ c) => c.label || c.key)]
  const body = rows.map((/** @type {any} */ r) => {
    // 学生标识：优先 store.studentLabel（真实 appStore 有）；没有就按姓名反查班级/性别
    let label = ''
    if (linked) {
      const nm = r.studentName || ''
      if (store.studentLabel) label = store.studentLabel(nm)
      else {
        const s = (/** @type {any[]} */ (Array.isArray(store.students) ? store.students : [])).find((/** @type {any} */ x) => x.name === nm)
        label = s ? [s.name, s.class, s.gender].filter(Boolean).join(' · ') : nm
      }
    }
    return [label, ...dataCols.map((/** @type {any} */ c) => {
      const v = r[c.key]
      if (v === null || v === undefined) return ''
      // 对象/数组字段压成紧凑 JSON，别导出成 [object Object]
      return typeof v === 'object' ? JSON.stringify(v) : v
    })].map(escCell).join(',')
  })
  return { ok: true, csv: [header, ...body].join('\n'), rows: body.length }
}

/**
 * AI 回答用：生成「模块导出」草稿。
 * 预览前 6 行 + 行数；完整 CSV 由报告页展示（见下面 expandCsvCard）。
 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildModuleExport (store, opts) {
  const id = opts && opts.moduleId
  const spec = (/** @type {Record<string, any>} */ (MODULE_EXPORT_SPECS))[id]
  if (!spec) return { lines: [`没有可导出的「${id || '该'}」模块`], refs: [], cards: [], narratable: false }
  const r = buildModuleCsv(store, id)
  if (!r.ok) return { lines: [r.reason], refs: [], cards: [], narratable: false }
  const lines = [`${spec.title} · 模块导出（本机数据算出）`]
  lines.push(`共 ${r.rows} 条记录，CSV 已生成：`)
  const preview = (/** @type {any} */ (r)).csv.split('\n').slice(0, 6).join('\n')
  lines.push('```csv\n' + preview + ((/** @type {any} */ (r)).rows > 5 ? `\n…（共 ${(/** @type {any} */ (r)).rows} 行，完整内容可直接从本次回答复制）` : '') + '\n```')
  lines.push('完整 CSV 在「导出报告页」里（浏览器中可整段复制到表格软件）。')
  return { lines, refs: [], cards: [csvCard(id, spec.title, r.rows)], narratable: true }
}

/**
 * 模块导出的卡片：**只记"是哪个模块、本来有多少行"**，不装 CSV 正文。
 *
 * 这里原来装的是 `{ text: r.csv }` —— 一个报告页读不懂的形状（它只认 bars/trend），
 * 于是那句"完整内容见「查看完整报告」"指向的报告页里**一个字节的 CSV 都没有**：
 * 正文里只有预览那 6 行，卡片被静默丢掉，界面上没有任何一处说少了东西。
 *
 * 为什么不干脆把 CSV 装进卡片：那是**整库一起写盘**的（会话、备份都含它），
 * 示例数据一次「导出成绩数据」就是 531 KB，20 个会话能把备份撑到几十 MB。
 * 记下模块 id，等**真要那份报告时**再按当前数据现生成（见 expandCsvCard）。
 */
/**
 * @param {any} moduleId
 * @param {any} title
 * @param {any} rows
 */
function csvCard (moduleId, title, rows) {
  return { kind: 'csv', moduleId, title: `${title} · 完整 CSV`, rows }
}

/**
 * 把一条 csv 卡片展开成报告页能画的文本卡片。
 *
 * 在**打开报告的那一刻**按当前数据现生成 —— 卡片刻意不存 CSV 正文（见 csvCard）。
 * 因此这里有两件事必须说出来，不能让报告页悄悄少给：
 *   · 模块读不出来了（数据被清空 / 卡片是旧版本写的）→ 写明是哪一步、为什么；
 *   · 提问时的行数与现在的行数不一样 → 把两个数都摆出来。报告页上那段正文
 *     是**提问当时**算的，CSV 是**现在**的，不说就成了一页自相矛盾的数字。
 *
 * @param {any} store appStore
 * @param {any} card  `{ kind:'csv', moduleId, title, rows }`
 * @returns {{kind:'text', title:string, text:string}} 报告页的 renderText 认这个形状
 */
export function expandCsvCard (store, card) {
  const title = (card && card.title) || '模块导出'
  const id = card && card.moduleId
  const r = buildModuleCsv(store, id)
  if (!r.ok) {
    return { kind: 'text', title, text: `这份报告生成时读不到「${id || '该'}」模块的数据：${r.reason}` }
  }
  const asked = Number(card && card.rows)
  const changed = Number.isFinite(asked) && asked !== r.rows
  const head = changed
    ? `（提问时是 ${asked} 行，生成这份报告时是 ${r.rows} 行 —— 两边之间数据变过）\n`
    : ''
  return { kind: 'text', title, text: head + r.csv }
}
