/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 更新前自动备份（批次六 · 8a）。
 *
 * ## 为什么更新前要有这一份，且**必须**落在 userData 里
 *
 * 自动更新换掉的是程序本体。7c 的数据迁移、7a 的「卸载不删数据」防的都是
 * "数据被别的动作带走"；更新是另一个动作：新版本的启动代码可能改结构
 * （SCHEMA_MIGRATIONS）、可能有一个只在某个版本上触发的缺陷，而用户是**在更新之后**
 * 才发现不对的。这时他需要的是"回到更新之前那一份"。
 *
 * 所以这份备份的特点是：
 *   · **按安装包版本命名**（`pre-update-{版本}-{yyyyMMdd}.bak`）——
 *     "哪一版之前的那一份"一眼可读，也让 7 天清理能按版本判定（见 prune）；
 *   · 落在 `userData/backups/`，**不受设置页「备份目录」影响**。那个目录是给
 *     用户往外带备份用的（可能指向 U 盘），U 盘不在时更新照样会发生 ——
 *     更新前的这一份必须写在本机数据旁边，才谈得上"一定有"；
 *   · 格式与「导出全部数据」**完全一致**（就是 buildBackupPayload 的产物），
 *     于是它也能被设置页的「导入数据」直接读，多一条救援路径。
 *
 * ## 这个文件只做纯函数 + 注入 fs
 *
 * 与 autoUpdater.js 同样的理由：tests 要能用临时目录把**真实的**命名、轮转、
 * 清理规则跑一遍。真去触发一次自动更新是做不到的（本项目至今没有更新地址），
 * 而"命名对不对、超量有没有清、7 天规则有没有误删"恰恰是这一块最容易写错、
 * 也最难靠人眼发现的部分。
 */
const nodePath = require('path')
const nodeFs = require('fs')
const { writeJsonAtomic } = require('./atomicWrite')

/** 只认自己写出来的文件。清理**只**按这个前缀 + 后缀筛，用户放同目录的别的东西一概不动 */
const PRE_UPDATE_PREFIX = 'pre-update-'
const PRE_UPDATE_EXT = '.bak'
/** 与自动备份同一个目录（userData/backups），但命名与轮转规则互相独立 */
const PRE_UPDATE_DIRNAME = 'backups'

/** 保留最近 5 份（计划里写死的量，也是"更新不可能那么频繁"这个事实的余量） */
const KEEP_MAX = 5
/** 更新成功 7 天后自动删除 —— 留够用户确认新版本没问题的窗口 */
const PRUNE_AFTER_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

/** 更新前备份所在的目录（**不是**设置页里那个可配置的备份目录，理由见文件头） */
/** @param {any} userDataDir */
function preUpdateDir(userDataDir) {
  return nodePath.join(userDataDir, PRE_UPDATE_DIRNAME)
}

/**
 * 版本号要拼进文件名，必须先把路径上有意义的字符去掉。
 *
 * `app.getVersion()` 正常情况下就是 `1.2.3`，但打包配置、预发布标记都可能让它
 * 带上别的字符（`1.0.0-beta.1+build5`），而 `/` `\` `:` 落在文件名里会变成
 * 一个**子目录**或非法名 —— 写不进去，而且报错信息不会提到版本号。
 * 清不干净的（清完是空串）如实写 unknown，不猜。
 */
/** @param {any} version */
function sanitizeVersion(version) {
  const cleaned = String(version == null ? '' : version).replace(/[^0-9A-Za-z._-]/g, '')
  return cleaned || 'unknown'
}

/**
 * 本地日期（YYYYMMDD）。
 *
 * 不用 toISOString()：它走 UTC，东八区 00:00–08:00 之间算出来是**前一天**，
 * 于是"今天更新前的那一份"会看起来像昨天写的。backupIpc 的 todayStr 同理。
 */
/** @param {any} d */
function localDateStamp(d) {
  return (
    String(d.getFullYear()) +
    String(d.getMonth() + 1).padStart(2, '0') +
    String(d.getDate()).padStart(2, '0')
  )
}

/** @param {any} version */
function preUpdateFileName(version, d = new Date()) {
  return `${PRE_UPDATE_PREFIX}${sanitizeVersion(version)}-${localDateStamp(d)}${PRE_UPDATE_EXT}`
}

/**
 * 从文件名反解出版本与日期；不是本模块写的名字一律 null。
 *
 * 关键在于**日期是靠 `\d{8} + .bak + 行尾` 定住的**，版本那一截只负责"吃掉前面的东西"。
 * 版本号里可以有连字符（1.0.0-beta.1），甚至可以自带一段日期
 * （按日期发版的构建会写成 1.0.0-20260101），这两种都得原样解出来 ——
 * 所以那一截必须允许任意长度，且不许在中间停下。
 *
 * 反解错了不会抛异常，只会让 7 天清理的"版本换过没有"判断错位：
 * 轻则该清的永远不清，重则把**刚更新完、最需要它的那一份**当成旧版本清掉。
 * 见 tests/preUpdateBackup.test.js 里那三条按名字反解的用例。
 */
/** @param {any} name */
function parsePreUpdateName(name) {
  const m = new RegExp(
    `^${PRE_UPDATE_PREFIX}(.+)-(\\d{8})\\${PRE_UPDATE_EXT}$`
  ).exec(String(name == null ? '' : name))
  if (!m) return null
  return { version: m[1], date: m[2] }
}

/**
 * 目录里现有的更新前备份，**按写入时间从新到旧**。
 *
 * 目录不存在、读不了一律返回空数组：这不是错误，"还没有过更新"本来就是常态，
 * 让调用方去区分"目录不存在"和"目录空"只会多一处分支。
 */
/** @param {any} userDataDir */
function listPreUpdateBackups(userDataDir, { fs = nodeFs } = {}) {
  const dir = preUpdateDir(userDataDir)
  let names
  try {
    names = fs.readdirSync(dir)
  } catch (_) {
    return []
  }
  const items = []
  for (const name of names) {
    const parsed = parsePreUpdateName(name)
    if (!parsed) continue
    const file = nodePath.join(dir, name)
    try {
      const st = fs.statSync(file)
      items.push({
        name,
        path: file,
        version: parsed.version,
        date: parsed.date,
        bytes: st.size,
        mtimeMs: st.mtimeMs
      })
    } catch (_) {
      // 刚好被删掉 / 读不了：跳过这一条，而不是让整个列表失败
    }
  }
  return items.sort((a, b) => b.mtimeMs - a.mtimeMs)
}

/** 只保留最近 keep 份；返回被删掉的文件名 */
/** @param {any} userDataDir */
function rotatePreUpdateBackups(userDataDir, { fs = nodeFs, keep = KEEP_MAX } = {}) {
  const items = listPreUpdateBackups(userDataDir, { fs })
  const removed = []
  for (const old of items.slice(keep)) {
    try {
      fs.unlinkSync(old.path)
      removed.push(old.name)
    } catch (_) {
      // 删不掉（被占用 / 权限）不影响这次备份已经写成功这件事，留着下次再说
    }
  }
  return removed
}

/**
 * 清掉"已经没有回滚价值"的旧份：**版本已经换过**（备份记录的版本 ≠ 当前运行的版本，
 * 说明那次更新确实发生了），**且**距今超过 days 天。
 *
 * 两个条件缺一不可，这正是这个函数最容易写错的地方：
 *   · 只看时间不看版本 —— 会删掉"刚更新完、还没过 7 天"的那一份，而那恰恰是
 *     用户最可能需要它的时候（新版本装上前几天正是问题暴露期）；
 *   · 只看版本不看时间 —— 一更新就把上一份删了，等于没有回滚窗口。
 *
 * 版本比较用 sanitize 过的那份：文件名里存的就是 sanitize 的结果，
 * 拿原始 version 去比会因一个字符之差判定成"没换过版本"，永远不清理。
 */
/**
 * @param {string} userDataDir
 * @param {{fs?:typeof import('fs'), currentVersion?:string, now?:Date, days?:number}} [o]
 *   （fs 的类型写成 `typeof import('fs')`：它会被原样传给同样收这个类型的下层函数，
 *   写成 `Record<string, any>` 反而在传递处报"缺 Stats/Dirent…"。）
 *   currentVersion 用来跳过"当前这一版"留下的那份（版本换过才清理）。
 */
function prunePreUpdateBackups(
  userDataDir,
  { fs = nodeFs, currentVersion, now = new Date(), days = PRUNE_AFTER_DAYS } = {}
) {
  const here = sanitizeVersion(currentVersion)
  const cutoff = now.getTime() - days * DAY_MS
  const removed = []
  for (const item of listPreUpdateBackups(userDataDir, { fs })) {
    if (item.version === here) continue
    if (item.mtimeMs > cutoff) continue
    try {
      fs.unlinkSync(item.path)
      removed.push(item.name)
    } catch (_) {
      // 同上：清理失败不是用户能处理的事，留痕即可
    }
  }
  return removed
}

/**
 * 写一份更新前备份：落盘 → 轮转（保 5）→ 返回路径。
 *
 * 写入用的是与「导出全部数据」同一个 payload（渲染层 buildBackupPayload 的产物），
 * 所以这里**不做任何结构校验** —— 校验在渲染层那一条链上（analyzeBackup /
 * validateBackup），主进程再抄一份判断就是第二个定义。
 *
 * 选项写成**一条内联形状**（属性式在 `= {}` 签名下会报"少 userDataDir/payload/version"，
 * 而那几个字段本来就只在真调用时才有）。
 *
 * @param {{userDataDir?:string, payload?:object, version?:string, now?:Date,
 *   fs?:typeof import('fs'), translateError?:Function}} [o]
 *   payload 是完整备份数据（JSON 可序列化）；version 是当前（即将被替换掉的）应用版本；
 *   fs 可注入（测试）；translateError 把 fs 报错翻成用户看得懂的一句话
 *   （由 backupIpc 传入，避免这里再写一份 errno 对照表；不传就用原始 message）。
 */
function writePreUpdateBackup({
  userDataDir,
  payload,
  version,
  now = new Date(),
  fs = nodeFs,
  translateError = (/** @type {any} */ e, /** @type {any} */ dir) => `${(e && e.message) || e}（${dir}）`
} = {}) {
  const dir = preUpdateDir(userDataDir)
  const name = preUpdateFileName(version, now)
  const file = nodePath.join(dir, name)
  try {
    fs.mkdirSync(dir, { recursive: true })
    // 与 autoExport 同一支原子写（审查 C2）：更新前备份是"装新版本之前那次救命的机会"，
    // 留下半截 JSON 等于没备份。fs 壳照样透传，注入的测试替身行为不变。
    writeJsonAtomic(file, payload, { fs })
  } catch (error) {
    return { ok: false, dir, name, error: translateError(error, dir) }
  }
  const rotated = rotatePreUpdateBackups(userDataDir, { fs })
  return { ok: true, dir, name, path: file, rotated }
}

/**
 * 「本次运行里，为当前这一版做过更新前备份了吗」—— 安装放行的凭据（批次六 · 8a）。
 *
 * 刻意**只存在内存里**，不落盘：
 *   · 它要回答的是"这一次安装有没有备份"，进程一退这个问题就不存在了
 *     （下次启动要么是新版本已经在跑，要么还得重新下一次、重新备份一次）；
 *   · 落盘的话反而危险 —— 一个残留的"备份过"标记会让**下一次**安装
 *     在没有任何备份的情况下被放行，而那正是这个类要防的事。
 *
 * 版本一起记下来是因为"备份过"必须是"为**即将被替换掉的这一版**备份过"：
 * 万一将来出现"备份之后应用被别的方式更新了、进程却没退"的路子，
 * 光看时间戳会把它当成做过备份。
 */
/**
 * @param {{currentVersion?:() => string}} [o]
 *   currentVersion 要写成**返回 string 的函数**：不写时默认值的 `() => ''` 会让它的
 *   返回类型被推成字面量 `""`，于是调用方传 `() => app.getVersion()` 报「string 不能赋给 ""」。
 */
function createPreUpdateGuard({ currentVersion = () => '' } = {}) {
  let forVersion = ''
  let at = ''
  return {
    /** 备份成功写盘后调用（由 backupIpc 的 handler 调） */
    mark(/** @type {any} */ version) {
      forVersion = sanitizeVersion(version)
      at = new Date().toISOString()
    },
    /** 现在能不能放行安装：为当前这一版留过一份才算数 */
    ready() {
      return !!at && forVersion === sanitizeVersion(currentVersion())
    },
    state() {
      return { ok: this.ready(), forVersion, at }
    },
    reset() {
      forVersion = ''
      at = ''
    }
  }
}

module.exports = {
  preUpdateDir,
  preUpdateFileName,
  parsePreUpdateName,
  sanitizeVersion,
  localDateStamp,
  listPreUpdateBackups,
  rotatePreUpdateBackups,
  prunePreUpdateBackups,
  writePreUpdateBackup,
  createPreUpdateGuard,
  PRE_UPDATE_PREFIX,
  PRE_UPDATE_EXT,
  PRE_UPDATE_DIRNAME,
  KEEP_MAX,
  PRUNE_AFTER_DAYS
}
