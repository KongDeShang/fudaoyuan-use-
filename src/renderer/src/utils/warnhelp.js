/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 学业预警的口径 —— 领域判定，一处定义。
 *
 * 等级由学校制度从「一学期必修课不及格学分」推导：
 *   黄色 = 5~10 学分；红色 = ≥10 学分。
 * 记录里**没有 level 字段** —— 它是历史遗留的幽灵字段，全项目没有任何地方
 * 写过它（见 Warnhelp.vue 的注释）。凡是"这条预警算黄还是红"的地方一律走这里，
 * 别自己写条件：以前 工作总结 读 `w.level || w.status` 找"红/黄"，读的是这个
 * 从不存在的字段，于是「学业预警」那一节永远输出"暂无"。
 */
import { WARN_RED, WARN_YELLOW } from './constants/status'

/**
 * 预警等级名称（黄色预警 / 红色预警）。
 * 阈值与 constants/status.js 的红黄定义、demo.js 的示例分布一致。
 */
/** @param {any} record */
export function warnLevelLabel(record) {
  const c = parseFloat(record && record.failCredits)
  return !Number.isNaN(c) && c >= 10 ? WARN_RED : WARN_YELLOW
}

/** 是不是红色（≥10 学分）。等价于 warnLevelLabel(r) === WARN_RED，读起来更直白。 */
/** @param {any} record */
export function isRedWarn(record) {
  return warnLevelLabel(record) === WARN_RED
}
