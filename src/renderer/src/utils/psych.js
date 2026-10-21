/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 心理记录的口径 —— 领域判定，放在这里而不是 `ai/answer.js`。
 *
 * ── 为什么需要这一层：心理记录有两套 schema（查实，不是猜测）──────
 *   · 现行写入方（`utils/demo.js` 的示例数据、`views/Psych.vue` 的摸排表单，
 *     字段表见 `utils/recordEditorFields.js`）：
 *     `{ riskLevel: '高危' | '中危' | '低危' | '正常', relieved }`
 *   · **旧备份**（历史版本 demo.js 生成，只可能从导入的旧备份里进来）：
 *     `{ level: '危机' | '关注', relieved }`
 *
 * 历史：起初写入方写 `level`、而不少读取处判 `riskLevel`，首页「心理危机」
 * 因此长期显示 0（这就是 B2）；后来写入方统一到 `riskLevel`。但 `level` 那套
 * 仍会随**导入的旧备份**回来，所以这里对两套都认 —— 不是"兼容一个不存在的
 * 形状"，是"兼容一个用户可能真的导进来的形状"。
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
/** @param {any} p */
export function isPsychCrisis(p) {
  if (!p || p.relieved === true) return false
  return p.level === '危机' || p.riskLevel === '高危'
}

/** 需持续观察但不构成危机的那一档（旧备份的「关注」／表单的「中危」）。 */
/** @param {any} p */
export function isPsychWatch(p) {
  if (!p || p.relieved === true) return false
  return p.level === '关注' || p.riskLevel === '中危'
}

/**
 * 记录在界面上显示的等级标签（`views/Psych.vue` 的徽章文字）。
 *
 * 和 isPsychCrisis 是**两件事**：那个判"要不要报警"，这个判"印什么字"。
 * 分开的原因：标签是展示，`relieved` 不该改标签（记录仍是高危，只是已缓解）。
 *
 * 读两套 schema，且**优先 riskLevel** —— 现行写入方写它；旧备份只有 level 时
 * 才落到 level 分支。以前 Psych.vue 直接写 `rec.riskLevel || '正常'`，于是
 * 导入一份旧备份后，心理页每一条都显示「正常」，而首页 KPI 却正确地把它算成
 * 危机 —— 同一个数据两个页面互相打脸，正是 B2 的镜像面。
 */
/** @param {any} p */
export function psychLevelLabel(p) {
  if (!p) return '正常'
  return p.riskLevel || p.level || '正常'
}

/**
 * 这条心理记录是怎么进来的。
 *
 * 两种来源，别的不认：
 *   · `本人录入` —— 辅导员在页面上一条一条录的（批次 4c 起表单会写明）
 *   · `导入回收` —— 待摸排名单发下去、班干部填完再导回来的（见 utils/dataSheets.js
 *     的 psych 声明）
 * 「这分数是学生自己填的、还是我记的」在事后复盘时是要紧的：一份回收表上
 * 写着"高危"，与辅导员谈完话记的"高危"，分量不一样。
 *
 * **回落**：批次 4c 之前录的、以及从旧备份导进来的记录没有 `source` 这一栏，
 * 一律按「本人录入」算 —— 它们本来就只可能是手录的。这里不做数据迁移
 * （与 `utils/term.js` 读时回落是同一条纪律）。
 */
export const PSYCH_SOURCE_SELF = '本人录入'
export const PSYCH_SOURCE_IMPORT = '导入回收'

/** 一条心理记录的来源；认不出就当本人录入 */
/** @param {any} p */
export function psychSourceOf(p) {
  return (p && p.source) || PSYCH_SOURCE_SELF
}

/**
 * 标签对应的色档（StatusBadge 的 variant）。
 *
 * 和 psychLevelLabel 用**同一套**判定，放在一起是为了不让"印什么字"和
 * "什么颜色"两处各写一份 if 再慢慢漂开 —— 那正是当初 B2 的成因。
 * 旧备份的「危机」映射到 danger、「关注」映射到 warning，与表单的
 * 高危/中危同色。
 */
/** @param {any} p */
export function psychLevelVariant(p) {
  const lv = psychLevelLabel(p)
  if (lv === '高危' || lv === '危机') return 'danger'
  if (lv === '中危' || lv === '关注') return 'warning'
  if (lv === '低危') return 'info'
  return 'success'
}
