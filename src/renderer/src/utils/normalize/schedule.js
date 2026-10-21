/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 日程（`store.node`）的写入规范化。
 *
 * ── 为什么日程也该有这一层 ──────────────────────────────────────
 * 备忘录（`store.tasks`）至少有一层 `normalizeTask`，而日程一直是
 * `store.node.push({ id, ...data })` / `Object.assign(record, data)` ——
 * 表单里出来什么就存什么。三个具体后果：
 *
 *   ① **新增与编辑走两条路**：新增补 `id`，编辑原地 `Object.assign`。字段集
 *      只要有一处对不上（比如老记录带着 `date`），就只在其中一条路上出问题。
 *   ② **老记录的 `date` 永远留着**：旧数据只有 `date`，读的时候按
 *      `startDate || date` 回落（utils/scheduleNode.js）。用户在界面上**编辑**
 *      过这一条之后，它同时有了 `date` / `startDate` / `endDate` 三个日期字段
 *      —— 导出备份里看着像三条不同的信息。按仓库的 D2 规则，落定发生在"用户
 *      编辑了它"这一刻，正是这里：`startDate` 一旦写上，那个旧的 `date` 就不再
 *      复制进新记录。
 *   ③ **日期串没人管**：`value-format="YYYY-MM-DD"` 保证界面里出来的是对的，
 *      但备份导入、老版本数据不保证。写库前把非日期清成空串，比让
 *      `'2026/10/5'` 这种值躺在库里强（字符串比较下它永远排名靠后，
 *      逾期/排序/日历全都会静静地给出错的答案）。
 *
 * ⚠️ 与 `normalizeTask` 一样，**只处理写进来的这一份**：不认识的键不会被
 * 搬进新记录，也不会去动别的记录。所以它既能当"新增"用，也能当"编辑"用。
 */

/** 日期串认不认：必须是 `YYYY-MM-DD`，而且是真实存在的一天（2月30日不算） */
/** @param {any} value */
function dateStr(value) {
  const s = String(value ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ''
  const d = new Date(`${s}T00:00:00`)
  if (isNaN(d.getTime())) return ''
  // 反向拼一次，挡住 2026-02-30 这种"看着像日期"的值（Date 会把它顺延到 3 月）
  const back = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return back === s ? s : ''
}

/** @param {any} value */
function text(value) {
  return String(value ?? '').trim()
}

/**
 * @param {Record<string, any>} raw 表单出来的那份（或一条老记录）—— 字段随版本增删，
 *   归一函数本身就是来兼容各式写法的，不适合钉一份精确形状
 * @returns {object} 只有日程该有的那几个键
 */
export function normalizeSchedule(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  // 开始日：自己写了就用，没写才回落旧字段 —— 与 utils/scheduleNode.js 的读法一致
  const startDate = dateStr(src.startDate) || dateStr(src.date)
  // 结束日：没写就与开始日同一天（一天的日程）；**开始日都没有就一起留空**。
  // 一个只有结束日的日程不属于任何一天（nodeEnd 也跟着回落成空），没有任何地方
  // 读得出来它；留着它只会让"编辑一次"前后的数据形状多一种。
  const endDate = startDate ? (dateStr(src.endDate) || startDate) : ''
  const out = /** @type {any} */ ({
    title: text(src.title),
    category: text(src.category) || '其他',
    startDate,
    endDate,
    notes: text(src.notes)
  })
  // id 原样带回：新增时由 useCrud 先补上（uid('node')），编辑时用它找到那一条
  const srcAny = /** @type {any} */ (src)
  if (srcAny.id) out.id = srcAny.id
  // 反过来：startDate 已经有了，旧的 date 就不再复制 —— 上面 ② 说的"落定"
  return out
}
