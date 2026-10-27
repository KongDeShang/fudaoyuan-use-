/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 课表的「整块网格」：7 列（周一~周日）× 第 1~10 节。
 *
 * 为什么课表的导入模板不是一张长表（一行一节课），而是网格：
 * 课表**本来就是**一张网格，辅导员手上那份也是网格 —— 教务系统导出的是网格、
 * 班干部抄的是网格、贴在教室墙上的还是网格。让人先把网格手工拆成 50 行长表
 * 再导入，等于把最容易出错的那一步（一格一格抄）留给用户自己做。
 *
 * 一周七天、一天十节**不在这里声明**：那是 `utils/schedule.js` 的事，
 * 这里只负责"网格"这种形状 —— 表头怎么认、格子里的字怎么读回来。
 *
 * ── 一格里写什么 ──
 * `课程名` 或 `课程名|教师|地点|周次|学分`（半角竖线分隔，后面几段都可省略）。
 * 只填课程名是最常见的情形：教师、地点可以留到课表页逐格补，
 * 不能因为"这一格没写老师"就把已有的老师抹掉 —— 所以**只把写了的段**写进这一行
 * （覆盖规则见 utils/importRows.js 的第 ② 条）。
 *
 * ── 模板第一行是说明，不是表头 ──
 * 下发出去的模板以 `#` 开头写一行填法说明（`parseCsvTable` 会把它当成表头），
 * 识别时把它认出来、真正的表头是它下面那一行。这样模板里**不需要放示例课程**：
 * 以前成绩模板里那行示例数据是靠"学生名单里查无此人"被跳过的，而课表没有这层
 * 保护 —— 示例课程会被当成真的课导进去，而且是导进用户自己选的班级与学期。
 */
import { DAYS, PERIODS, dayValue, periodValue } from './schedule'

const text = (/** @type {any} */ v) => String(v ?? '').trim()

/** 一格里的分段符号。半角竖线：课程名里不会出现它，全角「｜」也认 */
const CELL_SEP = /[|｜]/

/** 说明行的开头。模板与用户自己加的表头注释都认 */
const NOTE_PREFIX = '#'
const NOTE_PREFIX_CN = '说明'

/** 一张模板的表头：首列是节次，其余七列是星期 */
const HEADER = ['节次', ...DAYS.map(d => d.label)]

/**
 * 课表导入模板（CSV 文本）。
 *
 * 空模板**导不出任何一行**（tests/scheduleGrid.test.js 钉着）：格子里没有示例
 * 课程，只有一行填法说明。用户要做的只是把自己那份课表一格一格贴进来。
 */
export function buildScheduleGrid () {
  const lines = [
    `${NOTE_PREFIX} 每格填「课程名」，或「课程名|教师|上课地点|周次|学分」（竖线分隔，后四段可以不填）；空着的格子不会导入，也不会删掉已有的课`,
    HEADER.join(','),
    ...PERIODS.map(p => `第${p.value}节${','.repeat(DAYS.length)}`)
  ]
  return '﻿' + lines.join('\n')
}

/**
 * 这张表是不是"网格"形状 —— 是的话返回它真正的表头与数据行。
 *
 * 判据只有一条：首格是「节次」（或"节次 \ 星期"这种角标），其余各列都能认成
 * 星期。**认不出就返回 null**，交回通用的列映射那条路（课表也支持长表，
 * 见 dataSheets.js 里那 9 列）。
 *
 * @param {{headers: string[], rows: any[][], lines: number[]}} table readTable 的产物
 * @returns {{headers: string[], rows: any[][], lines: number[], note: string}|null}
 */
export function asScheduleGrid (table) {
  // 模板自带 UTF-8 BOM，它挂在**第一个**表头前面 —— 但走到这里时已经没有了：
  // `parseCsvLine` 对每一格做 `trim()`，而 JS 的 trim 把 U+FEFF 当空白。
  // 所以「下载模板 → 填好 → 导入」这条路认得出来（tests/scheduleGrid.test.js 钉着）。
  const { headers, rows, lines, note } = takeNote(table)
  if (!headers || headers.length < 2) return null

  // 首格：模板里是「节次」，课表页那张格子的角标是「节次 \ 星期」，两种都认
  if (!/^节次(\s*[\\/]\s*\S*)?$/.test(text(headers[0]))) return null
  // 其余每一列都得认得出星期（允许空列：Excel 里常见末尾多出几列空表头）
  for (let i = 1; i < headers.length; i++) {
    const h = text(headers[i])
    if (h && !dayValue(h)) return null
  }
  if (headers.slice(1).every((/** @type {any} */ h) => !text(h))) return null

  return { headers, rows, lines, note }
}

/**
 * 把网格切成导入用的行。
 *
 * 每一行 = 一个有课的格子：`{ className, term, dayOfWeek, period, course, … }`，
 * 班级与学期由调用方给（导入对话框先选好，见 utils/importScope.js）——
 * 网格里没有这两列，这正是"先选学期"的由来。
 *
 * **有数据却放不进格子的**（节次认不出的行、认不出星期的列里有课）会被报成
 * `errors`，连行号一起交给用户回文件里改；不静默丢掉。空行、空列、只写着
 * 「-」「无」的格子当没填（老师常这么表示空堂），直接跳过。
 *
 * @param {{headers: string[], rows: any[][], lines: number[]}} grid asScheduleGrid 的产物
 * @param {{className?: string, term?: string}} scope 注进每一行的班级与学期
 * @returns {{rows: Object[], lines: number[], errors: {line: number, reason: string}[]}}
 */
export function parseScheduleGrid (grid, scope = {}) {
  /** @type {{rows:any[], lines:any[], errors:any[]}} */
  const out = { rows: [], lines: [], errors: [] }
  const { className = '', term = '' } = scope || {}
  const headers = grid.headers || []

  // 列 → 星期。认不出星期的列记下来：里面一旦有内容就得报错，不能静默丢
  const dayOfCol = headers.map(h => dayValue(h) || '')
  const cols = dayOfCol.map((day, idx) => ({ idx, day })).filter(c => c.day)

  ;(grid.rows || []).forEach((values, i) => {
    const line = grid.lines?.[i] ?? i + 2
    const cells = (values || []).map(v => text(v))
    // 认不出星期的列里写了东西 —— 这一格去哪一节都说不清，报出来
    for (let c = 1; c < cells.length; c++) {
      if (!dayOfCol[c] && !isBlank(cells[c])) {
        out.errors.push({ line, reason: `第 ${c + 1} 列的「${text(headers[c]) || '（空列名）'}」认不出是星期几，这一列的课没有导入` })
      }
    }
    if (cells.every(isBlank)) return

    const period = periodValue(cells[0])
    if (!period) {
      out.errors.push({ line, reason: `第一列「${cells[0]}」认不出是第几节（写法如「第3节」或「3」）` })
      return
    }

    for (const { idx, day } of cols) {
      const cell = cells[idx]
      if (isBlank(cell)) continue
      const [course, teacher, location, weeks, credit] = cell.split(CELL_SEP).map(s => text(s))
      if (!course) continue
      /** @type {any} */
      const row = { className, term, dayOfWeek: day, period, course }
      // 只把写了的段带上：没写老师的那一格不该把已有的老师抹掉
      if (teacher) row.teacher = teacher
      if (location) row.location = location
      if (weeks) row.weeks = weeks
      if (credit) row.credit = credit
      out.rows.push(row)
      out.lines.push(line)
    }
  })

  return out
}

/** 把（可能存在的）说明行摘掉，返回真正的表头与数据行 */
function takeNote (/** @type {any} */ table) {
  const headers = table.headers || []
  const rows = table.rows || []
  const lines = table.lines || []
  const head = text(headers[0])
  const isNote = head.startsWith(NOTE_PREFIX) || head.startsWith(NOTE_PREFIX_CN)
  if (!isNote) return { headers, rows, lines, note: '' }
  return {
    headers: (rows[0] || []).map(text),
    rows: rows.slice(1),
    lines: lines.slice(1),
    note: head
  }
}

/** 格子当没填的几种写法：空串、纯破折号/斜杠、单个「无」 */
function isBlank (/** @type {any} */ v) {
  const s = text(v)
  if (!s) return true
  return /^[-—－~/／]+$/.test(s) || s === '无'
}
