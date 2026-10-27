/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * `.ewclass` 标准班级交接包：manifest + 模块 JSON + SHA256SUMS。
 *
 * 这里是**纯函数**：生成条目与校验互逆，主进程 IPC 只负责保存框、ZIP 和原子写。
 * 包内不携带授权、密钥、模型或任何可执行文件；附件当前只在 manifest 里声明
 * 文件名，不在本层直接放进 ZIP，避免把可执行内容误当成数据。
 */
const crypto = require('crypto')

const SCHEMA_VERSION = 1

/** 可进入 `.ewclass` 的业务模块。设置、日志、对话、草稿和回收站不属于交接数据。 */
const ALLOWED_MODULES = [
  'students', 'attendance', 'dorm', 'leave', 'pcontact', 'stay', 'discipline',
  'warnhelp', 'courses', 'scores', 'zongce', 'timetable', 'finance', 'honor',
  'comp', 'comp_awards', 'comp_works', 'party', 'org', 'focus', 'psych', 'meeting',
  'safety', 'tasks', 'talks', 'node', 'graduate', 'alumni', 'workSummaries',
  'reviewRounds'
]

const FORBIDDEN_NAME_RE = /(^|[/\\])(\.git|\.svn|node_modules|__MACOSX)([/\\]|$)/i
const FORBIDDEN_EXT_RE = /\.(gguf|bin|safetensors|pth|pt|onnx|key|pem|p12|pfx|exe|dll|bat|cmd|sh|ps1)$/i
const FORBIDDEN_CONTENT_RE = /(^|[/_.-])(license|licen[cs]e|secret|token|credential|privatekey|llm|model)([/_.-]|$)/i

/** @param {any} v @returns {string} */
function text(v) {
  return String(v == null ? '' : v).trim()
}

/** @param {any} v @returns {boolean} */
function isObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/** @param {string} data */
function sha256(data) {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex')
}

/**
 * ZIP 内部只允许三层固定路径：manifest.json、SHA256SUMS、data/<module>.json。
 * 拒绝绝对路径、盘符、`..`、反斜杠与 NUL。
 *
 * @param {any} name
 */
function safePackageEntryName(name) {
  const raw = text(name).replace(/\\/g, '/')
  if (!raw || raw.startsWith('/') || /^[a-zA-Z]:/.test(raw) || raw.includes('\0')) return ''
  const parts = raw.split('/')
  if (parts.some(p => !p || p === '.' || p === '..')) return ''
  if (raw === 'manifest.json' || raw === 'SHA256SUMS') return raw
  if (parts.length !== 2 || parts[0] !== 'data') return ''
  return raw
}

/** @param {any} name */
function isForbiddenName(name) {
  return FORBIDDEN_NAME_RE.test(String(name || ''))
    || FORBIDDEN_EXT_RE.test(String(name || ''))
    || FORBIDDEN_CONTENT_RE.test(String(name || ''))
}

/**
 * @param {any} manifest
 * @returns {{ok:boolean, reason?:string, manifest?:any}}
 */
function validateManifest(manifest) {
  if (!isObject(manifest)) return { ok: false, reason: 'manifest 必须是对象' }
  if (Number(manifest.schemaVersion) !== SCHEMA_VERSION) {
    return { ok: false, reason: `不支持的班级包版本：${text(manifest.schemaVersion) || '（空）'}` }
  }
  for (const field of ['packageId', 'classId', 'sourceDevice', 'exportedBy', 'exportedAt']) {
    if (!text(manifest[field])) return { ok: false, reason: `manifest 缺少必填字段：${field}` }
  }
  // 方向：up = 班委上交辅导员（默认）；down = 辅导员下发给某班（班委只读接收）。
  if (manifest.direction !== undefined && !['up', 'down'].includes(manifest.direction)) {
    return { ok: false, reason: `不支持的交接方向：${text(manifest.direction)}` }
  }
  if (!isObject(manifest.timeRange)) return { ok: false, reason: 'manifest.timeRange 必须是对象' }
  if (!Array.isArray(manifest.moduleList)) return { ok: false, reason: 'manifest.moduleList 必须是数组' }

  /** @type {string[]} */
  const modules = []
  for (const name of manifest.moduleList) {
    const moduleName = text(name)
    if (!ALLOWED_MODULES.includes(moduleName)) {
      return { ok: false, reason: `不在交接范围内的模块：${moduleName || '（空）'}` }
    }
    if (modules.includes(moduleName)) return { ok: false, reason: `模块重复声明：${moduleName}` }
    modules.push(moduleName)
  }

  if (!isObject(manifest.recordCounts)) return { ok: false, reason: 'manifest.recordCounts 必须是对象' }
  for (const [moduleName, count] of Object.entries(manifest.recordCounts)) {
    if (!modules.includes(moduleName)) return { ok: false, reason: `recordCounts 里有未声明模块：${moduleName}` }
    if (!Number.isInteger(count) || Number(count) < 0) {
      return { ok: false, reason: `模块 ${moduleName} 的记录数不合法` }
    }
  }

  // 记录级勾选（可选）：空 = 整个模块；给定 = 只交这些记录。
  const recordIds = isObject(manifest.recordIds) ? manifest.recordIds : {}
  for (const [moduleName, ids] of Object.entries(recordIds)) {
    if (!modules.includes(moduleName)) return { ok: false, reason: `recordIds 里有未声明模块：${moduleName}` }
    if (!Array.isArray(ids) || ids.some((/** @type {any} */ id) => typeof id !== 'string' || !id)) {
      return { ok: false, reason: `模块 ${moduleName} 的 recordIds 不合法` }
    }
  }

  const attachments = Array.isArray(manifest.attachments) ? manifest.attachments : []
  for (const item of attachments) {
    const name = text(item && item.name)
    if (!name || name.split('/').some(p => !p || p === '.' || p === '..') || isForbiddenName(name)) {
      return { ok: false, reason: `附件清单里有非法文件名：${name || '（空）'}` }
    }
  }
  return { ok: true, manifest }
}

/** @param {any} value @returns {string} */
function serializeModule(value) {
  return JSON.stringify(value ?? null, null, 2)
}

/**
 * 由 manifest 与模块数据生成 ZIP 条目。模块数据会先 JSON 序列化并计算 SHA256，
 * manifest 与 SHA256SUMS 一并参与哈希。
 *
 * @param {{manifest:any, modules?:Record<string, any>}} payload
 * @returns {{ok:boolean, reason?:string, manifest?:any,
 *   entries?:Array<{name:string, data:Buffer}>}}
 */
function buildClassPackageEntries(payload) {
  const checked = validateManifest(payload && payload.manifest)
  if (!checked.ok) return { ok: false, reason: checked.reason }
  const manifest = checked.manifest
  const modules = /** @type {Record<string, any>} */ (payload && isObject(payload.modules) ? payload.modules : {})

  const moduleEntries = []
  const sums = []
  for (const moduleName of manifest.moduleList) {
    if (!Object.prototype.hasOwnProperty.call(modules, moduleName)) {
      return { ok: false, reason: `manifest 声明了模块，但没有对应数据：${moduleName}` }
    }
    let serialized
    try {
      serialized = serializeModule(modules[moduleName])
    } catch (error) {
      return { ok: false, reason: `模块 ${moduleName} 无法序列化：${(error && error.message) || error}` }
    }
    const name = `data/${moduleName}.json`
    moduleEntries.push({ name, data: Buffer.from(serialized, 'utf8') })
    sums.push(`${sha256(serialized)}  ${name}`)
  }

  const manifestSerialized = JSON.stringify(manifest, null, 2)
  sums.unshift(`${sha256(manifestSerialized)}  manifest.json`)
  const entries = [
    { name: 'manifest.json', data: Buffer.from(manifestSerialized, 'utf8') },
    ...moduleEntries,
    { name: 'SHA256SUMS', data: Buffer.from(sums.join('\n') + '\n', 'utf8') }
  ]
  return { ok: true, entries, manifest }
}

/**
 * 校验一个已经解出的包：路径、manifest、模块范围与逐项哈希都要对，
 * 任何一项不符都不允许进入业务层。
 *
 * @param {Array<{name:string, data:Buffer|Uint8Array|string}>} entries
 * @returns {{ok:boolean, reason?:string, manifest?:any}}
 */
function validateClassPackageEntries(entries) {
  const list = Array.isArray(entries) ? entries : []
  if (!list.length) return { ok: false, reason: '包内没有内容' }

  const byName = new Map()
  for (const entry of list) {
    const name = safePackageEntryName(entry && entry.name)
    if (!name) return { ok: false, reason: `包内有非法路径：${text(entry && entry.name) || '（空）'}` }
    if (isForbiddenName(name)) return { ok: false, reason: `包内包含禁止携带的文件：${name}` }
    const data = Buffer.isBuffer(entry.data)
      ? entry.data
      : entry.data instanceof Uint8Array
        ? Buffer.from(entry.data.buffer, entry.data.byteOffset, entry.data.byteLength)
        : Buffer.from(String(entry.data == null ? '' : entry.data), 'utf8')
    byName.set(name, data)
  }

  const manifestBuffer = byName.get('manifest.json')
  const sumsBuffer = byName.get('SHA256SUMS')
  if (!manifestBuffer || !sumsBuffer) return { ok: false, reason: '包缺少 manifest.json 或 SHA256SUMS' }

  let manifest
  try {
    manifest = JSON.parse(manifestBuffer.toString('utf8'))
  } catch (_) {
    return { ok: false, reason: 'manifest.json 不是有效 JSON' }
  }
  const checked = validateManifest(manifest)
  if (!checked.ok) return { ok: false, reason: checked.reason }

  const expected = new Map()
  for (const line of sumsBuffer.toString('utf8').split(/\r?\n/)) {
    const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line.trim())
    if (!match) continue
    expected.set(match[2], match[1])
  }
  if (!expected.size) return { ok: false, reason: 'SHA256SUMS 里没有有效哈希' }

  const actual = new Map()
  for (const [name, data] of byName.entries()) {
    if (name === 'SHA256SUMS') continue
    actual.set(name, sha256(data.toString('utf8')))
  }
  if (actual.size !== expected.size) return { ok: false, reason: '包内文件与 SHA256SUMS 清单不一致' }
  for (const [name, hash] of expected.entries()) {
    if (!actual.has(name)) return { ok: false, reason: `哈希清单里有缺失文件：${name}` }
    if (actual.get(name) !== hash) return { ok: false, reason: `文件哈希不符：${name}` }
  }

  const dataModules = [...byName.keys()]
    .filter(name => name.startsWith('data/'))
    .map(name => name.slice('data/'.length, -'.json'.length))
    .sort()
  const declared = [...manifest.moduleList].sort()
  if (dataModules.join('\u0000') !== declared.join('\u0000')) {
    return { ok: false, reason: 'manifest 模块清单与包内数据文件不一致' }
  }
  return { ok: true, manifest }
}

module.exports = {
  SCHEMA_VERSION,
  ALLOWED_MODULES,
  safePackageEntryName,
  validateManifest,
  buildClassPackageEntries,
  validateClassPackageEntries
}
