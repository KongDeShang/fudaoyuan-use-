/**
 * 心理记录的口径 —— 领域判定，放在这里而不是 `ai/answer.js`。
 *
 * ── 为什么需要这一层：心理记录有两套 schema（查实，不是猜测）──────
 *   · 示例数据（`utils/demo.js`）：`{ level: '危机' | '关注', relieved }`
 *   · 「心理摸排」表单（`views/Psych.vue` 走 useCrud）：
 *     `{ riskLevel: '高危' | '中危' | '低危' | '正常', followUp }`
 *
 * 而**除了 demo.js，没有任何代码写 level / relieved**：用户在心理摸排页录入的
 * 记录永远只有 riskLevel。凡是只判 `p.level === '危机'` 的地方，对真实数据
 * 恒为假 —— 首页「心理危机」长期显示 0、学生档案的危机标记从来不亮。
 *
 * 所以任何要判断"这条心理记录算不算危机"的地方，一律走这里，别自己写条件。
 * 从前这段判断只长在 `ai/answer.js` 里（AI 页是对的、界面是错的），两处口径
 * 不一致本身就是那个缺陷的可见症状；提到这里之后两边共用一套。
 */

/**
 * 是否为需要立即处置的心理危机。
 *
 * `relieved` 是「已缓解」开关：缓解后不再计入危机，但记录本身保留。
 * 注意它只在两套 schema 都存在时才写（recordEditorFields.js 的心理表单），
 * 用 `=== true` 判定，`undefined`（没这个字段）不算已缓解。
 */
export function isPsychCrisis(p) {
  if (!p || p.relieved === true) return false
  return p.level === '危机' || p.riskLevel === '高危'
}

/** 需持续观察但不构成危机的那一档（示例数据的「关注」／表单的「中危」）。 */
export function isPsychWatch(p) {
  if (!p || p.relieved === true) return false
  return p.level === '关注' || p.riskLevel === '中危'
}
