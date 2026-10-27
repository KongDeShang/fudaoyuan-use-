/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 备份相关的 IPC（导出 / 导入 / 自动备份 / 选目录）。
 *
 * 从 index.js 里拆出来，理由与 registerLlmIpc / registerModelsIpc 一样：
 * 主进程文件已经几百行、混着窗口、CSP、生命周期；备份这一段有明确的输入输出，
 * 拆开之后**探针可以注册同一份实现**去验真实的落盘与轮转行为
 * （当时用的是临时探针，不入库）—— 否则探针只能验一份自己抄的副本，等于没验。
 *
 * 所有 handler 都假定调用方已做来源校验（assertTrusted 由 index.js 传入），
 * 与 llm/modelManager 的约定一致，避免同一段规则多处维护。
 */
const path = require('path')
const fs = require('fs')
const { dialog } = require('electron')
const {
  writePreUpdateBackup,
  listPreUpdateBackups,
  parsePreUpdateName,
  preUpdateDir,
  KEEP_MAX: PRE_UPDATE_KEEP_MAX,
  PRUNE_AFTER_DAYS
} = require('./preUpdateBackup')
// 文件命名 / 体积闸门 / 解析 / errno 翻人话都搬去了这个叶子模块（理由见它的文件头：
// 8b 的旧数据检测要扫的正是同一批文件，两处各写一遍就会出现"导入时拒绝、
// 恢复时当成宝贝推荐给你")。这里再导出一次，是为了不改变 backupIpc 的对外接口 ——
// 测试与探针都还按老路子从 backupIpc 取这几个名字。
const {
  BACKUP_PREFIX,
  LATEST_BACKUP_NAME,
  MAX_IMPORT_BYTES,
  readableFsError,
  readBackupFile,
  readBackupFileAsync,
  samePath
} = require('./backupFiles')
// 旧数据检测（批次六 · 8b）：扫两个目录、给出 token 化的候选、按 token 复读。
// 只借用它的实现，IPC 通道仍在本文件注册 —— 备份这一片的面全在一处看得见。
const { scanRecoverable, registerRecoverIpc } = require('./recoverScan')
// 原子写（临时文件 → fsync → rename）：备份是"出事之后唯一能救回来的东西"，
// 不能出现"名字对、内容半截"的中间态。见该文件头。
const { writeJsonAtomic, writeFileAtomicAsync } = require('./atomicWrite')

/**
 * 记录"用户亲手选过的备份目录"（**只由 chooseDir 写**）。
 *
 * 为什么需要：`backup:autoExport` 会往调用方给的目录里写两份 JSON，
 * 并按前缀**删**旧文件。渲染层能传任意绝对路径进来，等于开了一个
 * "往任意目录写固定文件名"的原语（目录可配置之前不存在这个问题 ——
 * 那时目录是主进程自己算的）。加上 contextIsolation + sandbox + assertTrusted，
 * 走到这里需要渲染层先有任意 JS 执行，但写文件这一步本身就该自己站稳。
 *
 * 所以：目录**只能来自系统目录选择对话框**。用户的设置存在渲染层的 store 里，
 * 重启后仍会把它传回来 —— 因此这份允许清单要落盘，否则每次重启自动备份都会失败。
 * 落盘位置是 userData（不与业务数据混放），内容只有一行路径。
 *
 * 迁移：升级前就设过自定义目录的机器，主进程这边还没有清单文件。
 * 这时**不接受**渲染层直接传的路径（那正是要堵的口子），而是看那个目录里
 * 是否已经躺着我们自己写过的备份（`最新备份.json` 或带前缀的轮转文件）——
 * 有，说明这台机器的用户此前确实在那里备份过；没有，就去设置页重选一次。
 * 报错文案直接告诉用户下一步怎么做，见 autoExport 的返回。
 */
const TRUSTED_DIR_FILE = 'backup-dir.json'

// 本地日期（YYYY-MM-DD）。toISOString() 走 UTC，东八区 00:00–08:00 会算成前一天。
function todayStr() {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/**
 * 把用户设的备份目录解析成绝对路径。
 *
 * 空 = 默认 `userData/backups`（与原行为一致）；相对路径一律拒绝 ——
 * 相对路径的基准是进程的工作目录，打包后那是安装目录或用户桌面，
 * 同一个设置在开发机和用户机上会指向两个完全不同的地方。
 * @param {any} input
 * @param {any} defaultRoot
 */
function resolveBackupDir(input, defaultRoot) {
  const raw = String(input || '').trim()
  if (!raw) return { ok: true, dir: path.join(defaultRoot, 'backups') }
  if (!path.isAbsolute(raw) && !path.win32.isAbsolute(raw)) return { ok: false, error: `备份目录必须是绝对路径：${raw}` }
  return { ok: true, dir: raw }
}

/**
 * 备份文件全部走原子写（审查 C2）。
 *
 * 原来这里是一句 `fs.writeFileSync` —— 写到一半被杀掉/断电，留下的是一份
 * 名字正确、内容半截的「最新备份.json」，而它正是恢复流程的第一候选：
 * 用户点恢复，拿到 `Unexpected end of JSON input`，于是合理地认为备份全坏了。
 * 详见 atomicWrite.js 的说明。
 */

/**
 * 只保留最近的 20 份。
 *
 * **只删自己写出来的文件**（前缀 `辅导员工作平台-自动备份-`）——目录可配置之后，
 * 用户完全可能把备份目录指到一个**本来就有别的东西**的文件夹（D 盘的一个数据目录、
 * U 盘的根目录）。以前这里筛的是 `f.endsWith('.json')`，在旧行为下没问题
 * （目录是应用自己建的，只有自己写的东西），目录一可配置就变成了"删用户的文件"。
 * `最新备份.json` 也因此不会被自己轮转掉。
 * @param {string} dir
 */
async function rotateBackups(dir) {
  let names
  try {
    names = await fs.promises.readdir(dir)
  } catch (error) {
    // 目录可能在轮转开始前被清理（测试、用户删目录、盘符拔出）。
    // 这不需要报警，也不该变成一个未处理的 Promise rejection。
    if (error && error.code === 'ENOENT') return
    throw error
  }
  const files = []
  for (const f of names) {
    if (!f.startsWith(BACKUP_PREFIX) || !f.endsWith('.json')) continue
    // stat 失败的条目跳过（可能正被别的进程翻动），不因一个文件把轮转卡死
    try {
      files.push({ f, p: path.join(dir, f), t: (await fs.promises.stat(path.join(dir, f))).mtimeMs })
    } catch (_) { /* 跳过 */ }
  }
  files.sort((a, b) => b.t - a.t)
  for (const old of files.slice(20)) {
    try { await fs.promises.unlink(old.p) } catch (_) { /* 删不掉的下次再试 */ }
  }
}

/** 读"用户亲手选过的备份目录"；没有就是空串（不是错误 —— 首次运行必然如此）
 * @param {any} userDataDir
 */
function readTrustedDir(userDataDir) {
  try {
    const raw = fs.readFileSync(path.join(userDataDir, TRUSTED_DIR_FILE), 'utf-8')
    const dir = String(JSON.parse(raw).dir || '')
    return path.isAbsolute(dir) ? dir : ''
  } catch (_) {
    return ''
  }
}

/** 记下用户亲手选过的目录（只由 backup:chooseDir 调用）
 * @param {any} userDataDir
 * @param {any} dir
 */
function writeTrustedDir(userDataDir, dir) {
  try {
    fs.mkdirSync(userDataDir, { recursive: true })
    writeJsonAtomic(
      path.join(userDataDir, TRUSTED_DIR_FILE),
      { dir, chosenAt: new Date().toISOString() }
    )
  } catch (_) {
    // 记不下清单不该让"选目录"这个动作失败：目录仍然可用，
    // 代价只是下次重启后自动备份会要求重新选择一次（错误信息里写了怎么做）。
  }
}

/** 这个目录里有没有我们自己写过的备份？用于升级迁移时判断"此前确实用过"
 * @param {any} dir
 */
function hasOurBackups(dir) {
  try {
    return fs.readdirSync(dir).some(
      (f) => f === LATEST_BACKUP_NAME || (f.startsWith(BACKUP_PREFIX) && f.endsWith('.json'))
    )
  } catch (_) {
    return false
  }
}

/**
 * @param {Object} deps
 * @param {import('electron').IpcMain} deps.ipcMain
 * @param {(event: any) => void} deps.assertTrusted 来源校验（由 index.js 传入）
 * @param {() => import('electron').BrowserWindow|undefined} deps.getWindow 对话框父窗口
 * @param {() => string} deps.userDataDir 取 userData 目录（探针可指向临时目录）
 * @param {any} [deps.dialogApi] 文件对话框，默认 electron 的 dialog。
 * @param {{mark:(version:string)=>void}|null} [deps.preUpdateBackup] 更新前备份的守卫
 *   （`mark` 用来给安装放行；不传就没有这条通道）。
 *   必须在注释里声明：不写的话 `deps.preUpdateBackup` 会被当成"不存在的属性"。
 *   可注入是为了让探针能真的走一遍"选目录 → 记进清单 → 自动备份写进去"这条链，
 *   而不是把 handler 抄一份到测试里再验自己抄的那份。
 * @param {() => string} [deps.currentVersion] 当前运行的应用版本（app.getVersion()）。
 *   更新前备份的**文件名里要带它**、7 天清理也要靠它判断"版本换过没有"。
 *   刻意由主进程给，而不是让渲染层传：这个值同时决定了"写进哪个名字"和
 *   "什么时候该删"，两处必须是同一个来源，否则会出现"清理判定永远为假、
 *   旧备份永远留着"这种无人察觉的漂移。
 */
function registerBackupIpc({
  ipcMain, assertTrusted, getWindow, userDataDir, dialogApi, currentVersion = () => '',
  preUpdateBackup = null
}) {
  const resolveDir = (/** @type {any} */ input) => resolveBackupDir(input, userDataDir())
  const dlg = dialogApi || dialog

  ipcMain.handle('backup:export', async (event, payload, options) => {
    assertTrusted(event)
    // 文件名只取 basename，防止渲染层用 '../../x.json' 把文件写到用户选定的目录之外。
    const suggested = path.basename(String(options?.filename || '')).trim()
    const result = await dlg.showSaveDialog(getWindow(), {
      title: '导出备份',
      defaultPath: suggested || `辅导员工作平台-备份-${todayStr()}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (result.canceled || !result.filePath) return { ok: false, canceled: true }
    // 导出到用户挑的位置同样走原子写：写到一半失败时，留在那儿的是一个
    // **看起来能恢复、其实截断**的 JSON —— 用户会把它当成备份带去别的机器。
    // 失败就直接报错（外面没有 catch，异常会回到渲染层），不留半截文件。
    // F2：转异步 —— 大库导出不再冻住主进程
    await writeFileAtomicAsync(result.filePath, JSON.stringify(payload, null, 2))
    return { ok: true, path: result.filePath }
  })

  ipcMain.handle('backup:import', async (event) => {
    assertTrusted(event)
    const result = await dlg.showOpenDialog(getWindow(), {
      title: '导入备份',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true }
    return readBackupFile(result.filePaths[0])
  })

  // 自动备份（静默）：写入备份目录，保留最近 20 份，不弹任何对话框。
  // 渲染层在启动时检查距上次备份超过 7 天则调用，防"误删/库损坏后无备份可用"。
  //
  // 目录可配置（F1）：默认仍是 userData/backups，但用户可以在设置页指到 D 盘或 U 盘。
  // 这样"我知道文件在哪、我能拿着走"这个真实诉求被满足，而**代价为零** ——
  // 数据仍留在 userData 里，没有拆掉「卸载重装不丢数据」那道白送的保护。
  ipcMain.handle('backup:autoExport', async (event, payload, options) => {
    assertTrusted(event)
    const root = userDataDir()
    const picked = resolveDir(options?.dir)
    if (!picked.ok) return { ok: false, error: picked.error }
    const dir = /** @type {string} */ (picked.dir)

    // 落点闸门：只往"用户亲手选过"的目录写（详见 TRUSTED_DIR_FILE 的注释）。
    // 空 dir = 默认 userData/backups，是应用自己算出来的，直接放行。
    const requested = String(options?.dir || '').trim()
    if (requested && !samePath(dir, readTrustedDir(root)) && !hasOurBackups(dir)) {
      return {
        ok: false,
        dir,
        error: `「${dir}」不是本应用记录过的备份目录，已拒绝写入。请到「设置 → 数据与备份」重新选择一次备份目录`
      }
    }

    try {
      await fs.promises.mkdir(dir, { recursive: true })
      // F2：serialize 一次，两份共用同一份字符串
      const serialized = JSON.stringify(payload, null, 2)
      await writeFileAtomicAsync(path.join(dir, LATEST_BACKUP_NAME), serialized)

      const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)
      const file = path.join(dir, `${BACKUP_PREFIX}${stamp}.json`)
      await writeFileAtomicAsync(file, serialized)
      await rotateBackups(dir)
      return { ok: true, dir, path: file }
    } catch (error) {
      // 失败必须**说清原因**并让渲染层知道（F5）。以前这里没有任何返回值可用于判断，
      // 调用方的 catch 又是空的，于是"自动备份早就停了"这件事没人看得见。
      return { ok: false, dir, error: readableFsError(error, dir) }
    }
  })

  // 选一个备份目录（F1）。
  //
  // 选完**当场试写一次**再确认：不试的话，用户挑一个只读的盘符也能"设置成功"，
  // 而问题要到下一次自动备份（可能是一周后）才暴露，那时早就忘了自己改过什么。
  ipcMain.handle('backup:chooseDir', async (event) => {
    assertTrusted(event)
    const r = await dlg.showOpenDialog(getWindow(), {
      title: '选择备份目录',
      properties: ['openDirectory', 'createDirectory']
    })
    if (r.canceled || !r.filePaths?.length) return { ok: false, canceled: true }
    const dir = r.filePaths[0]
    try {
      fs.mkdirSync(dir, { recursive: true })
      const probe = path.join(dir, '.edu-workbench-write-test')
      fs.writeFileSync(probe, 'ok', 'utf-8')
      fs.unlinkSync(probe)
      // 试写成功才记进允许清单：**这是这个目录今后能被自动备份写入的唯一凭据**，
      // 写不进去的目录记下来只会让下次自动备份失败得更晚、更难查。
      writeTrustedDir(userDataDir(), dir)
      return { ok: true, dir }
    } catch (error) {
      return { ok: false, dir, error: readableFsError(error, dir) }
    }
  })

  // ── 更新前备份（批次六 · 8a）────────────────────────────────────────
  // 命名 / 轮转 / 7 天清理的实现在 main/preUpdateBackup.js，这里只做来源校验、
  // 取目录、把 fs 报错翻成人话。目录**永远**是 userData/backups：
  // 渲染层连一个目录参数都传不进来，也就没有"往任意目录写"这件事要防。

  ipcMain.handle('backup:preUpdateWrite', (event, payload) => {
    assertTrusted(event)
    const version = currentVersion()
    const result = writePreUpdateBackup({
      userDataDir: userDataDir(),
      payload,
      version,
      translateError: readableFsError
    })
    // 写成功了才给安装放行（见 preUpdateBackup.createPreUpdateGuard）。
    // 失败时**必须什么都不做**：一个"试过就算数"的标记会让安装在没有备份的
    // 情况下被放行 —— 那正是这个功能存在的理由被绕过。
    if (result.ok && preUpdateBackup) preUpdateBackup.mark(version)
    return result
  })

  ipcMain.handle('backup:listPreUpdate', (event) => {
    assertTrusted(event)
    // 保留规则（几份 / 几天）跟着清单一起回去：设置页那句话里的数字
    // 直接从这两个常量来，不再在界面里写死一份 —— 改一处就够。
    return {
      ok: true,
      dir: preUpdateDir(userDataDir()),
      items: listPreUpdateBackups(userDataDir()),
      keepMax: PRE_UPDATE_KEEP_MAX,
      pruneAfterDays: PRUNE_AFTER_DAYS,
      currentVersion: currentVersion()
    }
  })

  /**
   * 读某一份更新前备份的内容（回滚用）。
   *
   * 只认**文件名**，不认路径：渲染层能传进来的只有它从 backup:listPreUpdate 里
   * 看到的那几个名字，任何一个路径分隔符、目录跳转、或者不符合命名规则的名字
   * 一律拒绝。否则这就成了一个"让渲染层读本机任意文件"的原语 —— 而它读的东西
   * 紧接着会被解析、会被展示在确认框里。
   */
  ipcMain.handle('backup:readPreUpdate', (event, name) => {
    assertTrusted(event)
    const raw = String(name == null ? '' : name)
    const base = path.basename(raw)
    if (base !== raw || !parsePreUpdateName(base)) {
      return { ok: false, error: '这个文件名不是本应用的更新前备份，已拒绝读取' }
    }
    const file = path.join(preUpdateDir(userDataDir()), base)
    const read = readBackupFile(file)
    return read.ok ? { ok: true, name: base, data: read.data } : { ok: false, name: base, error: read.error }
  })

  // ── 旧数据检测（批次六 · 8b）────────────────────────────────────────
  // 卸载重装不丢数据（7a），但换电脑、userData 被清理、IndexedDB 损坏这三种情况下，
  // 应用会**空着启动**，而用户的数据其实还躺在上面那两个目录的备份文件里。
  // 这一对通道让界面能把这些文件找出来并读回来。
  //
  // 「能扫哪些目录」由这里定死（默认备份目录 + 用户亲手选过的那个），
  // 渲染层既传不进目录、也传不进路径 —— 只有一个主进程发出去的 token。
  // 详见 recoverScan.js 的文件头（包含"为什么不是自动导入"）。
  registerRecoverIpc({
    ipcMain: /** @type {any} */ (ipcMain),
    assertTrusted,
    userDataDir,
    dirs: () => recoverDirs(userDataDir()),
    readFile: readBackupFileAsync
  })
}

/**
 * 旧数据检测要看的目录，**只有两个，且都是本应用自己算出来的**：
 *
 *   ① `userData/backups` —— 自动备份与更新前备份的默认落点；
 *   ② `backup-dir.json` 里记着的那个 —— 用户在设置页**亲手选过**的目录
 *      （可以是 D 盘、U 盘），自动备份会写在那里。
 *
 * 刻意不接受渲染层传来的任何目录：那等于把"读任意路径"的能力交出去，
 * 而这条通道读到的内容会被解析、会被展示成"可以从这里恢复"。
 * 用户手动导出的文件仍在「导入数据」里选 —— 那条路有系统文件对话框，
 * 是用户本人点的，与这里的自动扫描不是一回事。
 * @param {any} userDataDir
 */
function recoverDirs(userDataDir) {
  const dirs = [preUpdateDir(userDataDir)]
  const trusted = readTrustedDir(userDataDir)
  if (trusted && !samePath(trusted, dirs[0])) dirs.push(trusted)
  return dirs
}

module.exports = {
  registerBackupIpc,
  resolveBackupDir,
  rotateBackups,
  readableFsError,
  readTrustedDir,
  writeTrustedDir,
  hasOurBackups,
  readBackupFile,
  recoverDirs,
  scanRecoverable,
  BACKUP_PREFIX,
  LATEST_BACKUP_NAME,
  MAX_IMPORT_BYTES,
  TRUSTED_DIR_FILE
}
