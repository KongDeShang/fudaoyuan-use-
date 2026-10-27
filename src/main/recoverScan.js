/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）




/**
 * 旧数据检测 —— 空库启动时，把"还能救回来的那份数据"找出来（批次六 · 8b）。
 *
 * ## 要解决的问题
 *
 * 数据的家在 userData 里（IndexedDB + localStorage）。卸载重装不会丢（批次五 · 7a），
 * 但下面这些情况会让应用**空着启动**，而用户的数据其实还躺在磁盘上：
 *
 *   · 换了电脑 / 换了 Windows 账号 —— userData 是新的，备份目录却跟着人走了（U 盘、D 盘）；
 *   · 清理软件、手动删目录把 userData 清了，设置页指过的备份目录没动；
 *   · IndexedDB 损坏或整块读不出来（localStorage 那份也没了）。
 *
 * 这三种情况下今天的行为是：**静悄悄打开一个空的工作台**。用户的第一反应是
 * "数据全没了"，而「最新备份.json」就躺在备份目录里 —— 那是应用自己写出来的、
 * 唯一一份可能完整的救援来源。这个模块负责把它（以及同族的轮转文件、
 * 更新前备份）找出来。
 *
 * ## 边界：这个功能**不**做什么
 *
 *   ① **不自动导入**。整库替换不可逆，"要不要用这份盖掉现在这份"只能用户自己决定。
 *      所以这里只负责"报出来"，动手的是渲染层那条与「导入数据」完全相同的链
 *      （analyzeBackup / validateBackup / applyBackup）。
 *   ② **不静默**。读不出来的文件如实带 `error` 回到界面，而不是当成"没有这一份"
 *      —— 那会把"文件损坏"伪装成"没找到"，让用户以为磁盘上真的什么都没有。
 *   ③ **不读任意路径**。能扫的目录由主进程定死（见 backupIpc.recoverDirs），
 *      渲染层拿到的是 token，不是路径；token 只能出自本模块的扫描，
 *      伪造的、上一轮的、指向别处的名字一律拒绝。这条规矩与 8a 的
 *      `backup:readPreUpdate` 是同一条。
 *
 * ## 为什么扫描时就把每份文件读一遍
 *
 * 因为**"有没有数据"本身就是要报给用户看的东西**：一份被空 payload 覆盖过的
 * 「最新备份.json」与一份装着 300 名学生的，在列表里看起来一模一样（同样的大小量级、
 * 同样的时间），把前者排在前面推荐给用户是个陷阱。所以扫描时逐份解析，
 * 只留下一个**概况**（几个栏目、共多少条、最多的是哪几个），
 * 解析出来的正文立刻丢掉 —— 20 份备份全留在内存里是几百 MB 的量级，
 * 而"恢复"那一下会按 token 重新从磁盘读一遍（见 readRecoverableByToken）。
 */
const nodePath = require('path')
const nodeFs = require('fs')
const {
  BACKUP_PREFIX,
  LATEST_BACKUP_NAME,
  readBackupFile,
  readBackupFileAsync,
  normalizePath,
  samePath
} = require('./backupFiles')
const { PRE_UPDATE_PREFIX, PRE_UPDATE_EXT, parsePreUpdateName } = require('./preUpdateBackup')

/** 三类认得的文件。刻意只认这三种 —— 都是本应用自己写出来的名字 */
const KIND_LATEST = 'latest'        // 最新备份.json：固定入口，每次自动备份都更新
const KIND_ROTATED = 'rotated'      // 辅导员工作平台-自动备份-*.json：轮转历史
const KIND_PRE_UPDATE = 'pre-update' // pre-update-*.bak：更新前那一份

/**
 * 一次最多列出多少份。
 *
 * 轮转保 20 份、更新前备份保 5 份，两个目录加起来正常情况下到不了这个数；
 * 到了也**不能默默截断** —— 扫描结果里带着 `total`，界面据此说
 * "还有 N 份更旧的没有列出来"，而不是让用户以为磁盘上只有这些。
 */
const MAX_CANDIDATES = 20

/** 这份文件是不是本应用写出来的备份？是就给出它是哪一类（不是就 null） */
/** @param {any} name */
function classifyRecoverableName(name) {
  const n = String(name == null ? '' : name)
  if (n === LATEST_BACKUP_NAME) return { kind: KIND_LATEST }
  if (n.startsWith(BACKUP_PREFIX) && n.endsWith('.json')) {
    return { kind: KIND_ROTATED, stamp: n.slice(BACKUP_PREFIX.length, -'.json'.length) }
  }
  if (n.startsWith(PRE_UPDATE_PREFIX) && n.endsWith(PRE_UPDATE_EXT)) {
    // 名字反解不出来就不认（parsePreUpdateName 是唯一的那份规则，见 preUpdateBackup.js）
    const p = parsePreUpdateName(n)
    if (p) return { kind: KIND_PRE_UPDATE, version: p.version, date: p.date }
  }
  return null
}

/**
 * 一份备份的内容概况。
 *
 * **刻意不知道任何一个业务键名**：只数"哪些键是数组、各有多少条"，
 * 中文栏目名交给渲染层用 `labelOf` 去翻（备份集合清单只有渲染层那一份，
 * 主进程这边再抄一份就是第二个定义）。`students` 在这里和 `talks` 没有区别，
 * 界面看到的是"最多的几栏 + 条数"，这对"这份里到底有没有东西"完全够用。
 *
 * @returns {{arrays:number, rows:number, top:Array<{key:string,n:number}>}}
 */
/** @param {any} data */
function summarize(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { arrays: 0, rows: 0, top: [] }
  const entries = []
  for (const [key, value] of Object.entries(data)) {
    if (Array.isArray(value)) entries.push({ key, n: value.length })
  }
  entries.sort((a, b) => b.n - a.n)
  return {
    arrays: entries.length,
    rows: entries.reduce((sum, e) => sum + e.n, 0),
    // 只报有内容的几栏：整片 0 条的把"这份是空的"这件事淹没了
    top: entries.filter(e => e.n > 0).slice(0, 4)
  }
}

/**
 * 一个目录里认得的备份文件（**不读内容**），按写入时间从新到旧。
 *
 * 目录不存在、读不了一律返回空数组：这不是错误，"这台机器上没有备份"
 * 本来就是常态，让调用方去区分"目录不存在"和"目录空"只会多一处分支。
 */
/** @param {any} dir */
function listRecoverableFiles(dir, { fs = nodeFs } = {}) {
  let names
  try {
    names = fs.readdirSync(dir)
  } catch (_) {
    return []
  }
  const out = []
  for (const name of names) {
    const info = classifyRecoverableName(name)
    if (!info) continue
    const file = nodePath.join(dir, name)
    let st
    try {
      st = fs.statSync(file)
    } catch (_) {
      // 刚好被删掉：跳过这一条，而不是让整个扫描失败
      continue
    }
    if (!st.isFile()) continue
    out.push({ name, dir, path: file, bytes: st.size, mtimeMs: st.mtimeMs, ...info })
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs)
}

/**
 * 扫描若干目录，给出可恢复的候选（含内容概况），**不带 token**。
 *
 * 同一个文件可能同时出现在两个目录里（默认目录与用户选的目录指向同一处）——
 * 按归一化后的路径去重，免得界面里同一份数据出现两行。
 *
 * F3：转**异步**并逐份让路。此前 20 份 ×64MB 的 readFileSync + JSON.parse
 * 全部同步堆在主线程上，点一次「旧数据检测」主进程冻结数秒到十几秒。
 * 现在每份读完 await 一次 setImmediate，让 IPC/窗口/模型流先走。
 * readFile 可注入（单测），同步/异步返回都接；默认异步版。
 *
 * @param {{dirs?:string[], fs?:any, readFile?:(file:string, o?:{fs?:any}) => {ok:boolean, data?:any, error?:string}|Promise<{ok:boolean, data?:any, error?:string}>, limit?:number}} o
 *   dirs 是要看的目录（由 backupIpc.recoverDirs 给定）；
 *   fs 可注入（测试用临时目录跑真实的名字筛选）；
 *   readFile 读一份备份（返回 {ok,data} 或 {ok:false,error}）。
 */
async function scanRecoverable({ dirs = [], fs = nodeFs, readFile = readBackupFileAsync, limit = MAX_CANDIDATES } = {}) {
  const seen = new Set()
  const found = []
  for (const dir of Array.isArray(dirs) ? dirs : []) {
    if (!dir) continue
    for (const entry of listRecoverableFiles(dir, { fs })) {
      const key = normalizePath(entry.path)
      if (seen.has(key)) continue
      seen.add(key)
      found.push(entry)
    }
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs)

  const items = []
  for (const entry of found.slice(0, limit)) {
    const read = await readFile(entry.path, { fs })
    items.push({
      kind: entry.kind,
      name: entry.name,
      dir: entry.dir,
      bytes: entry.bytes,
      mtimeMs: entry.mtimeMs,
      version: entry.version || '',
      date: entry.date || '',
      ok: !!read.ok,
      error: read.ok ? '' : read.error,
      summary: read.ok ? summarize(read.data) : null
    })
    // 让路：同步假实现下 setImmediate 也只是多一次事件循环，无害
    await new Promise((r) => setImmediate(r))
  }

  return { dirs: (Array.isArray(dirs) ? dirs : []).slice(), items, total: found.length, scannedAt: new Date().toISOString() }
}

/**
 * token → 文件。**只活在内存里**，每次扫描重建。
 *
 * 渲染层手里的 token 是它唯一的凭据：它表达不了路径，因此也就没有
 * "让主进程读任意文件"这件事。
 *
 * 序号**只增不减**（连 clear 都不重置）：上一轮发出去的 token 在重新扫描后
 * 必须真的失效。重置的话两次扫描会发出一样的字符串（`r1`），于是
 * "拿上一轮的 token 来读"会**悄悄读到新一轮里的那一份** —— 两次扫描之间
 * 文件可能已经变了、目录可能已经换了，那时读到的是哪一份，没人说得清。
 */
function createRecoveryTokens() {
  let seq = 0
  const map = new Map()
  return {
    issue(/** @type {any} */ entry) {
      const token = `r${++seq}`
      map.set(token, { dir: entry.dir, name: entry.name })
      return token
    },
    peek(/** @type {any} */ token) {
      return map.get(String(token == null ? '' : token)) || null
    },
    clear() {
      map.clear()
    }
  }
}

/**
 * 按 token 把某一份读回来。
 *
 * 三道闸门，缺一不可：token 必须出自本轮的扫描（`peek`）→ 它记的目录必须仍在
 * 本次允许扫描的范围里 → 文件名必须仍然认得出来。名字与目录都是扫描时
 * 由主进程自己写进 map 的，渲染层无论如何都影响不到它们；
 * 即便将来有人把 token 映射改成可写的，`basename` 与分类这两道也还站着。
 */
/**
 * @param {ReturnType<typeof createRecoveryTokens>} tokens
 * @param {string} token
 * @param {{dirs?:string[], readFile?:(file:string, o?:{fs?:any}) => {ok:boolean, data?:any, error?:string}|Promise<{ok:boolean, data?:any, error?:string}>, fs?:any}} [o]
 */
async function readRecoverableByToken(tokens, token, { dirs = [], readFile = readBackupFile, fs = nodeFs } = {}) {
  const entry = tokens.peek(token)
  if (!entry) return { ok: false, error: '这个恢复来源已经失效了，请重新检测一次' }
  const dir = (Array.isArray(dirs) ? dirs : []).find(d => samePath(d, entry.dir))
  if (!dir) return { ok: false, error: '这个恢复来源不在本次检测的目录里，已拒绝读取' }
  const name = nodePath.basename(String(entry.name || ''))
  if (name !== entry.name || !classifyRecoverableName(name)) {
    return { ok: false, error: '这个文件名不是本应用的备份，已拒绝读取' }
  }
  // readFile 同步/异步两种形状都接（F3：默认链路已转异步；单测注入的假件多是同步的）
  const read = await readFile(nodePath.join(dir, name), { fs })
  return read.ok
    ? { ok: true, name, dir, data: read.data }
    : { ok: false, name, dir, error: read.error }
}

/**
 * 扫描 + 读取的绑定体（一次扫描发出的 token 只对这次扫描有效）。
 *
 * `dirs` 允许传函数：用户在设置页改过备份目录之后，下一次扫描就该看新目录了。
 *
 * ⚠️ 类型里必须写 `string[] | (() => string[])`：只写数组时，函数体里那句
 * `typeof dirs === 'function'` 会把 dirs 收窄成 **never**，`dirs()` 变成"不可调用"。
 *
 * @param {{dirs?:string[]|(() => string[]), fs?:any,
 *   readFile?:(file:string, o?:{fs?:any}) => {ok:boolean, data?:any, error?:string}|Promise<{ok:boolean, data?:any, error?:string}>,
 *   limit?:number}} o
 *   readFile 要写成具体签名（同步或 Promise 返回都接，F3 起默认链路是异步的）。
 */
function createRecoveryScan({ dirs = [], fs = nodeFs, readFile = readBackupFileAsync, limit = MAX_CANDIDATES } = {}) {
  const tokens = createRecoveryTokens()
  const dirsOf = () => {
    const d = typeof dirs === 'function' ? dirs() : dirs
    return Array.isArray(d) ? d : []
  }
  return {
    async scan() {
      const result = await scanRecoverable({ dirs: dirsOf(), fs, readFile, limit })
      /**
       * ⚠️ `clear()` 必须在 **await 之后**（审计 L9）。
       *
       * 原先写在 await **之前**：两次扫描并发时，先发出去的 token 是**在**后一次的
       * clear 之后才签发的，于是"重新扫描后上一轮 token 必须真的失效"这条承诺
       * 只在串行调用下成立。并发在真实界面里够得着（用户连点两次"扫描可恢复备份"，
       * 或扫描慢的时候再点一次）。
       *
       * 放在 await 之后：清的正是"别人刚签发、而现在已经过期"的那一批，
       * 语义变成**最后一次完成的扫描说了算**（乱序完成时也是它赢）——
       * 与"读一份已经过期的清单"相比，这才是用户能理解的行为。
       */
      tokens.clear()
      result.items = result.items.map(item => ({ ...item, token: tokens.issue(item) }))
      return result
    },
    read(/** @type {any} */ token) {
      return readRecoverableByToken(tokens, token, { dirs: dirsOf(), readFile, fs })
    }
  }
}

/**
 * 注册这一对通道。
 *
 * 与 backupIpc 里其它 handler 一样的约定：调用方已做来源校验（assertTrusted），
 * 目录由调用方给定（主进程自己算出来的，不是渲染层传的）。
 *
 * @param {{ipcMain?:{handle:(channel:string, fn:Function)=>void}, assertTrusted?:Function,
 *   dirs?:()=>string[]|string[], readFile?:(file:string, o?:{fs?:any}) => {ok:boolean, data?:any, error?:string}|Promise<{ok:boolean, data?:any, error?:string}>,
 *   fs?:typeof import('fs'), limit?:number, userDataDir?:any}} o
 *   （ipcMain / assertTrusted / dirs 在这里标成可选，是因为签名带 `= {}` —— 与签名对齐；
 *   真调用时 backupIpc 三个都会给。）
 *   userDataDir 是 backupIpc 顺手一起传过来的（调用方共享同一个依赖袋），
 *   这一层**用不到它** —— 声明它是为了让"多传一个"合法，而不是把它删掉。
 *   ipcMain 只声明用得到的 handle；dirs 可以是数组也可以是取值函数。
 *   （这一层原先没有参数注释 —— backupIpc 传进来的 ipcMain 就成了"不存在的属性"。）
 */
function registerRecoverIpc({ ipcMain, assertTrusted, dirs, readFile = readBackupFile, fs = nodeFs, limit } = {}) {
  const scanner = createRecoveryScan({ dirs, readFile, fs, limit })
  const main = /** @type {any} */ (ipcMain)

  main.handle('backup:scanRecoverable', async (/** @type {any} */ event) => {
    /** @type {any} */ (assertTrusted)(event)
    // 扫不动（目录权限等）也不该让界面停在那儿：每一项读不出来的原因都在 items 里，
    // 整个扫描本身没有"失败"这一说 —— 最坏情况是 items 为空 + dirs 里写着看过哪儿。
    return { ok: true, ...(await scanner.scan()) }
  })

  main.handle('backup:readRecoverable', (/** @type {any} */ event, /** @type {any} */ token) => {
    /** @type {any} */ (assertTrusted)(event)
    return scanner.read(token)
  })
}

module.exports = {
  classifyRecoverableName,
  summarize,
  listRecoverableFiles,
  scanRecoverable,
  createRecoveryTokens,
  readRecoverableByToken,
  createRecoveryScan,
  registerRecoverIpc,
  KIND_LATEST,
  KIND_ROTATED,
  KIND_PRE_UPDATE,
  MAX_CANDIDATES
}
