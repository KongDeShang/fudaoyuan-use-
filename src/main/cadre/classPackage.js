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

/** @param {string|Buffer} data */
function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex')
}

/**
 * ZIP 内部只允许三层固定路径：manifest.json、SHA256SUMS、data/<module>.json、
 * attachments/<sha256>（X-1：材料附件真的随包走）。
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
  if (parts.length !== 2) return ''
  if (parts[0] === 'data' && parts[1].endsWith('.json')) return raw
  // X-1：附件条目按 sha256 寻址，不携带原始文件名（文件名在 manifest.attachments 里）。
  if (parts[0] === 'attachments' && /^[0-9a-f]{64}$/.test(parts[1])) return raw
  return ''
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
  const seenShas = new Set()
  for (const item of attachments) {
    const name = text(item && item.name)
    if (!name || name.split('/').some(p => !p || p === '.' || p === '..') || isForbiddenName(name)) {
      return { ok: false, reason: `附件清单里有非法文件名：${name || '（空）'}` }
    }
    // X-1：附件元数据必须完整（哈希 64 位十六进制、大小与归属可核对），重复 sha256 拒绝。
    const sha = text(item && item.sha256)
    if (!/^[0-9a-f]{64}$/.test(sha)) return { ok: false, reason: `附件 ${name} 缺少合法 sha256` }
    if (seenShas.has(sha)) return { ok: false, reason: `附件清单里有重复哈希：${sha}` }
    seenShas.add(sha)
    if (!Number.isInteger(Number(item && item.size)) || Number(item.size) < 0) {
      return { ok: false, reason: `附件 ${name} 的大小不合法` }
    }
    if (!text(item && item.ownerId)) return { ok: false, reason: `附件 ${name} 缺少归属记录` }
    if (!text(item && item.ownerType)) return { ok: false, reason: `附件 ${name} 缺少归属类型` }
  }
  return { ok: true, manifest }
}

/** @param {any} value @returns {string} */
function serializeModule(value) {
  return JSON.stringify(value ?? null, null, 2)
}

/**
 * 由 manifest 与模块数据生成 ZIP 条目。模块数据会先 JSON 序列化并计算 SHA256，
 * manifest 与 SHA256SUMS 一并参与哈希；X-1：附件字节随包走 `attachments/<sha256>`。
 *
 * @param {{manifest:any, modules?:Record<string, any>,
 *   attachments?:Record<string, {name?:string, data?:Buffer|Uint8Array|string}>}} payload
 * @returns {{ok:boolean, reason?:string, manifest?:any,
 *   entries?:Array<{name:string, data:Buffer}>}}
 */
function buildClassPackageEntries(payload) {
  const checked = validateManifest(payload && payload.manifest)
  if (!checked.ok) return { ok: false, reason: checked.reason }
  const manifest = checked.manifest
  const modules = /** @type {Record<string, any>} */ (payload && isObject(payload.modules) ? payload.modules : {})
  const attachmentData = /** @type {Record<string, any>} */ (payload && isObject(payload.attachments) ? payload.attachments : {})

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

  // X-1：附件真的打包——manifest 声明元数据，字节按 sha256 落条目并参与哈希。
  const attachmentEntries = []
  for (const item of Array.isArray(manifest.attachments) ? manifest.attachments : []) {
    const sha = text(item && item.sha256)
    const blob = attachmentData[sha]
    if (!blob || blob.data === undefined) {
      return { ok: false, reason: `附件清单声明了 ${item.name || '（无名）'}，但没有对应字节` }
    }
    const buffer = Buffer.isBuffer(blob.data)
      ? blob.data
      : blob.data instanceof Uint8Array
        ? Buffer.from(blob.data.buffer, blob.data.byteOffset, blob.data.byteLength)
        : Buffer.from(String(blob.data), 'utf8')
    const actual = sha256(buffer)
    if (actual !== sha) return { ok: false, reason: `附件 ${item.name} 的哈希与内容不符` }
    if (Number(item.size) >= 0 && buffer.length !== Number(item.size)) {
      return { ok: false, reason: `附件 ${item.name} 的大小与声明不符` }
    }
    const entryName = `attachments/${sha}`
    attachmentEntries.push({ name: entryName, data: buffer })
    sums.push(`${sha}  ${entryName}`)
  }

  const manifestSerialized = JSON.stringify(manifest, null, 2)
  sums.unshift(`${sha256(manifestSerialized)}  manifest.json`)
  const entries = [
    { name: 'manifest.json', data: Buffer.from(manifestSerialized, 'utf8') },
    ...moduleEntries,
    ...attachmentEntries,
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
    actual.set(name, sha256(data))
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

  // X-1：manifest 声明的附件必须逐字节随包、且哈希与清单一致（上面已按名核对）。
  for (const item of Array.isArray(manifest.attachments) ? manifest.attachments : []) {
    const entryName = `attachments/${text(item && item.sha256)}`
    if (!byName.has(entryName)) return { ok: false, reason: `附件 ${item.name} 没有随包携带` }
  }
  return { ok: true, manifest }
}

/** 稳定序列化：键排序后 JSON（签名与验签必须对同一串字节比对）。 @param {any} value @returns {string} */
function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value === undefined ? null : value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const keys = Object.keys(value)
    .filter(key => value[key] !== undefined)
    .sort()
  return `{${keys.map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
}

/**
 * 参与签名的 manifest 本体：去掉 signature 字段后规范化（signature 本身不能参与签名）。
 * @param {any} manifest @returns {string}
 */
function manifestSigningPayload(manifest) {
  /** @type {Record<string, any>} */
  const body = {}
  /** @type {Array<[string, any]>} */
  const entries = isObject(manifest) ? Object.entries(manifest) : []
  for (const [key, value] of entries) {
    if (key === 'signature') continue
    body[key] = value
  }
  return canonicalJson(body)
}

/**
 * M-2：给 manifest 签名（ed25519）。返回新的 manifest 对象，不修改入参。
 * @param {any} manifest @param {string|Buffer} privateKeyPem
 * @returns {{ok:boolean, reason?:string, manifest?:any}}
 */
function signManifest(manifest, privateKeyPem) {
  if (!isObject(manifest)) return { ok: false, reason: 'manifest 必须是对象' }
  if (!privateKeyPem) return { ok: false, reason: '缺少设备签名私钥' }
  try {
    const key = crypto.createPrivateKey(privateKeyPem)
    const publicKey = crypto.createPublicKey(key).export({ type: 'spki', format: 'pem' }).toString()
    const value = crypto
      .sign(null, Buffer.from(manifestSigningPayload(manifest), 'utf8'), key)
      .toString('base64')
    return {
      ok: true,
      manifest: {
        ...manifest,
        signature: {
          alg: 'ed25519',
          publicKey,
          value,
          deviceId: text(manifest.sourceDevice)
        }
      }
    }
  } catch (error) {
    return { ok: false, reason: `签名失败：${(error && error.message) || error}` }
  }
}

/**
 * M-2：验签。只认包内 manifest.signature.publicKey（包内公钥与签名是自洽的）；
 * 返回 ok=false 时调用方必须阻断。返回稳定原因码，便于 UI 与导入报告使用。
 *
 * @param {any} manifest
 * @returns {{ok:boolean, code?:'TAMPERED'|'PUBLIC_KEY_MISMATCH'|'UNSIGNED'|'BAD_SIGNATURE', reason?:string}}
 */
function verifyManifestSignature(manifest) {
  if (!isObject(manifest)) return { ok: false, code: 'BAD_SIGNATURE', reason: 'manifest 必须是对象' }
  const signature = manifest.signature
  if (!isObject(signature) || !text(signature.publicKey) || !text(signature.value)) {
    return { ok: false, code: 'UNSIGNED', reason: '这个班级包没有签名（旧版本导出）' }
  }
  if (text(signature.alg) !== 'ed25519') {
    return { ok: false, code: 'BAD_SIGNATURE', reason: `不支持的签名算法：${text(signature.alg) || '（空）'}` }
  }
  let key
  try {
    key = crypto.createPublicKey(String(signature.publicKey))
  } catch (_) {
    return { ok: false, code: 'BAD_SIGNATURE', reason: '签名公钥无法解析' }
  }
  let valid
  try {
    valid = crypto.verify(
      null,
      Buffer.from(manifestSigningPayload(manifest), 'utf8'),
      key,
      Buffer.from(String(signature.value), 'base64')
    )
  } catch (_) {
    valid = false
  }
  if (valid) return { ok: true }
  // 公钥可读、签名不匹配：包被改过，或者改成了另一把钥匙的签名。
  // 选项 A：验签失败一律阻断，不给绕过出口。
  return { ok: false, code: 'TAMPERED', reason: '证书/签名无效：班级包已被修改或损坏' }
}

/**
 * 选项 A 的可读原因：区块内是「被篡改」还是「换了设备/重装」。
 * 两者都阻断，只是文案不同——重装设备的旧包要告诉用户去班委端重新导出。
 * @param {any} manifest
 */
function verifyManifestSignatureReason(manifest) {
  const result = verifyManifestSignature(manifest)
  if (result.ok) return result
  if (result.code === 'UNSIGNED') {
    return { ...result, reason: '这个班级包没有签名（旧版本导出），无法证明来源，已阻断导入。' }
  }
  const signature = isObject(manifest) ? manifest.signature : null
  const deviceId = text(signature && signature.deviceId) || text(manifest && manifest.sourceDevice) || '未知设备'
  // 签名无效：要么包被改过，要么是换了设备/重装后旧包。两种都说清楚（选项 A：都阻断）。
  return {
    ...result,
    code: 'UNTRUSTED_DEVICE',
    reason: result.code === 'TAMPERED'
      ? `签名无效：这个包可能被人修改过，也可能由已重装/换机的设备导出（设备：${deviceId}）。请核对来源；如确认是旧设备留下的包，请到班委端重新导出新的班级包后再导入。`
      : (result.reason || '班级包签名校验失败')
  }
}

module.exports = {
  SCHEMA_VERSION,
  ALLOWED_MODULES,
  safePackageEntryName,
  validateManifest,
  buildClassPackageEntries,
  validateClassPackageEntries,
  canonicalJson,
  manifestSigningPayload,
  signManifest,
  verifyManifestSignature,
  verifyManifestSignatureReason
}
