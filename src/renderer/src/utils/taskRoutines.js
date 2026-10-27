/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 例行清单：每学期都要做的那几件事，一键排进日历。
 *
 * ── 这一层解决的是什么 ──────────────────────────────────────────
 * 「工作任务」页原先只有"自己想起来才建"的日程：开学第一次班会、奖助学金评定、
 * 心理摸排、毕业生登记 —— 这些**每年都在同一时间发生**的事，全靠辅导员脑子里
 * 记着，想起来才手动建一条。日历因此永远只有零星几条，一页的功能就落空了。
 *
 * 所以这里放两份东西：
 *   · `ROUTINE_SEED` —— 一份默认清单（照着真实校历写的月/日，能直接改）；
 *   · 一串纯函数 —— "这条例行事项落在本学期的哪一天""哪些还没进日历"。
 * 清单本身存在 `settings.taskRoutines`（用户改过就用用户那份，见 `routinesOf`）。
 *
 * ── 学期是怎么算出来的 ──────────────────────────────────────────
 * 用 `utils/dates.js` 里那张**已有的**校历表 `TERM_RULES`（各学期起止日），
 * 不为这件事新造一套"学期"概念 —— 项目里已经有 3 处在算学期，
 * 再造第 4 处必然分家。取不到时的退路依次是：
 *   ① 今天落在 TERM_RULES 的某个学期里        → 就用那个学期
 *   ② 设置里选的 `semesterLabel` 能对上某一学期 → 用那个（今天已放假的场景）
 *   ③ 设置里填了 `semesterStart`               → 那一天起 20 周
 *   ④ 都没有                                   → `ok: false`，页面提示去哪填
 * ④ 不硬编一个学期出来：给一个错的日期区间，用户按它生成一整轮日程，
 * 比什么都不生成坏得多。
 *
 * 例行清单里**不需要**写"哪个学期"：月/日 + 学期区间一算就知道在不在里面
 * （3 月的事落在 9 月开学的那一学期之外，自动排除）。少一个字段就少一处能填错。
 */
import { TERM_RULES, addDays, today, toDateStr, termOfDate, uid } from './dates'

/** 一个学期的周数：与校历表里各学期的跨度一致（约 20 周） */
export const SEMESTER_WEEKS = 20

/**
 * 默认例行清单。
 *
 * 每条的 `month` / `day` 是校历里的常见日期（不是精确到某校某年）——
 * 这是**可以改的起点**，不是教条：点「编辑」改成自己学校的日期即可。
 */
export const ROUTINE_SEED = [
  { id: 'rtn_open', title: '开学报到与第一次班会', category: '班会', month: 9, day: 1, notes: '清点返校人数、发放教材、宣布本学期安排' },
  { id: 'rtn_tuition', title: '学费住宿费缴纳情况清点', category: '缴费', month: 9, day: 10, notes: '未缴费学生逐一联系，办理缓交手续' },
  { id: 'rtn_finance', title: '家庭经济困难学生认定', category: '评优', month: 9, day: 20, notes: '收材料、班级评议、上报学院' },
  { id: 'rtn_psych_autumn', title: '秋季学期心理摸排', category: '其他', month: 10, day: 10, notes: '用「导出待摸排名单」发下去，回收后导入' },
  { id: 'rtn_warn_autumn', title: '学业预警复核', category: '其他', month: 10, day: 20, notes: '核对上学期成绩，联系学生与家长' },
  { id: 'rtn_attendance_check', title: '本学期考勤汇总核对', category: '其他', month: 12, day: 1, notes: '缺勤次数偏多的学生谈话' },
  { id: 'rtn_exam_autumn', title: '期末诚信考试教育', category: '班会', month: 12, day: 20, notes: '签诚信考试承诺书' },
  { id: 'rtn_leave_autumn', title: '寒假离校登记与安全提醒', category: '放假', month: 1, day: 10, notes: '收离校时间、宿舍安全检查' },
  { id: 'rtn_open_spring', title: '春季开学报到与班会', category: '班会', month: 2, day: 26, notes: '返校统计、宿舍走访' },
  { id: 'rtn_psych_spring', title: '春季学期心理摸排', category: '其他', month: 3, day: 15, notes: '重点关注上学期摸排出的对象' },
  { id: 'rtn_honor', title: '综合素质测评与评优评先', category: '评优', month: 4, day: 10, notes: '综测数据核对、公示、上报' },
  { id: 'rtn_graduate', title: '毕业生登记与就业去向摸底', category: '其他', month: 5, day: 10, notes: '登记就业去向、收三方协议与就业材料' },
  { id: 'rtn_leave_spring', title: '暑假安全教育与离校登记', category: '放假', month: 6, day: 25, notes: '防溺水、防诈骗专题班会' }
]

/**
 * 清单从哪来：用户改过就用用户那份，没改过用默认。
 *
 * 判据是"**是不是一个数组**"而不是"长不长"：用户把清单删空了（一个都不想要）
 * 也是一份有效的选择，回落到默认清单等于删不掉。删空之后想找回来，
 * 页面上的「恢复默认清单」按的就是 `ROUTINE_SEED`。
 */
/** @param {any} settings */
export function routinesOf(settings) {
  const list = settings && settings.taskRoutines
  return Array.isArray(list) ? list : ROUTINE_SEED
}

/** 清单是否被用户改过（决定页面上要不要显示「恢复默认清单」） */
/** @param {any} settings */
export function routinesCustomized(settings) {
  return Array.isArray(settings && settings.taskRoutines)
}

/** 那一天是不是真实存在的一天（2月30日不是） */
/** @param {any} dateStr */
function realDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false
  const d = new Date(`${dateStr}T00:00:00`)
  if (isNaN(d.getTime())) return false
  return toDateStr(d) === dateStr
}

/** @param {any} n */
function pad2(n) {
  return String(n).padStart(2, '0')
}

/**
 * 本学期是哪一段。
 *
 * @param {object} settings store.settings（读 semesterLabel / semesterStart）
 * @param {string} [dateStr] 默认今天
 * @returns {{ok:boolean, term:string, start:string, end:string, source:string}}
 *   `source` 说明这个区间是怎么来的，页面把它写进提示语里 ——
 *   用户看到"按设置里填的开学日算的"才知道该去哪里改。
 */
/**
 * @param {{semesterLabel?:string, semesterStart?:string}} [settings]
 * @param {string} [dateStr]
 * @returns {{ok:boolean, term?:string, start?:string, end?:string, source?:string}}
 */
export function termWindow(settings, dateStr = today()) {
  const s = settings || {}
  // ① 今天在某个学期里
  const byToday = TERM_RULES.find(r => r.term === termOfDate(dateStr))
  if (byToday) return { ok: true, term: byToday.term, start: byToday.start, end: byToday.end, source: 'today' }
  // ② 设置里选的学期能对上校历表
  const byLabel = TERM_RULES.find(r => r.term === String(s.semesterLabel || '').trim())
  if (byLabel) return { ok: true, term: byLabel.term, start: byLabel.start, end: byLabel.end, source: 'label' }
  // ③ 设置里填了开学日：那一天起 20 周
  const start = String(s.semesterStart || '').trim()
  if (realDate(start)) {
    const end = addDays(start, SEMESTER_WEEKS * 7 - 1)
    if (end) {
      return { ok: true, term: String(s.semesterLabel || ''), start, end, source: 'start' }
    }
  }
  // ④ 都取不到：如实说取不到
  return { ok: false, term: '', start: '', end: '', source: '' }
}

/**
 * 一条例行事项落在本学期的哪一天。落在外面返回空串。
 *
 * 学期是**跨年**的（秋季学期从 8 月底到次年 2 月），所以 1 月 10 日的
 * 「寒假离校登记」要能算到**次年**。做法是两年各试一次（区间起点那一年、
 * 下一年），谁落进区间就是谁 —— 不用在例行事项上再写一个"哪个学期"的字段。
 */
/**
 * @param {any} routine
 * @param {any} window
 */
export function routineDate(routine, window) {
  if (!routine || !window || !window.ok) return ''
  const y0 = Number(String(window.start).slice(0, 4))
  const month = Number(routine.month)
  const day = Number(routine.day)
  if (!(month >= 1 && month <= 12) || !(day >= 1 && day <= 31)) return ''
  for (const y of [y0, y0 + 1]) {
    const d = `${y}-${pad2(month)}-${pad2(day)}`
    if (realDate(d) && d >= window.start && d <= window.end) return d
  }
  return ''
}

/** 清单里落在这一学期的那几条（`dateText` 是给页面看的「9月1日」） */
/**
 * @param {any} list
 * @param {any} window
 */
export function routinesInTerm(list, window) {
  return (Array.isArray(list) ? list : [])
    .map(r => ({ routine: r, date: routineDate(r, window) }))
    .filter(x => !!x.date)
}

/** 日历里一条日程的"同名同一天"去重键（生成与"已排期"判定共用这一把尺） */
/** @param {any} n */
function nodeKeyOf(n) {
  return `${String(n?.title || '').trim()}|${String(n?.startDate || n?.date || '').trim()}`
}

/** 一条例行事项落在本学期后的"同名同一天"去重键；不在本学期返回空串 */
/**
 * @param {any} routine
 * @param {any} window
 */
export function routineKey(routine, window) {
  const date = routineDate(routine, window)
  const title = String(routine?.title || '').trim()
  return title && date ? `${title}|${date}` : ''
}

/**
 * 这条例行事项是否已经以"同名同一天"排进日历。
 *
 * 与 generateRoutineNodes 的去重键**同一处来源**：已排期/待排期那一栏要
 * 和"一键生成"跳过同名同日事项完全一致，两处各写一把尺迟早分家。
 */
/**
 * @param {any} routine
 * @param {any} window
 * @param {any[]} existingNodes
 */
export function routineGenerated(routine, window, existingNodes = []) {
  const key = routineKey(routine, window)
  if (!key) return false
  return (Array.isArray(existingNodes) ? existingNodes : []).some(n => n && nodeKeyOf(n) === key)
}

/** 这条是默认模板里的一员，还是用户自定义的 */
/** @param {any} routine */
export function isDefaultRoutine(routine) {
  return ROUTINE_SEED.some(s => s.id === (routine && routine.id))
}

/**
 * 要生成哪些日程。
 *
 * 已经在日历里的（**同名同一天**）跳过 —— 用户可能已经手动建过一条，
 * 或者上个月点过一次「生成本学期日程」；再点一次不该变成两条一样的日程。
 * 判据用"标题 + 日期"而不是某个 id：例行生成的日程进了日历之后和手工建的
 * 没有区别（用户会在上面加备注、改分类），存一个 routineId 反而多一个
 * 得一直维护的字段。
 *
 * @returns {{nodes:object[], skipped:number}}
 */
/**
 * @param {any} list
 * @param {any} window
 * @param {any[]} existingNodes
 */
export function generateRoutineNodes(list, window, existingNodes = []) {
  const exist = new Set(
    (Array.isArray(existingNodes) ? existingNodes : [])
      .filter(Boolean)
      .map(nodeKeyOf)
  )
  const nodes = []
  let skipped = 0
  for (const { routine, date } of routinesInTerm(list, window)) {
    const key = routineKey(routine, window)
    if (!key) continue
    if (exist.has(key)) {
      skipped++
      continue
    }
    const title = String(routine.title || '').trim()
    nodes.push({
      id: uid('node'),
      title,
      category: String(routine.category || '其他').trim() || '其他',
      startDate: date,
      endDate: date,
      notes: String(routine.notes || '').trim()
    })
  }
  return { nodes, skipped }
}

/**
 * 清单的增 / 改 / 删 —— 返回**新数组**，由调用方写回 settings。
 *
 * 为什么在这里而不是在页面里就地改：`settings.taskRoutines` 是一份存在
 * store 里的数组，就地 push/splice 之后"标脏"很容易漏（漏了就是重启后
 * 改动消失）。返回新数组 + 页面一次赋值，只有一条写入路径。
 */
/**
 * @param {any} list
 * @param {any} draft
 */
export function addRoutine(list, draft) {
  return [...(Array.isArray(list) ? list : []), { id: uid('rtn'), ...draft }]
}

/**
 * @param {any} list
 * @param {any} id
 * @param {any} draft
 */
export function updateRoutine(list, id, draft) {
  return (Array.isArray(list) ? list : []).map(r => (r.id === id ? { ...r, ...draft } : r))
}

/**
 * @param {any} list
 * @param {any} id
 */
export function removeRoutine(list, id) {
  return (Array.isArray(list) ? list : []).filter(r => r.id !== id)
}

/** 「9月1日」这种写法（给清单行用） */
/** @param {any} routine */
export function routineDateText(routine) {
  return `${Number(routine?.month) || 0}月${Number(routine?.day) || 0}日`
}
