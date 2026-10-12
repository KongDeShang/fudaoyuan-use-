/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 日期区间的快捷选项（2.3.4 · D1）。
 *
 * 筛选日期的绝大多数点击落在四个档位上：今天 / 昨天 / 本周 / 本月。
 * 不给快捷项时用户要点两次日历再翻月份 —— 记"上周某天找谈话"这种场景尤其磨人。
 * 返回 Element Plus el-date-picker 的 shortcuts 形状（value 是函数，每次点选
 * 现算 —— 面板开着跨零点也不会拿旧值）。
 *
 * 周一的口径：中国习惯周一起始（getDay 0=周日 → 周一按 6 天前算）。
 */
export function rangeShortcuts() {
  const startOfDay = (d) => {
    const x = new Date(d)
    x.setHours(0, 0, 0, 0)
    return x
  }
  const addDays = (d, n) => {
    const x = new Date(d)
    x.setDate(x.getDate() + n)
    return x
  }
  const today = () => startOfDay(new Date())
  /** 本周一（周一起始）：周日算 -6，周一算 0 …… */
  const monday = () => {
    const now = new Date()
    const offset = (now.getDay() + 6) % 7
    return startOfDay(addDays(now, -offset))
  }
  return [
    { text: '今天', value: () => { const t = today(); return [t, t] } },
    { text: '昨天', value: () => { const y = addDays(today(), -1); return [y, y] } },
    { text: '本周', value: () => [monday(), today()] },
    { text: '本月', value: () => {
      const t = today()
      const first = new Date(t.getFullYear(), t.getMonth(), 1)
      return [first, t]
    } }
  ]
}

/** 单日期（type="date"）的快捷选项：今天 / 昨天。同一套口径。 */
export function singleDateShortcuts() {
  return rangeShortcuts().slice(0, 2).map(({ text, value }) => ({
    text,
    value: () => value()[0]
  }))
}
