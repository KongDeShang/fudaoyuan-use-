/* ==================================================
 * 双产品渲染层能力上下文
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 渲染层唯一读取构建期 edition 的位置。
 *
 * 页面和共享外壳只消费能力，不再各自比较字符串。这样新增产品差异时只有一个
 * 入口需要审计，静态守卫也能检查“业务页是否绕过 capability”。
 */
export const CURRENT_EDITION = typeof __APP_EDITION__ === 'string' ? __APP_EDITION__ : 'counselor'

export const PRODUCT_CAPABILITIES = Object.freeze({
  edition: CURRENT_EDITION,
  isCadre: CURRENT_EDITION === 'cadre',
  singleClass: CURRENT_EDITION === 'cadre',
  showLicense: CURRENT_EDITION !== 'cadre',
  canAddClass: CURRENT_EDITION !== 'cadre',
  useCounselorOnboarding: CURRENT_EDITION !== 'cadre',
  productName: CURRENT_EDITION === 'cadre' ? '班干部工作平台' : '辅导员工作平台',
  shortName: CURRENT_EDITION === 'cadre' ? '班干部工作台' : '辅导员工作台',
  honorific: CURRENT_EDITION === 'cadre' ? '同学' : '老师'
})

/** @returns {boolean} */
export function isCadreEdition() {
  return PRODUCT_CAPABILITIES.isCadre
}

/** @returns {typeof PRODUCT_CAPABILITIES} */
export function useProductCapabilities() {
  return PRODUCT_CAPABILITIES
}

