/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 备份文件本身：叫什么名字、怎么读、读不出来怎么说话（批次六 · 8a/8b）。
 *
 * ## 为什么从 backupIpc.js 里拆出来
 *
 * 这三件事（命名、体积闸门 + 解析、errno 翻人话）原本在 `backupIpc.js` 里，
 * 而批次六 · 8b 的「旧数据检测」（`recoverScan.js`）要扫的**正是同一批文件**：
 * 认哪个名字算我们的、读进来怎么判、坏了怎么报 —— 任何一条在那边重写一遍，
 * 就会出现"导入时拒绝的文件、恢复时当成宝贝推荐给你"这种自相矛盾。
 *
 * 拆成叶子模块是为了断开循环依赖：`recoverScan` 需要这里，
 * `backupIpc` 也需要这里；如果 `recoverScan` 反过来去 `require('./backupIpc')`，
 * CommonJS 的循环会把 `module.exports` 拿成半成品（见 backupIpc 末尾的赋值），
 * 于是结构解构出一堆 undefined —— 而且只在某一种加载顺序下出错。
 *
 * `backupIpc.js` 仍然把这些名字**原样再导出**，它的对外接口没有变。
 */
const nodePath = require('path')
const nodeFs = require('fs')

/** 轮转文件的前缀。清理时**只认这个名字**，见 backupIpc.rotateBackups。 */
const BACKUP_PREFIX = '辅导员工作平台-自动备份-'
/** 固定入口（F2）：每次同时更新，永远指向最新那一份 */
const LATEST_BACKUP_NAME = '最新备份.json'

/**
 * 读备份文件的体积上限。
 *
 * 读一份备份是 `readFile` 全量读进来再 `JSON.parse` —— 一个被点错的大文件
 * （视频、数据库备份、镜像）会先把内存吃满再抛一个栈里全是 JSON.parse 的异常，
 * 用户看到的是"导入卡住然后崩了"。本应用的真实备份量级在 MB 以内，64MB 之上
 * 一定不是本应用导出的东西，早点说清楚比让它跑到底强。
 *
 * 这个名字叫 IMPORT 是历史原因（最初只有「导入数据」用得上）；
 * 现在「回滚到更新前」与「旧数据检测」共用同一个闸门 —— 那正是抽到这里的意义。
 */
const MAX_IMPORT_BYTES = 64 * 1024 * 1024

/** 把 fs 的报错翻译成用户看得懂的一句话（原始 message 只有 errno 和路径） */
/** @param {any} error
 * @param {any} dir */
function readableFsError(error, dir) {
  const code = error && error.code
  if (code === 'EACCES' || code === 'EPERM') return `没有权限写入「${dir}」`
  if (code === 'ENOENT') return `目录不存在且无法创建：「${dir}」`
  if (code === 'ENOSPC') return `磁盘空间不足，写不进「${dir}」`
  if (code === 'EROFS') return `「${dir}」是只读的（比如只读的 U 盘或光盘）`
  return `${(error && error.message) || error}`
}

/**
 * 读一份备份文件 → 解析成对象。
 *
 * 「导入数据」「回滚到更新前」「旧数据检测」读的是**同一种文件**（同一个导出格式），
 * 所以体积闸门、报错话术只能有一份 —— 三边各写一遍的话，一处加了上限、
 * 另一处没加，就会在没加的那条路上留一个能把内存吃满的入口。
 *
 * 先看体积再读：readFile 会把整个文件吃进内存，点错一个大文件就是先卡死
 * 再抛一个 JSON.parse 的异常，用户完全看不出发生了什么。
 *
 * 返回写成带可选字段的**单一形状**（本项目定式）：写成 ok 联合时，
 * 调用方 `read.data` / `read.error` 都会因「另一支没有这个字段」报错。
 *
 * @param {string} file
 * @param {{fs?:Record<string, any>}} [o]
 * @returns {{ok:boolean, data?:any, error?:string}}
 */
function readBackupFile(file, { fs = nodeFs } = {}) {
  let size
  try {
    size = fs.statSync(file).size
  } catch (error) {
    return { ok: false, error: readableFsError(error, file) }
  }
  if (size > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `文件过大（${(size / 1024 / 1024).toFixed(1)}MB，上限 ${MAX_IMPORT_BYTES / 1024 / 1024}MB）` +
        '，这不像本应用导出的备份'
    }
  }

  let content
  try {
    content = fs.readFileSync(file, 'utf-8')
  } catch (error) {
    return { ok: false, error: readableFsError(error, file) }
  }
  try {
    return { ok: true, data: JSON.parse(content) }
  } catch (_) {
    // JSON.parse 的原始报错是 "Unexpected token < in JSON at position 0"，
    // 对着这句话没人知道该怎么办。
    return { ok: false, error: '这个文件不是有效的 JSON，可能选错了文件或文件已损坏' }
  }
}

/** 把 fs 路径归一化到可比对的形式（Windows 上大小写不敏感、两种分隔符混用） */
/** @param {any} p */
function normalizePath(p) {
  return nodePath.resolve(String(p == null ? '' : p)).replace(/[\\/]+$/, '').toLowerCase()
}

/** 两个路径是不是同一个（比对前的归一化只有一份，见上） */
/** @param {any} a
 * @param {any} b */
function samePath(a, b) {
  return normalizePath(a) === normalizePath(b)
}

/**
 * 异步版（2.3.4 · F3）：备份可达 64MB，readFileSync + JSON.parse 全在主进程
 * 主线程上会把 IPC/窗口/模型流一起冻住几秒。fs.promises 的读写走线程池，
 * 主线程在 await 之间是让路的。注入的假 fs 没有 promises（单测）就退回同步版
 * 包一层 —— 行为一致，只是不 yielding。
 */
/** @param {any} file */
async function readBackupFileAsync(file, { fs = nodeFs } = {}) {
  if (fs && fs.promises && typeof fs.promises.readFile === 'function') {
    let size
    try {
      size = (await fs.promises.stat(file)).size
    } catch (error) {
      return { ok: false, error: readableFsError(error, file) }
    }
    if (size > MAX_IMPORT_BYTES) {
      return {
        ok: false,
        error: `文件过大（${(size / 1024 / 1024).toFixed(1)}MB，上限 ${MAX_IMPORT_BYTES / 1024 / 1024}MB）` +
          '，这不像本应用导出的备份'
      }
    }
    let content
    try {
      content = await fs.promises.readFile(file, 'utf-8')
    } catch (error) {
      return { ok: false, error: readableFsError(error, file) }
    }
    try {
      return { ok: true, data: JSON.parse(content) }
    } catch (_) {
      // 与同步版同一句话：坏 JSON 的文案只有一份，界面按它分支
      return { ok: false, error: '这个文件不是有效的 JSON，可能选错了文件或文件已损坏' }
    }
  }
  return readBackupFile(file, { fs })
}

/** 记用户亲手选过的备份目录的文件名（与 backupIpc 共用同一份） */
const TRUSTED_DIR_FILE = 'backup-dir.json'

/** 读「用户亲手选过的备份目录」；没有就是空串。
 * @param {string} userDataDir
 * @param {{fs?:Record<string, any>}} [o]
 */
function readTrustedDirFile(userDataDir, { fs = nodeFs } = {}) {
  try {
    const raw = fs.readFileSync(nodePath.join(userDataDir, TRUSTED_DIR_FILE), 'utf-8')
    const dir = String(JSON.parse(raw).dir || '')
    return nodePath.isAbsolute(dir) ? dir : ''
  } catch (_) {
    return ''
  }
}

/** 目录里有没有应用自己写过的备份（升级迁移判定用）
 * @param {string} dir
 * @param {{fs?:Record<string, any>}} [o]
 */
function hasOurBackupFiles(dir, { fs = nodeFs } = {}) {
  try {
    return fs.readdirSync(dir).some(
      (/** @type {string} */ f) => f === LATEST_BACKUP_NAME || (f.startsWith(BACKUP_PREFIX) && f.endsWith('.json'))
    )
  } catch (_) {
    return false
  }
}

/**
 * P0-5：完整备份 ZIP 的自动落点闸门——渲染层给的目录必须是「用户亲手选过
 * 或本应用写过备份」的目录；空 = 默认 userData/backups（应用自算，放行）。
 * @param {{userDataDir:string, requested?:string, fs?:any}} input
 * @returns {{ok:boolean, dir:string, error?:string}}
 */
function resolveArchiveAutoDir({ userDataDir, requested = '', fs = nodeFs }) {
  const root = String(userDataDir || '')
  const asked = String(requested || '').trim()
  const dir = asked ? nodePath.resolve(asked) : nodePath.join(root, 'backups')
  const defaultDir = nodePath.join(root, 'backups')
  // 放行三种：① 没指定（默认目录）；② 就是默认目录本身；③ 用户亲手选过 / 本应用写过备份的目录。
  const isDefault = !asked || samePath(dir, defaultDir)
  if (!isDefault && !samePath(dir, readTrustedDirFile(root, { fs })) && !hasOurBackupFiles(dir, { fs })) {
    return {
      ok: false,
      dir,
      error: `「${dir}」不是本应用记录过的备份目录，已拒绝写入。请到「设置 → 数据与备份」重新选择一次备份目录`
    }
  }
  return { ok: true, dir }
}

module.exports = {
  BACKUP_PREFIX,
  LATEST_BACKUP_NAME,
  MAX_IMPORT_BYTES,
  readableFsError,
  readBackupFile,
  readBackupFileAsync,
  normalizePath,
  samePath,
  TRUSTED_DIR_FILE,
  readTrustedDirFile,
  hasOurBackupFiles,
  resolveArchiveAutoDir
}
