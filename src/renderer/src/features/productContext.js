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
import editions from '@shared/product-editions.json'

/** 渲染层唯一读取构建期 edition 的位置。 */
export const CURRENT_EDITION = typeof __APP_EDITION__ === 'string' ? __APP_EDITION__ : 'counselor'

/**
 * 产品名称/简称从 src/shared/product-editions.json 取（单一配置源），
 * 不在这里再写一份中文串 —— 改名只改 JSON 一处。
 */
const EDITION_CONFIG = /** @type {Record<string, any>} */ (editions)[CURRENT_EDITION] || editions.counselor

export const PRODUCT_CAPABILITIES = Object.freeze({
  edition: CURRENT_EDITION,
  isCadre: CURRENT_EDITION === 'cadre',
  singleClass: CURRENT_EDITION === 'cadre',
  showLicense: true,
  canAddClass: CURRENT_EDITION !== 'cadre',
  useCounselorOnboarding: CURRENT_EDITION !== 'cadre',
  productName: EDITION_CONFIG.productName,
  shortName: EDITION_CONFIG.shortName,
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

