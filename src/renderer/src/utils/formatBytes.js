/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 字节数 → 人能读的字符串（批次五 · 7b）。
 *
 * 为什么单开一个 util 而不是就地写一行：设置页的「数据与存储」要显示的是
 * **用户磁盘上这块文件夹到底占了多少**，而数字一旦不准，整张卡片就失去意义
 * （用户就是拿它来判断"要不要清一清"的）。所以它得有单测钉着。
 *
 * 与 ModelHub.vue 里那个同名的 `formatSize` 是**两套语义，刻意不合并**：
 * 那边显示的是"模型文件有多大"，`0` 的含义是**没装**，于是返回 `'—'`；
 * 这边显示的是"目录占用"，`0` 的含义就是**真的是空的**，必须老实说 `0 B`。
 * 把两者"统一"掉的直接后果，是没装模型的那一档突然显示成"0 B"——
 * 一句看起来像文件损坏的话。真要合并，得先有一个能同时表达"空"与"未知"的
 * 返回约定，那属于重写两处调用点的事，不在这一批次里做。
 */

/**
 * 取有效位数：不追求固定小数位，而是让数字落在 3～4 位有效数字之间 ——
 * "1.23 GB" / "50.4 MB" / "470 MB" 都好读，而 "470.0 MB" 这种尾巴没有信息量。
 */
/** @param {number} n */
function trim(n) {
  if (n >= 100) return n.toFixed(0)
  if (n >= 10) return n.toFixed(1)
  return n.toFixed(2)
}

/**
 * 格式化字节数。
 *
 * 认不出（`null` / `undefined` / `NaN` / 负数）时返回 `'—'` 而不是 `'0 B'`：
 * "统计失败"和"真的是空的"是两个意思，界面不能把它们说成同一句。
 * 主进程那侧读目录失败时给的正是 0（diagnostics.js 的 summarizeDir catch），
 * 所以宁可在这条边界上放过一个未知，也不要给出一个假装精确的 0。
 *
 * @param {number} bytes
 * @param {{ base?: number }} [opts] base=1024（默认，Windows 资源管理器口径）
 * @returns {string}
 */
export function formatBytes(bytes, { base = 1024 } = {}) {
  const n = Number(bytes)
  if (bytes == null || !Number.isFinite(n) || n < 0) return '—'
  if (n < base) return `${n} B`

  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / base
  let i = 0
  // 最后一级不再进位（TB 上面是 PB，而本应用不可能到那儿）
  while (v >= base && i < units.length - 1) {
    v /= base
    i++
  }
  return `${trim(v)} ${units[i]}`
}
