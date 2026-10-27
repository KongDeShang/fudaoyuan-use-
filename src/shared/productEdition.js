/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 产品身份的唯一配置入口。
 *
 * 这里使用 CommonJS，因为主进程（package.json 的 type=commonjs）和构建脚本
 * 都要读取它；渲染层只需要构建期注入的 __APP_EDITION__，不直接读取产品名。
 * 两个产品的 appId、userData、更新仓和入口必须彼此不同。
 */
const editions = require('./product-editions.json')

const DEFAULT_EDITION = 'counselor'
const EDITION_ORDER = ['counselor', 'cadre']
const REQUIRED_FIELDS = [
  'edition',
  'productName',
  'shortName',
  'appId',
  'userDataName',
  'releaseRepo',
  'updateBaseUrl',
  'updateYml',
  'mainEntry',
  'rendererEntry'
]

/** @param {any} value */
function normalizeProductEdition(value) {
  const raw = String(value || '').trim()
  return raw || DEFAULT_EDITION
}

/** @param {any} value */
function getProductEdition(value) {
  const edition = normalizeProductEdition(value)
  const config = (/** @type {any} */ (editions))[edition]
  if (!config) throw new Error(`未知产品形态：${edition}`)
  return Object.freeze({ ...config })
}

/**
 * AI 人设按产品形态区分的称呼（产品语气层，主进程提示词与评测共用）。
 *
 * 辅导员端面向老师，班委端面向同学；平台名跟随产品身份，不在提示词里写死
 * 「辅导员工作平台」—— 否则班委端的 AI 会自称辅导员的助手。
 */
/** @param {any} value */
function aiPersonaFor(value) {
  const edition = normalizeProductEdition(value)
  if (edition === 'cadre') {
    return Object.freeze({ platformName: '班干部工作平台', audience: '班级班干部', honorific: '同学' })
  }
  return Object.freeze({ platformName: '辅导员工作平台', audience: '高校辅导员', honorific: '老师' })
}

function listProductEditions() {
  return EDITION_ORDER.map(getProductEdition)
}

function validateProductEditions() {
  const missing = []
  for (const config of listProductEditions()) {
    for (const field of REQUIRED_FIELDS) {
      if (!String(config[field] || '').trim()) missing.push(`${config.edition}.${field}`)
    }
  }
  if (missing.length) return { ok: false, reason: `产品配置缺少字段：${missing.join('、')}` }

  const uniqueFields = ['appId', 'userDataName', 'releaseRepo', 'updateBaseUrl', 'mainEntry', 'rendererEntry']
  const conflicts = []
  for (const field of uniqueFields) {
    const values = listProductEditions().map(item => item[field])
    if (new Set(values).size !== values.length) conflicts.push(field)
  }
  if (conflicts.length) return { ok: false, reason: `产品身份没有隔离：${conflicts.join('、')}` }
  return { ok: true }
}

module.exports = {
  DEFAULT_EDITION,
  normalizeProductEdition,
  getProductEdition,
  aiPersonaFor,
  listProductEditions,
  validateProductEditions
}
