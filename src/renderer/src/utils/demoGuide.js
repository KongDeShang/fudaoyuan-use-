/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 演示演练清单的状态归并与更新。
 *
 * 状态放在 settings.demoGuide：它随用户偏好一起备份，又会在清除演示数据时整体删除。
 * 组件只负责跳转和展示；这里保证“默认值、合并、不可变更新、进度口径”只有一份。
 */

/**
 * @typedef {{dismissed:boolean, steps:Record<string, boolean>}} DemoGuide
 */

/**
 * @param {unknown} settings
 * @returns {DemoGuide}
 */
export function demoGuideOf(settings) {
  const raw = /** @type {any} */ (settings)?.demoGuide
  const steps = raw && typeof raw === 'object' && raw.steps && typeof raw.steps === 'object'
    ? raw.steps
    : {}
  return {
    dismissed: !!(raw && typeof raw === 'object' && raw.dismissed === true),
    steps: { ...steps }
  }
}

/**
 * @param {unknown} settings
 * @param {Partial<DemoGuide>} patch
 * @returns {{demoGuide: DemoGuide}}
 */
function withGuide(settings, patch) {
  return { demoGuide: { ...demoGuideOf(settings), ...patch } }
}

/**
 * @param {unknown} settings
 * @param {string} stepId
 * @returns {Record<string, unknown> & {demoGuide: DemoGuide}}
 */
export function completeDemoGuideStep(settings, stepId) {
  const guide = demoGuideOf(settings)
  return {
    .../** @type {Record<string, unknown>} */ ((settings && typeof settings === 'object') ? settings : {}),
    demoGuide: { ...guide, steps: { ...guide.steps, [stepId]: true } }
  }
}

/**
 * @param {unknown} settings
 * @returns {Record<string, unknown> & {demoGuide: DemoGuide}}
 */
export function dismissDemoGuide(settings) {
  return {
    .../** @type {Record<string, unknown>} */ ((settings && typeof settings === 'object') ? settings : {}),
    ...withGuide(settings, { dismissed: true })
  }
}

/**
 * @param {unknown} settings
 * @returns {Record<string, unknown> & {demoGuide: DemoGuide}}
 */
export function openDemoGuide(settings) {
  return {
    .../** @type {Record<string, unknown>} */ ((settings && typeof settings === 'object') ? settings : {}),
    ...withGuide(settings, { dismissed: false })
  }
}

/**
 * @param {unknown} settings
 * @param {string[]} stepIds
 * @returns {{done:number,total:number}}
 */
export function demoGuideProgress(settings, stepIds) {
  const steps = demoGuideOf(settings).steps
  const done = stepIds.filter(id => steps[id] === true).length
  return { done, total: stepIds.length }
}
