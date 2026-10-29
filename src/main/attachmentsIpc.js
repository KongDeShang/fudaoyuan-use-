/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 记录材料（附件）的主进程落盘层。
 *
 * 与政策/竞赛附件的区别：
 *   · 这里的 owner 是**一条业务记录**（荣誉/竞赛/资助/党团/班会），不是整个模块；
 *   · 一条记录可以挂多个文件，所以目录按 owner 分开，元数据在渲染层 store；
 *   · 删除只是移到 `attachments-trash/`，30 天内可恢复；记录删除不硬删文件；
 *   · 文件不返回绝对路径，打开/定位都由主进程拼。
 *
 * 目录：
 *   userData/attachments/<ownerType>/<ownerId>/<uuid>.<ext>
 *   userData/attachments-trash/<ownerType>/<ownerId>/<uuid>.<ext>
 *
 * 白名单、64MB、文件名净化取自 docsIpc —— 一整套规则只有一个实现。
 */
const path = require('path')
const fs = require('fs')
const { randomUUID, createHash } = require('crypto')
const { shell } = require('electron')
const { isAllowedExt, extOf, MAX_BYTES, safeFileName } = require('./docsIpc')
const { createBlobStore } = require('./cadre/blobStore')
const { isInsideDir } = require('./trust')
const { makeZip } = require('./zip')

/** 只允许这八类记录挂材料；v3 再扩班级荣誉。 */
const OWNER_TYPES = new Set([
  'comp.award', 'comp.work', 'honor', 'finance', 'party', 'meeting',
  'reviewRound', 'partyMeeting'
])
/** 一条记录最多 30 个文件 / 200MB，防止一次上传把磁盘和备份拖垮。 */
const MAX_FILES_PER_OWNER = 30
const MAX_BYTES_PER_OWNER = 200 * 1024 * 1024
/** ownerId 只允许稳定 id 字符，不能带路径分隔符。 */
const OWNER_ID_RE = /^[A-Za-z0-9_-]{1,80}$/
/** 附件落盘用 uuid 名：显示名在元数据里，目录被误发时不泄露学生姓名。 */
const SAFE_EXT_RE = /^[A-Za-z0-9]+$/
/** 评议包（§8.8）固定目录白名单：材料只能落进这四个目录，越界一律归「结果公示」。 */
const REVIEW_DIRS = new Set(['02-评议表', '03-现场照片', '04-结果公示', '05-学生材料'])

/** @param {string} name */
function safeDisplayName(name) {
  const base = path.basename(String(name || '').replace(/\\/g, '/'))
  const cleaned = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
  return cleaned || 'file'
}

/** @param {string} root @param {string} target */
function isInside(root, target) {
  return isInsideDir(target, root)
}

/**
 * @param {Object} deps
 * @param {import('electron').IpcMain} deps.ipcMain
 * @param {(event:any, channel?:string) => void} deps.assertTrusted
 * @param {() => string} deps.userDataDir
 * @param {(p:string) => Promise<string>} [deps.openPath]
 * @param {(p:string) => void} [deps.revealPath]
 * @param {{ showSaveDialog?: Function }} [deps.dialog]
 */
function registerAttachmentsIpc({ ipcMain, assertTrusted, userDataDir, openPath, revealPath, dialog }) {
  const open = openPath || ((p) => shell.openPath(p))
  const reveal = revealPath || ((p) => shell.showItemInFolder(p))
  const root = () => path.join(userDataDir(), 'attachments')
  const trashRoot = () => path.join(userDataDir(), 'attachments-trash')
  const openRoot = () => path.join(userDataDir(), 'attachments-open')
  const blobStore = createBlobStore({ dir: userDataDir() })
  const ch = (/** @type {string} */ name) => `attachments:${name}`

  /** @param {string} ownerType @param {string} ownerId */
  function ownerDir(ownerType, ownerId) {
    if (!OWNER_TYPES.has(ownerType)) throw new Error('不支持的记录类型')
    if (!OWNER_ID_RE.test(String(ownerId || ''))) throw new Error('记录 id 无效')
    return path.join(root(), ownerType, String(ownerId))
  }

  /** 把相对 storedName 解析到 attachments/ 内；越界、绝对路径都返回 null。 */
  function resolveStored(/** @type {string} */ storedName) {
    const raw = String(storedName || '').replace(/\\/g, '/')
    if (!raw || raw.startsWith('/') || /^[A-Za-z]:/.test(raw) || raw.split('/').includes('..')) return null
    const target = path.resolve(root(), raw)
    return isInside(root(), target) ? target : null
  }

  function resolveTrash(/** @type {string} */ storedName) {
    const raw = String(storedName || '').replace(/\\/g, '/')
    if (!raw || raw.startsWith('/') || /^[A-Za-z]:/.test(raw) || raw.split('/').includes('..')) return null
    const target = path.resolve(trashRoot(), raw)
    return isInside(trashRoot(), target) ? target : null
  }

  /** @param {string} storedName */
  function isBlobName(storedName) {
    return /^_blobs\/[0-9a-f]{64}$/i.test(String(storedName || '').replace(/\\/g, '/'))
  }

  /** @param {string} storedName */
  function shaFromBlobName(storedName) {
    const match = String(storedName || '').replace(/\\/g, '/').match(/^_blobs\/([0-9a-f]{64})$/i)
    return match ? match[1].toLowerCase() : ''
  }

  /** @param {any} payload @param {string} storedName */
  function resolveReference(payload, storedName) {
    return blobStore.findReference({
      fileId: String(payload && payload.fileId || ''),
      sha256: String(payload && payload.sha256 || shaFromBlobName(storedName)),
      ownerType: String(payload && payload.ownerType || ''),
      ownerId: String(payload && payload.ownerId || ''),
      name: String(payload && payload.name || '')
    })
  }

  /** @param {any} reference @param {string} storedName */
  function openAlias(reference, storedName) {
    const sha = String(reference && reference.sha256 || shaFromBlobName(storedName))
    const name = safeDisplayName(reference && reference.name || 'file')
    const ext = extOf(name)
    if (!isAllowedExt(name) || !SAFE_EXT_RE.test(ext)) throw new Error('不支持的文件类型，已拒绝打开')
    const source = resolveStored(storedName)
    if (!source || !fs.existsSync(source)) throw new Error('文件已不在本机（可能被手动删除或清理过）')
    const dir = openRoot()
    fs.mkdirSync(dir, { recursive: true })
    const target = path.join(dir, `${sha}.${ext}`)
    if (!fs.existsSync(target)) fs.copyFileSync(source, target)
    return target
  }

  /** 统计 owner 目录中真实文件数与总字节；不跟随符号链接。 */
  /** @param {string} ownerDirPath */
  function ownerStats(ownerDirPath) {
    let files = 0
    let bytes = 0
    const stack = [ownerDirPath]
    while (stack.length) {
      const dir = /** @type {string} */ (stack.pop())
      if (!dir || !fs.existsSync(dir)) continue
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) stack.push(full)
        else if (entry.isFile()) {
          files += 1
          try { bytes += fs.statSync(full).size } catch (_) {}
        }
      }
    }
    return { files, bytes }
  }

  ipcMain.handle(ch('addFile'), async (event, payload) => {
    assertTrusted(event, 'attachments:addFile')
    const ownerType = String(payload && payload.ownerType || '')
    const ownerId = String(payload && payload.ownerId || '')
    const name = safeDisplayName(payload && payload.name)
    const ext = extOf(name)
    if (!isAllowedExt(name) || !SAFE_EXT_RE.test(ext)) {
      throw new Error(`不支持的文件类型：${ext ? '.' + ext : '（无扩展名）'}`)
    }
    const raw = payload && payload.buffer
    if (!raw) throw new Error('缺少文件内容')
    let data
    try {
      data = Buffer.from(raw)
    } catch (error) {
      throw new Error('文件内容无效', { cause: error })
    }
    if (!data.length) throw new Error('文件是空的')
    if (data.length > MAX_BYTES) throw new Error(`文件过大（上限 ${MAX_BYTES / 1024 / 1024}MB）`)

    const dir = ownerDir(ownerType, ownerId)
    const legacyStats = ownerStats(dir)
    const refStats = blobStore.ownerUsage(ownerType, ownerId)
    const stats = {
      files: legacyStats.files + refStats.files,
      bytes: legacyStats.bytes + refStats.bytes
    }
    if (stats.files >= MAX_FILES_PER_OWNER) {
      throw new Error(`这条记录已有 ${MAX_FILES_PER_OWNER} 个材料，请先清理或合并`)
    }
    if (stats.bytes + data.length > MAX_BYTES_PER_OWNER) {
      throw new Error(`这条记录的材料超过 ${MAX_BYTES_PER_OWNER / 1024 / 1024}MB，请先清理`)
    }

    const sha256 = createHash('sha256').update(data).digest('hex')
    const committed = blobStore.commitBuffer(sha256, data)
    if (!committed.ok) throw new Error(committed.reason || '附件写入失败')
    const requestedFileId = String(payload && payload.fileId || '')
    const fileId = /^[A-Za-z0-9_-]{1,100}$/.test(requestedFileId) ? requestedFileId : randomUUID()
    const referenced = blobStore.addReference({
      fileId,
      sha256,
      ownerType,
      ownerId,
      name,
      ext,
      bytes: data.length
    })
    if (!referenced.ok) throw new Error(referenced.reason || '附件引用写入失败')
    return {
      ok: true,
      id: String(referenced.reference?.fileId || fileId),
      storedName: `_blobs/${sha256}`,
      name,
      ext,
      bytes: data.length,
      sha256,
      deduplicated: referenced.deduplicated === true
    }
  })

  ipcMain.handle(ch('readFile'), async (event, payload) => {
    assertTrusted(event, 'attachments:readFile')
    const storedName = String(payload && payload.storedName || '')
    const target = resolveStored(storedName)
    if (!target) throw new Error('路径越界')
    const blob = isBlobName(storedName)
    const reference = resolveReference(payload, storedName)
    const displayName = String(reference && reference.name || payload && payload.name || '')
    if (!blob && !isAllowedExt(target)) throw new Error('不支持的文件类型')
    if (blob && (!displayName || !isAllowedExt(displayName))) throw new Error('不支持的文件类型')
    let stat
    try { stat = await fs.promises.stat(target) } catch (error) {
      throw new Error('文件已不在本机（可能被手动删除或清理过）', { cause: error })
    }
    if (!stat.isFile()) throw new Error('附件不是文件')
    if (stat.size > MAX_BYTES) {
      throw new Error(`文件过大（${Math.round(stat.size / 1024 / 1024)}MB），无法内嵌预览`)
    }
    const data = await fs.promises.readFile(target)
    return { ok: true, data, size: data.length, ext: blob ? extOf(displayName) : extOf(target) }
  })

  ipcMain.handle(ch('openFile'), async (event, payload) => {
    assertTrusted(event, 'attachments:openFile')
    const storedName = String(payload && payload.storedName || '')
    const target = resolveStored(storedName)
    if (!target) throw new Error('路径越界')
    const targetToOpen = isBlobName(storedName)
      ? openAlias(resolveReference(payload, storedName), storedName)
      : target
    if (!isBlobName(storedName) && !isAllowedExt(target)) throw new Error('不支持的文件类型，已拒绝打开')
    if (!fs.existsSync(targetToOpen)) throw new Error('文件已不在本机（可能被手动删除或清理过）')
    const err = await open(targetToOpen)
    if (err) throw new Error(String(err))
    return { ok: true }
  })

  ipcMain.handle(ch('revealFile'), async (event, payload) => {
    assertTrusted(event, 'attachments:revealFile')
    const storedName = String(payload && payload.storedName || '')
    const target = resolveStored(storedName)
    if (!target) throw new Error('路径越界')
    if (!fs.existsSync(target)) throw new Error('文件已不在本机（可能被手动删除或清理过）')
    reveal(isBlobName(storedName) ? openAlias(resolveReference(payload, storedName), storedName) : target)
    return { ok: true }
  })

  /**
   * 删除 = 移到 attachments-trash；元数据由渲染层软删除。
   * 不 unlink，保证 30 天内可恢复。
   */
  ipcMain.handle(ch('deleteFile'), async (event, payload) => {
    assertTrusted(event, 'attachments:deleteFile')
    const storedName = String(payload && payload.storedName || '')
    const target = resolveStored(storedName)
    if (!target) throw new Error('路径越界')
    if (isBlobName(storedName)) {
      const reference = resolveReference(payload, storedName)
      if (!reference) return { ok: true, storedName, kept: true }
      const removed = blobStore.removeReference(reference.fileId)
      if (!removed.ok) throw new Error(removed.reason || '删除附件引用失败')
      if (Number(removed.activeReferences) > 0) return { ok: true, storedName, kept: true }
    }
    if (!fs.existsSync(target)) throw new Error('文件已不在本机（可能被手动删除或清理过）')
    const trash = resolveTrash(storedName)
    if (!trash) throw new Error('路径越界')
    await fs.promises.mkdir(path.dirname(trash), { recursive: true })
    let dest = trash
    if (fs.existsSync(dest)) dest = `${trash}.${Date.now()}`
    try {
      await fs.promises.rename(target, dest)
    } catch (_) {
      await fs.promises.copyFile(target, dest)
      await fs.promises.unlink(target)
    }
    return { ok: true, storedName }
  })

  ipcMain.handle(ch('restoreFile'), async (event, payload) => {
    assertTrusted(event, 'attachments:restoreFile')
    const storedName = String(payload && payload.storedName || '')
    const target = resolveStored(storedName)
    const trash = resolveTrash(storedName)
    if (!target || !trash) throw new Error('路径越界')
    if (fs.existsSync(target)) throw new Error('原位置已有同名文件，无法自动恢复')
    if (!fs.existsSync(trash)) throw new Error('回收站里没有这个文件')
    await fs.promises.mkdir(path.dirname(target), { recursive: true })
    try {
      await fs.promises.rename(trash, target)
    } catch (_) {
      await fs.promises.copyFile(trash, target)
      await fs.promises.unlink(trash)
    }
    if (isBlobName(storedName)) {
      const reference = resolveReference(payload, storedName)
      if (reference) blobStore.restoreReference(reference.fileId)
    }
    return { ok: true, storedName }
  })

  /** 只给 30 天清理用：直接 unlink，不进 trash。 */
  ipcMain.handle(ch('purgeFile'), async (event, payload) => {
    assertTrusted(event, 'attachments:purgeFile')
    const storedName = String(payload && payload.storedName || '')
    const target = resolveStored(storedName)
    if (!target) throw new Error('路径越界')
    if (isBlobName(storedName)) {
      const active = blobStore.referencesForSha(shaFromBlobName(storedName))
        .filter((reference) => !reference.deletedAt)
      if (active.length) return { ok: true, kept: true }
    }
    try {
      await fs.promises.unlink(target)
    } catch (error) {
      if (error && error.code !== 'ENOENT') throw error
    }
    return { ok: true }
  })

  /**
   * 渲染层拿这份“实际存在”清单做缺失判断；不理解元数据，也不返回绝对路径。
   * 只列 attachments/ 根下真实文件，不列 trash。
   */
  ipcMain.handle(ch('listPresent'), async (event) => {
    assertTrusted(event, 'attachments:listPresent')
    const base = root()
    if (!fs.existsSync(base)) return []
    const out = []
    const stack = [base]
    while (stack.length) {
      const dir = /** @type {string} */ (stack.pop())
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) stack.push(full)
        else if (entry.isFile()) {
          const relative = path.relative(base, full).replace(/\\/g, '/')
          if (!relative.startsWith('_staging/')) out.push(relative)
        }
      }
    }
    return out
  })

  /**
   * 导出“一人一档 / 评议包”这类材料包。
   * 渲染层只传附件元数据与说明，不传绝对路径；主进程重新解析并校验后再装 ZIP。
   */
  ipcMain.handle(ch('exportPackage'), async (event, payload) => {
    assertTrusted(event, 'attachments:exportPackage')
    const data = payload && typeof payload === 'object' ? payload : {}
    const rawEntries = Array.isArray(data.entries) ? data.entries : []
    const review = data.layout === 'review'
    if (rawEntries.length > 500) throw new Error('材料包条目过多（最多 500 个文件）')
    if (!dialog || typeof dialog.showSaveDialog !== 'function') throw new Error('当前环境不支持材料包导出')

    const zipEntries = []
    const exported = []
    const missing = []
    const usedNames = new Set()
    let totalBytes = 0
    for (const item of rawEntries) {
      const ownerType = String(item && item.ownerType || '')
      const ownerId = String(item && item.ownerId || '')
      if (!OWNER_TYPES.has(ownerType) || !OWNER_ID_RE.test(ownerId)) continue
      const storedName = String(item && item.storedName || '')
      const target = resolveStored(storedName)
      if (!target || !fs.existsSync(target)) {
        missing.push({ name: String(item && item.name || '未命名文件'), ownerType, ownerId })
        continue
      }
      let stat
      try { stat = fs.statSync(target) } catch (_) { stat = null }
      if (!stat || !stat.isFile()) {
        missing.push({ name: String(item && item.name || '未命名文件'), ownerType, ownerId })
        continue
      }
      if (totalBytes + stat.size > MAX_BYTES * 8) throw new Error('材料包超过 512MB，请分批导出')
      const displayName = safeFileName(item.name || path.basename(target))
      let entryName
      if (review) {
        const dir = REVIEW_DIRS.has(String(item.dir || '')) ? String(item.dir) : '04-结果公示'
        entryName = `${dir}/${displayName}`
      } else {
        entryName = `材料/${ownerType}/${ownerId}/${displayName}`
      }
      let suffix = 2
      while (usedNames.has(entryName)) {
        const ext = path.extname(entryName)
        entryName = `${entryName.slice(0, entryName.length - ext.length)}-${suffix}${ext}`
        suffix += 1
      }
      usedNames.add(entryName)
      const buffer = fs.readFileSync(target)
      totalBytes += buffer.length
      zipEntries.push({ name: entryName, data: buffer })
      exported.push({
        name: String(item.name || path.basename(target)),
        category: String(item.category || ''),
        ownerType,
        ownerId,
        file: entryName
      })
    }

    const summary = data.summary && typeof data.summary === 'object' ? data.summary : {}
    const readme = {
      format: review ? 'edu-workbench-review-package' : 'edu-workbench-material-package',
      version: 1,
      exportedAt: new Date().toISOString(),
      ...summary,
      files: exported,
      missing
    }
    if (review) {
      // 评议包固定结构：00-说明 / 01-结果 CSV / 02-06 材料与缺失清单。
      zipEntries.unshift({ name: '00-说明.json', data: JSON.stringify(readme, null, 2) })
      zipEntries.unshift({ name: '01-评议结果.csv', data: String(data.csv || '') })
      zipEntries.push({ name: '06-缺失清单.txt', data: String(data.missingText || '') })
    } else {
      zipEntries.unshift({
        name: '说明.json',
        data: JSON.stringify(readme, null, 2)
      })
      zipEntries.unshift({
        name: '说明.txt',
        data: [
          '辅导员工作平台 · 材料包',
          `导出时间：${new Date().toLocaleString()}`,
          `文件：${exported.length} 个${missing.length ? `（缺失 ${missing.length} 个）` : ''}`,
          '说明.json 里有每条材料的归属与分类。',
          ''
        ].join('\n')
      })
    }
    const buffer = makeZip(zipEntries)
    const defaultName = safeFileName(data.fileName || (review ? '评议包.zip' : '材料包.zip'))
    const save = await dialog.showSaveDialog({
      title: '导出材料包',
      defaultPath: defaultName.endsWith('.zip') ? defaultName : `${defaultName}.zip`,
      filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }]
    })
    if (!save || save.canceled || !save.filePath) return { ok: false, canceled: true }
    await fs.promises.writeFile(save.filePath, buffer)
    return { ok: true, path: save.filePath, files: exported.length, missing, bytes: buffer.length }
  })

  /** 启动/手动清理：只删 30 天前的 trash 文件；返回删除数量。 */
  ipcMain.handle(ch('purgeTrash'), async (event, payload) => {
    assertTrusted(event, 'attachments:purgeTrash')
    const before = Number(payload && payload.beforeMs) || (Date.now() - 30 * 24 * 60 * 60 * 1000)
    const base = trashRoot()
    if (!fs.existsSync(base)) return { ok: true, removed: 0 }
    let removed = 0
    const stack = [base]
    while (stack.length) {
      const dir = /** @type {string} */ (stack.pop())
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) stack.push(full)
        else if (entry.isFile()) {
          try {
            if (fs.statSync(full).mtimeMs < before) {
              fs.unlinkSync(full)
              removed += 1
            }
          } catch (_) {}
        }
      }
    }
    return { ok: true, removed }
  })
}

module.exports = {
  registerAttachmentsIpc,
  OWNER_TYPES,
  MAX_FILES_PER_OWNER,
  MAX_BYTES_PER_OWNER,
  OWNER_ID_RE
}
