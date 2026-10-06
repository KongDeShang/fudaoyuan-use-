/**
 * 一周七天、一天十节的**唯一一份**声明。
 *
 * 起因是审查 C8 的一半：课表编辑弹窗里，「星期」的下拉是 1、2、3…7，
 * 「节次」是 1…10 —— 全是裸数字（格子表头明明写着"周一 / 第 3 节 10:00-10:45"，
 * 一进弹窗就只剩代号）。要把它们换成带名字/带时间的选项，就需要一张
 * 「值 → 中文」的表。
 *
 * 而这张表在项目里已经有三份了：课表管理（格子表头）、出勤页（节次时间，
 * 注释里写着"与课表管理一致"——靠手抄保持一致）、学生档案抽屉的小课表
 * （只有 1…10，没有时间）。哪一天教务处把下午改成 13:30 上课，得**同时**
 * 想起来改三处；漏掉一处，同一个「第 5 节」在三个页面上是三段时间。
 *
 * 所以这里收成一份，三个页面各取所需：
 *   · 课表管理     —— DAYS / PERIODS（格子）+ DAY_OPTIONS / PERIOD_OPTIONS（弹窗）
 *   · 出勤         —— PERIODS（格子与"开始/结束节次"下拉）
 *   · 档案小课表   —— DAYS.short（列宽只有 40px，放不下「周一」）
 * 有意**不含**作息时间以外的猜测：一节课多少分钟、上下课铃声之类都不在这里。
 */

/** 七天。`label` 是完整写法（周一），`short` 给窄格子用（一） */
export const DAYS = [
  { value: 1, label: '周一', short: '一' },
  { value: 2, label: '周二', short: '二' },
  { value: 3, label: '周三', short: '三' },
  { value: 4, label: '周四', short: '四' },
  { value: 5, label: '周五', short: '五' },
  { value: 6, label: '周六', short: '六' },
  { value: 7, label: '周日', short: '日' }
]

/** 一天十节，含起止时间（课表管理 / 出勤两张格子表都按这个排序） */
export const PERIODS = [
  { value: 1, time: '08:00-08:45' }, { value: 2, time: '08:55-09:40' },
  { value: 3, time: '10:00-10:45' }, { value: 4, time: '10:55-11:40' },
  { value: 5, time: '14:00-14:45' }, { value: 6, time: '14:55-15:40' },
  { value: 7, time: '16:00-16:45' }, { value: 8, time: '16:55-17:40' },
  { value: 9, time: '19:00-19:45' }, { value: 10, time: '19:55-20:40' }
]

/** 编辑弹窗的下拉选项（EditorModal 的 `type:'select'` 认 {label, value}） */
export const DAY_OPTIONS = DAYS.map(d => ({ value: d.value, label: d.label }))
export const PERIOD_OPTIONS = PERIODS.map(p => ({ value: p.value, label: `第${p.value}节 ${p.time}` }))

/**
 * 星期 → 中文。认不出来给空串（调用方自己决定怎么兜底，这里不编"周X"）。
 * @param {number|string} dayOfWeek 1~7
 * @param {boolean} [short] 用短写法（一），给窄格子
 */
export function dayLabel(dayOfWeek, short = false) {
  const hit = DAYS.find(d => d.value === Number(dayOfWeek))
  if (!hit) return ''
  return short ? hit.short : hit.label
}

/** 节次 → 「第3节 10:00-10:45」；只给序号时用 `第3节` */
export function periodLabel(period) {
  const hit = PERIODS.find(p => p.value === Number(period))
  return hit ? `第${hit.value}节 ${hit.time}` : ''
}

/**
 * 一格课表在文字里怎么称呼：「周一 第3节」。
 * 日志、删除确认这类要"点名是哪一节"的地方共用它。
 */
export function slotLabel(dayOfWeek, period) {
  const d = dayLabel(dayOfWeek)
  const p = PERIODS.find(x => x.value === Number(period))
  return [d, p ? `第${p.value}节` : ''].filter(Boolean).join(' ')
}
