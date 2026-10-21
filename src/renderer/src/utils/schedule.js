/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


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
 *   · 课表导入     —— dayValue / periodValue（表格里的「周一」「第3节」→ 值），
 *                     与 dayLabel / periodLabel 是一对反向换算，同样只此一份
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
/** @param {any} period */
export function periodLabel(period) {
  const hit = PERIODS.find(p => p.value === Number(period))
  return hit ? `第${hit.value}节 ${hit.time}` : ''
}

/**
 * 一格课表在文字里怎么称呼：「周一 第3节」。
 * 日志、删除确认这类要"点名是哪一节"的地方共用它。
 */
/** @param {any} dayOfWeek
 * @param {any} period */
export function slotLabel(dayOfWeek, period) {
  const d = dayLabel(dayOfWeek)
  const p = PERIODS.find(x => x.value === Number(period))
  return [d, p ? `第${p.value}节` : ''].filter(Boolean).join(' ')
}

/**
 * 星期/节次的**反向**换算：表格里的一个词 → 值。
 *
 * 导入要用（`utils/scheduleGrid.js`）：教务系统导出、老师手填的表里，
 * 星期写的是「周一」也可能是「星期一」，节次写的是「第3节」也可能只是「3」。
 * 认不出来返回 ''（不编一个出来）—— 调用方拿空值去报"这一行认不出是哪一节"，
 * 而不是悄悄落到第 1 节。
 */
/** @param {any} text */
export function dayValue (text) {
  const s = String(text ?? '').trim()
  if (!s) return ''
  const num = /^(?:星期|周)?\s*([1-7])$/.exec(s)
  if (num) return Number(num[1])
  const hit = DAYS.find(d => s === d.label || s === d.short || s === `星期${d.short}`)
  return hit ? hit.value : ''
}

/** 一到十的中文写法（只会用到这一档，不写通用转换） */
const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']

/** 节次同上：「第3节」「第三节」「3」都认，认不出返回 '' */
/** @param {any} text */
export function periodValue (text) {
  const s = String(text ?? '').trim()
  if (!s) return ''
  // 「第3节」「3」「第 3」「3节」「第三节」都认
  const m = /^第?\s*([0-9]{1,2}|[一二三四五六七八九十]{1,3})\s*节?$/.exec(s)
  if (!m) return ''
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : CN_NUM.indexOf(m[1]) + 1
  return n >= 1 && n <= PERIODS.length ? n : ''
}
