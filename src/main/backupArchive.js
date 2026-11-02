/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 完整备份归档：JSON 数据 + 附件/资料库二进制，装进一个 ZIP。
 *
 * 为什么不是把文件塞进 backup.json：
 *   · 几十张照片就会把 JSON 撑到几百 MB，IndexedDB 写入/恢复都变慢；
 *   · 文件本来就在 userData 下，再 base64 一遍是双份存储；
 *   · 旧 JSON 备份仍然可导入，归档是新增的“完整”路径。
 *
 * ZIP 写入用项目自己的 main/zip.js（无第三方运行时依赖、单卷、无 zip64），
 * 因此这里设 500MB 软上限；超过上限必须分批或改流式 writer，不能静默截断。
 */
const path = require('path')
const fs = require('fs')
const crypto = require('crypto')
const { makeZip, makeZipToFile, readZip } = require('./zip')
const { encryptBackupNode } = require('./backupCrypto')
const { isInsideDir } = require('./trust')
const { resolveArchiveAutoDir } = require('./backupFiles')

const ARCHIVE_DIRS = [
  'attachments',
  'documents',
  'comp-files',
  'policy-files',
  'photos',
  'reports',
  'exports',
  'logs'
]
const MAX_ARCHIVE_BYTES = 500 * 1024 * 1024
const MAX_ARCHIVE_FILES = 5000
const MANIFEST_NAME = 'manifest.json'
const DATA_NAME = 'backup.json'
const STAGING_ROOT = '.backup-import'
const AUTO_BACKUP_NAME = '最新完整备份.zip'
// R2-2：按日期命名的历史副本（保留最近 5 份）
const AUTO_DATED_PREFIX = '自动备份-'
const AUTO_KEEP = 5

/** @param {any} buf */
function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex')
}

/** @param {any} name */
function safeRel(name) {
  const rel = String(name || '').replace(/\\/g, '/')
  if (!rel || rel.startsWith('/') || /^[A-Za-z]:/.test(rel)) return null
  if (rel.split('/').includes('..')) return null
  if (!ARCHIVE_DIRS.some(d => rel === d || rel.startsWith(d + '/'))) return null
  return rel
}

/**
 * @param {any} dir
 * @param {any} base
 * @param {any} out
 */
function walkFiles(dir, base, out) {
  if (!fs.existsSync(dir)) return
  const stack = [dir]
  while (stack.length) {
    const current = stack.pop()
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.isFile()) out.push({ full, rel: path.relative(base, full).replace(/\\/g, '/') })
    }
  }
}

/**
 * 生成归档 Buffer。只读，不写盘，单测可直接调。
 * @returns {{buffer:Buffer, manifest:any, stats:{files:number,bytes:number}}}
 */
/** @param {any} o */
function buildArchive({ userDataDir, payload, now = new Date(), password = '' }) {
  /** @type {any[]} */
  const files = []
  for (const dir of ARCHIVE_DIRS) walkFiles(path.join(userDataDir, dir), userDataDir, files)
  if (files.length > MAX_ARCHIVE_FILES) throw new Error(`附件/资料文件超过 ${MAX_ARCHIVE_FILES} 个，请分批导出`)
  let total = 0
  const entries = []
  /** @type {any[]} */
  const manifestFiles = []
  for (const file of files) {
    const rel = safeRel(file.rel)
    if (!rel) continue
    const data = fs.readFileSync(file.full)
    total += data.length
    if (total > MAX_ARCHIVE_BYTES) {
      throw new Error(`完整备份超过 ${MAX_ARCHIVE_BYTES / 1024 / 1024}MB；请分批导出，或先清理不需要的材料`)
    }
    entries.push({ name: rel, data })
    manifestFiles.push({ name: rel, bytes: data.length, sha256: sha256(data) })
  }
  const manifest = {
    format: 'edu-workbench-archive',
    version: 2,
    exportedAt: now.toISOString(),
    files: manifestFiles,
    totalBytes: total,
    // F1：password 给定时，backup.json 是加密信封（AES-256-GCM），恢复时据此提示口令。
    encrypted: password ? true : false,
    // G-1：显式声明这份包是否携带本地静态加密凭据（vault）。
    // 当前备份不含 cryptoVault，字段保持 false；将来若纳入凭据，恢复端据此提示。
    containsCryptoVault: !!(payload && payload.cryptoVault && typeof payload.cryptoVault === 'object'
      && Object.keys(payload.cryptoVault).length > 0),
    // 这些是应用运行时可重新生成/下载的内容，不进入换机包；
    // 业务数据、设置偏好、上传的原始文件都在 backup.json 或 ARCHIVE_DIRS 里。
    excluded: ['models', 'backups', 'attachments-trash', 'diagnostics', 'cache-runtime']
  }
  const dataEntry = password
    ? JSON.stringify(encryptBackupNode(payload, password), null, 2)
    : JSON.stringify(payload, null, 2)
  entries.push({ name: DATA_NAME, data: dataEntry })
  entries.push({ name: MANIFEST_NAME, data: JSON.stringify(manifest, null, 2) })
  return {
    buffer: makeZip(entries, { level: 6, now }),
    manifest,
    stats: { files: manifestFiles.length, bytes: total }
  }
}

/**
 * 流式生成完整备份并直接写盘（P4-4）。
 *
 * 与 buildArchive 同一套格式与 manifest，区别是**不把整包堆进内存**：
 * 文件一个接一个读、压缩、写进 `filePath`，内存峰值由最大的单个文件决定，
 * 而不是「照片 + 材料 + 压缩产物 + 最终 buffer」一起算。调用方仍要写到
 * `.part` 再原子 rename，崩溃中断只会留下一个 `.part`，不会出现半截的正式备份。
 *
 * @returns {Promise<{manifest:any, stats:{files:number,bytes:number}, count:number, totalBytes:number, bytes:number}>}
 */
/** @param {any} o */
async function buildArchiveToFile({ userDataDir, payload, now = new Date(), password = '', filePath }) {
  /** @type {any[]} */
  const files = []
  for (const dir of ARCHIVE_DIRS) walkFiles(path.join(userDataDir, dir), userDataDir, files)
  if (files.length > MAX_ARCHIVE_FILES) throw new Error(`附件/资料文件超过 ${MAX_ARCHIVE_FILES} 个，请分批导出`)

  let total = 0
  /** @type {any[]} */
  const valid = []
  for (const file of files) {
    const rel = safeRel(file.rel)
    if (!rel) continue
    let size = 0
    try { size = fs.statSync(file.full).size } catch (_) {}
    total += size
    valid.push({ ...file, rel })
  }
  if (total > MAX_ARCHIVE_BYTES) {
    throw new Error(`完整备份超过 ${MAX_ARCHIVE_BYTES / 1024 / 1024}MB；请分批导出，或先清理不需要的材料`)
  }

  const dataEntry = password
    ? JSON.stringify(encryptBackupNode(payload, password), null, 2)
    : JSON.stringify(payload, null, 2)
  /** @type {any[]} */
  const manifestFiles = []
  const manifest = {
    format: 'edu-workbench-archive',
    version: 2,
    exportedAt: now.toISOString(),
    files: manifestFiles,
    totalBytes: total,
    encrypted: password ? true : false,
    // P0-4：口令加密当前只作用于 backup.json 数据文件；附件/照片/资料库仍以原文件
    // 打包。字段如实声明，UI 据此把范围说清，不再让用户误以为"整包加密"。
    encryptionScope: password ? 'data-only' : 'none',
    containsCryptoVault: !!(payload && payload.cryptoVault && typeof payload.cryptoVault === 'object'
      && Object.keys(payload.cryptoVault).length > 0),
    excluded: ['models', 'backups', 'attachments-trash', 'diagnostics', 'cache-runtime']
  }

  async function* entries() {
    for (const file of valid) {
      const data = await fs.promises.readFile(file.full)
      manifestFiles.push({ name: file.rel, bytes: data.length, sha256: sha256(data) })
      yield { name: file.rel, data }
    }
    yield { name: DATA_NAME, data: dataEntry }
    yield { name: MANIFEST_NAME, data: JSON.stringify(manifest, null, 2) }
  }

  try {
    const r = await makeZipToFile(entries(), filePath, { level: 6, now })
    return { manifest, stats: { files: manifestFiles.length, bytes: total }, ...r }
  } catch (error) {
    // 失败时清掉写了一半的 .part：调用方若还要原子 rename，不能留一个半截包。
    try { fs.rmSync(filePath, { force: true }) } catch (_) {}
    throw error
  }
}

/**
 * @param {any} userDataDir
 * @param {any} stagingId
 */
function stagingPath(userDataDir, stagingId) {
  if (!/^[A-Za-z0-9-]{8,80}$/.test(String(stagingId || ''))) return null
  const root = path.resolve(userDataDir, STAGING_ROOT)
  const target = path.resolve(root, String(stagingId))
  return isInsideDir(target, root) ? target : null
}

/**
 * 读取 ZIP 并把文件解到临时目录；不直接覆盖 userData。
 * @returns {{data:any, manifest:any, stagingId:string, stats:{files:number,bytes:number}, missing?:string[], encrypted?:boolean}}
 */
/** @param {any} o */
function stageArchive({ buffer, userDataDir, stagingId = crypto.randomUUID() }) {
  const entries = readZip(buffer)
  if (!entries.length) throw new Error('这不是一个有效的完整备份 ZIP')
  const dataEntry = entries.find(e => e.name === DATA_NAME)
  if (!dataEntry) throw new Error('完整备份里缺少 backup.json')
  let data
  try {
    data = JSON.parse(dataEntry.data.toString('utf8'))
  } catch (error) {
    throw new Error('完整备份里的 backup.json 读不出来', { cause: error })
  }
  const stage = stagingPath(userDataDir, stagingId)
  if (!stage) throw new Error('导入暂存目录无效')
  fs.mkdirSync(stage, { recursive: true })
  let files = 0
  let bytes = 0
  const present = new Set()
  try {
    for (const entry of entries) {
      if (entry.name === DATA_NAME || entry.name === MANIFEST_NAME) continue
      const rel = safeRel(entry.name)
      if (!rel) continue
      const target = path.resolve(stage, rel)
      if (!isInsideDir(target, stage)) continue
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, entry.data)
      present.add(rel)
      files += 1
      bytes += entry.data.length
    }
    let manifest = null
    const mEntry = entries.find(e => e.name === MANIFEST_NAME)
    if (mEntry) {
      try { manifest = JSON.parse(mEntry.data.toString('utf8')) } catch (_) { manifest = null }
    }
    // F1：manifest.encrypted 时，data 是加密信封（渲染层用 WebCrypto 的 decryptBackup 解），
    // 这里不做解密 —— 只如实标记，让调用方先问口令。
    const encrypted = !!(manifest && manifest.encrypted)
    const missing = (encrypted ? [] : (Array.isArray(data.attachments) ? data.attachments : []))
      .map((/** @type {any} */ a) => a && a.storedName)
      .filter(Boolean)
      .filter((/** @type {any} */ rel) => !present.has(rel))
    return {
      data,
      manifest,
      stagingId,
      stats: { files, bytes },
      missing,
      encrypted,
      containsCryptoVault: !!(manifest && manifest.containsCryptoVault)
    }
  } catch (error) {
    try { fs.rmSync(stage, { recursive: true, force: true }) } catch (_) {}
    throw error
  }
}

/**
 * 把暂存文件搬到正式目录。先移走旧目录，失败时尽力回滚。
 * @returns {{ok:boolean, stats:{files:number,bytes:number}, error?:string}}
 */
/** @param {any} o */
function commitArchive({ userDataDir, stagingId }) {
  const stage = stagingPath(userDataDir, stagingId)
  if (!stage || !fs.existsSync(stage)) return { ok: false, stats: { files: 0, bytes: 0 }, error: '导入暂存目录已不存在' }
  const oldRoot = path.join(userDataDir, STAGING_ROOT, `old-${stagingId}`)
  const moved = []
  let files = 0
  let bytes = 0
  try {
    for (const dir of ARCHIVE_DIRS) {
      const source = path.join(stage, dir)
      if (!fs.existsSync(source)) continue
      const target = path.join(userDataDir, dir)
      const backup = path.join(oldRoot, dir)
      fs.mkdirSync(path.dirname(backup), { recursive: true })
      if (fs.existsSync(target)) {
        fs.renameSync(target, backup)
        moved.push({ target, backup, hadOld: true })
      } else {
        moved.push({ target, backup, hadOld: false })
      }
      fs.renameSync(source, target)
      files += countFiles(target)
      bytes += sizeFiles(target)
    }
    fs.rmSync(stage, { recursive: true, force: true })
    fs.rmSync(oldRoot, { recursive: true, force: true })
    return { ok: true, stats: { files, bytes } }
  } catch (error) {
    for (const m of moved.reverse()) {
      try {
        if (fs.existsSync(m.target)) fs.rmSync(m.target, { recursive: true, force: true })
        if (m.hadOld && fs.existsSync(m.backup)) fs.renameSync(m.backup, m.target)
      } catch (_) {}
    }
    return { ok: false, stats: { files: 0, bytes: 0 }, error: error && error.message ? error.message : String(error) }
  }
}

/** @param {any} dir */
function countFiles(dir) {
  if (!fs.existsSync(dir)) return 0
  let n = 0
  const stack = [dir]
  while (stack.length) {
    const d = stack.pop()
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) stack.push(path.join(d, e.name))
      else if (e.isFile()) n += 1
    }
  }
  return n
}

/** @param {any} dir */
function sizeFiles(dir) {
  if (!fs.existsSync(dir)) return 0
  let n = 0
  const stack = [dir]
  while (stack.length) {
    const d = stack.pop()
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name)
      if (e.isDirectory()) stack.push(full)
      else if (e.isFile()) {
        try { n += fs.statSync(full).size } catch (_) {}
      }
    }
  }
  return n
}

/** @param {any} o */
function discardArchive({ userDataDir, stagingId }) {
  const stage = stagingPath(userDataDir, stagingId)
  if (stage) {
    try { fs.rmSync(stage, { recursive: true, force: true }) } catch (_) {}
  }
  return { ok: true }
}

/** @param {any} deps */
function registerBackupArchiveIpc({ ipcMain, assertTrusted, userDataDir, dialog, getWindow }) {
  const ch = (/** @type {any} */ name) => `backup:${name}`

  ipcMain.handle(ch('exportArchive'), async (/** @type {any} */ event, /** @type {any} */ payload, /** @type {any} */ options) => {
    assertTrusted(event, 'backup:exportArchive')
    try {
      const password = (options && typeof options === 'object' && options.password) || ''
      const suggested = (options && options.filename) || `辅导员工作平台-完整备份-${new Date().toISOString().slice(0, 10)}.zip`
      const r = await dialog.showSaveDialog(getWindow(), {
        defaultPath: suggested,
        filters: [{ name: '完整备份 ZIP', extensions: ['zip'] }]
      })
      if (r.canceled || !r.filePath) return { ok: false, canceled: true }
      const temp = r.filePath + '.part'
      try {
        const { stats } = await buildArchiveToFile({
          userDataDir: userDataDir(), payload, password, filePath: temp
        })
        await fs.promises.rename(temp, r.filePath)
        return { ok: true, path: r.filePath, stats }
      } catch (error) {
        try { fs.rmSync(temp, { force: true }) } catch (_) {}
        throw error
      }
    } catch (error) {
      return { ok: false, error: error && error.message ? error.message : String(error) }
    }
  })

  /**
   * 自动备份走 ZIP：有附件时不再写“看起来完整、其实没有材料”的 JSON。
   * 目录只接受调用方给的 backupDir 或 userData/backups；不接受任意路径写入。
   */
  ipcMain.handle(ch('autoExportArchive'), async (/** @type {any} */ event, /** @type {any} */ payload, /** @type {any} */ options) => {
    assertTrusted(event, 'backup:autoExportArchive')
    try {
      // P0-5：落点闸门——只写默认备份目录或「用户亲手选过/本应用写过」的目录。
      const picked = resolveArchiveAutoDir({ userDataDir: userDataDir(), requested: options && options.dir })
      if (!picked.ok) return { ok: false, dir: picked.dir, error: picked.error }
      const targetDir = picked.dir
      fs.mkdirSync(targetDir, { recursive: true })
      // 只保留一份自动完整备份：同名原子替换，不再生成时间戳副本。
      const file = path.join(targetDir, AUTO_BACKUP_NAME)
      const temp = file + '.part'
      let stats = { files: 0, bytes: 0 }
      try {
        const result = await buildArchiveToFile({ userDataDir: userDataDir(), payload, filePath: temp })
        stats = result.stats
        await fs.promises.rename(temp, file)
        // R2-2：除同名最新份外，再留一份按日期命名的副本，保留最近 5 份——
        // 最新份永远可恢复，历史份兜住"今天这份恰好坏了"的情况。
        const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
        const dated = path.join(targetDir, `${AUTO_DATED_PREFIX}${stamp}.zip`)
        try { fs.copyFileSync(file, dated) } catch (_) {}
        try {
          const datedFiles = fs.readdirSync(targetDir)
            .filter((/** @type {string} */ n) => n.startsWith(AUTO_DATED_PREFIX) && n.endsWith('.zip'))
            .sort()
            .reverse()
          for (const name of datedFiles.slice(AUTO_KEEP)) {
            try { fs.unlinkSync(path.join(targetDir, name)) } catch (_) {}
          }
        } catch (_) {}
      } catch (error) {
        try { fs.rmSync(temp, { force: true }) } catch (_) {}
        throw error
      }
      // 旧版自动备份是「最新备份.json + 时间戳 JSON」，现在只保留这一份完整 ZIP。
      // 只清应用自己的旧命名；用户在同一个目录里手工放的其它文件不动。
      try {
        for (const name of fs.readdirSync(targetDir)) {
          if (name === '最新备份.json' || (name.startsWith('辅导员工作平台-自动备份-') && name.endsWith('.json'))) {
            try { fs.unlinkSync(path.join(targetDir, name)) } catch (_) {}
          }
        }
      } catch (_) {}
      return { ok: true, dir: targetDir, path: file, stats }
    } catch (error) {
      return { ok: false, error: error && error.message ? error.message : String(error) }
    }
  })

  ipcMain.handle(ch('importArchive'), async (/** @type {any} */ event) => {
    assertTrusted(event, 'backup:importArchive')
    try {
      const r = await dialog.showOpenDialog(getWindow(), {
        properties: ['openFile'],
        filters: [{ name: '完整备份 ZIP', extensions: ['zip'] }]
      })
      if (r.canceled || !r.filePaths?.length) return { ok: false, canceled: true }
      const buffer = await fs.promises.readFile(r.filePaths[0])
      if (buffer.length > MAX_ARCHIVE_BYTES) return { ok: false, error: '完整备份超过 500MB，请分批导入' }
      const staged = stageArchive({ buffer, userDataDir: userDataDir() })
      return { ok: true, ...staged }
    } catch (error) {
      return { ok: false, error: error && error.message ? error.message : String(error) }
    }
  })

  ipcMain.handle(ch('commitArchive'), (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event, 'backup:commitArchive')
    return commitArchive({ userDataDir: userDataDir(), stagingId: payload && payload.stagingId })
  })

  ipcMain.handle(ch('discardArchive'), (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event, 'backup:discardArchive')
    return discardArchive({ userDataDir: userDataDir(), stagingId: payload && payload.stagingId })
  })
}

/**
 * P0-6：启动清扫——把超过 24 小时仍留在暂存根目录的旧导入目录整树删掉。
 * 正常导入在 discard/commit 里即时清理；这里兜底"应用在导入中途被杀"留下的明文残留。
 * @param {any} userDataDir
 * @param {{now?:number, fsImpl?:any}} [o]
 */
function sweepStagingRoot(userDataDir, { now = Date.now(), fsImpl = fs } = {}) {
  const root = path.resolve(String(userDataDir || ''), STAGING_ROOT)
  let removed = 0
  try {
    if (!fsImpl.existsSync(root)) return { ok: true, removed }
    for (const name of fsImpl.readdirSync(root)) {
      const target = path.resolve(root, String(name))
      if (!isInsideDir(target, root)) continue
      let mtime = 0
      try { mtime = fsImpl.statSync(target).mtimeMs } catch (_) { continue }
      if (now - mtime < 24 * 3600 * 1000) continue
      try {
        fsImpl.rmSync(target, { recursive: true, force: true })
        removed += 1
      } catch (_) { /* 占用中的目录跳过，下次启动再清 */ }
    }
  } catch (_) { /* 扫不了不阻塞启动 */ }
  return { ok: true, removed }
}

module.exports = {
  registerBackupArchiveIpc,
  buildArchive,
  buildArchiveToFile,
  stageArchive,
  commitArchive,
  discardArchive,
  sweepStagingRoot,
  ARCHIVE_DIRS,
  MAX_ARCHIVE_BYTES,
  MAX_ARCHIVE_FILES
}
