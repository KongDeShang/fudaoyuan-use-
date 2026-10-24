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

function normalizeProductEdition(value) {
  const raw = String(value || '').trim()
  return raw || DEFAULT_EDITION
}

function getProductEdition(value) {
  const edition = normalizeProductEdition(value)
  const config = editions[edition]
  if (!config) throw new Error(`未知产品形态：${edition}`)
  return Object.freeze({ ...config })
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
  listProductEditions,
  validateProductEditions
}
