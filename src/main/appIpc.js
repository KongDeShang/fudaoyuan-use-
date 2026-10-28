/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 应用级 IPC：版本 / 数据目录 / 打开路径 / 恢复出厂 / 导出诊断信息。
 *
 * 从 main/index.js 拆出来的理由与 backupIpc / reportIpc / docsIpc 相同：
 * 探针与单测要能注册**同一份实现**去验真实的路径闸门与删除行为，
 * 而不是验一份自己抄的副本。index.js 一加载就要 require('electron')，
 * 这些判定放在那里就等于不可测。
 *
 * 依赖全部注入（app / shell / fs / path / userDataDir / now），
 * 所以 tests/appIpc.test.js 里能用假 app 把 factoryReset 真的跑一遍。
 */
const defaultFs = require('fs')
const defaultPath = require('path')
const { spawn: defaultSpawn } = require('child_process')
const os = require('os')
const { isInsideDir } = require('./trust')
const { buildDiagnosticsReport, summarizeDir, diagnosticsFileName, tailLines } = require('./diagnostics')
const { listCrashReports, summarizeCrashReport, crashReportsDir } = require('./crashGuard')
const { buildDiagnosticPackage, buildReadme, scrubErrors } = require('./diagnosticPackage')
const { gitHead } = require('./gitHead')

/**
 * 本次主进程的启动 id。渲染层用它区分「全新启动」与「窗口/页面重载」：
 * 同一次进程内重载不重播开机动画，完全退出再打开才重播。E2E 返回空串跳过动画。
 */
const APP_BOOT_ID = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

/**
 * 恢复出厂时保留的身份与授权文件。
 *
 * 这三个文件都不属于业务数据：
 *   · license.json：已购授权和设备绑定；
 *   · trial.json：试用台账，防止通过重置反复获得试用；
 *   · update-source.json：部署方配置的更新通道；
 *   · revoked.json：吊销名单覆盖，删掉等于让已失效授权重新生效。
 *
 * 其余 userData 内容全部清除，包括模型、备份、附件、日志、诊断和界面锁。
 * 用户自选的外部备份目录若在 userData 内，主进程会在执行前列为受保护目录；
 * 位于 userData 之外时本来就不在删除范围内。
 */
const FACTORY_RESET_KEEP = [
  'license.json',
  'trial.json',
  'update-source.json',
  'revoked.json'
]

/**
 * 恢复出厂**会清掉**什么、**保留**什么 —— 给界面上的确认框用（不额外读磁盘）。
 *
 * 恢复出厂的语义是"回到刚安装的工作台"，但授权与试用台账必须保留，
 * 否则重置会变成丢失已购授权或重复领取试用的入口。
 */
const FACTORY_RESET_SUMMARY = {
  clears: [
    '学生名单与全部业务记录',
    '设置、界面偏好与工作范围',
    'AI 会话、草稿与记忆',
    '本机下载的模型',
    '应用管理的自动备份与更新前备份',
    '导入的附件、照片与资料原件',
    '日志、诊断报告、缓存和临时文件',
    '界面锁、找回码与 onboarding 状态'
  ],
  keeps: [
    '已激活授权与设备绑定',
    '试用台账',
    '软件更新源配置',
    '程序安装文件',
    '外部备份目录中的用户文件'
  ]
}

/**
 * 设置页数据明细里允许直接清理的类别。
 *
 * 这里只收“丢了也会自动重建”的目录。学生数据、附件、模型和备份必须走各自
 * 的确认流程；把它们混进一个“清理缓存”按钮里，是最容易造成不可逆误删的写法。
 */
const STORAGE_CLEANUP_DIRS = Object.freeze({
  cache: [
    'Cache',
    'Code Cache',
    'GPUCache',
    'DawnCache',
    'DawnGraphiteCache',
    'DawnWebGPUCache',
    'ShaderCache'
  ],
  diagnostics: ['diagnostics']
})

/**
 * Chromium 自己会重建的运行时文件。恢复出厂时它们通常正被 Chromium 持有，
 * Windows 删不掉；只要 session.clearStorageData() 已经把逻辑数据清掉，
 * 这些文件留着不会把学生/业务记录带回来，不该让用户看到“重置没完成”。
 *
 * 注意：IndexedDB / Local Storage / Session Storage / WebStorage 只有在
 * `storageCleared === true` 时才算安全项；clearStorageData 失败时仍按失败报，
 * 不能把真正的业务库删除失败吞掉。
 */
const RESET_RUNTIME_ONLY = new Set([
  'Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache',
  'DawnWebGPUCache', 'ShaderCache', 'GrShaderCache', 'Dictionaries',
  'DIPS', 'DIPS-wal', 'Network', 'Session Storage', 'Shared Dictionary',
  'WebStorage', 'IndexedDB', 'Local Storage', 'lockfile',
  'declarative_performance_observer.db', 'declarative_performance_observer.db-journal'
])

/** 诊断报告落点
 * @param {any} userDataDir
 */
function diagnosticsDir(userDataDir) {
  return defaultPath.join(userDataDir, 'diagnostics')
}

/** 递归数文件条数；目录不存在或读不动时返回 null，让界面显示“无法统计”。
 * @param {any} dir
 * @param {any} fs
 * @param {any} path
 */
function countFiles(dir, fs, path) {
  let total = 0
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        const nested = countFiles(full, fs, path)
        if (nested == null) return null
        total += nested
      } else if (entry.isFile()) {
        total += 1
      }
    }
    return total
  } catch (error) {
    return error && error.code === 'ENOENT' ? 0 : null
  }
}

/**
 * 用户亲手选过的备份目录若位于 userData 内，返回它的一级目录名。
 * 恢复出厂会跳过这一项，避免把用户自己的文件夹当成应用数据递归删除。
 */
/**
 * @param {any} userData
 * @param {any} fs
 * @param {any} path
 */
function protectedBackupTopLevel(userData, fs, path) {
  try {
    const config = JSON.parse(fs.readFileSync(path.join(userData, 'backup-dir.json'), 'utf8'))
    const dir = String(config && config.dir || '').trim()
    if (!dir || !path.isAbsolute(dir)) return ''
    const rel = path.relative(userData, path.resolve(dir))
    if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return ''
    return rel.split(path.sep).filter(Boolean)[0] || ''
  } catch (_) {
    return ''
  }
}

/** 恢复出厂影响预览里可由主进程统计的那部分。
 * @param {any} userData
 * @param {any} fs
 * @param {any} path
 */
function factoryResetStats(userData, fs, path) {
  const count = (/** @type {any} */ name) => countFiles(path.join(userData, name), fs, path)
  const attachmentDirs = ['documents', 'policy-files', 'comp-files', 'photos', 'attachments']
  const attachmentCounts = attachmentDirs.map(count)
  return {
    models: count('models'),
    backups: count('backups'),
    diagnostics: count('diagnostics'),
    attachments: attachmentCounts.some(value => value == null)
      ? null
      : attachmentCounts.reduce((/** @type {any} */ sum, /** @type {any} */ value) => sum + value, 0)
  }
}

/**
 * 采集主进程侧的信息（环境、路径、目录占用、模型清单、崩溃报告尾部）。
 *
 * 抽成函数而不是在两个 handler 里各写一遍：`app:diagnostics`（一份 txt）与
 * `app:exportDiagnosticPackage`（一个 zip）要的是**同一份**环境画像，
 * 抄第二遍的下场是两份报告里的目录占用、崩溃清单慢慢长得不一样，
 * 而排查时正是拿这两份互相对照的。
 */
/** @param {any} o */
function collectMainInfo({ app, fs, path, userDataDir, now }) {
  const modelsDir = path.join(userDataDir, 'models')
  const reportsDir = crashReportsDir(userDataDir)

  const models = []
  try {
    for (const ent of fs.readdirSync(modelsDir, { withFileTypes: true })) {
      if (!ent.isFile()) continue
      const st = fs.statSync(path.join(modelsDir, ent.name))
      models.push({ name: ent.name, bytes: st.size })
    }
  } catch (_) {}

  const crashes = listCrashReports({ dir: reportsDir, fs, path }).slice(0, 5).map((/** @type {any} */ c) => {
    let tail = ''
    let summary = null
    try {
      const text = fs.readFileSync(path.join(reportsDir, c.file), 'utf8')
      tail = tailLines(text, 12)
      summary = summarizeCrashReport(text)
    } catch (_) {}
    return { ...c, tail, summary }
  })

  return {
    mainInfo: {
      runtime: {
        version: app.getVersion(),
        gitHead: gitHead(),
        isPackaged: app.isPackaged,
        electron: process.versions.electron,
        node: process.versions.node,
        chrome: process.versions.chrome,
        platform: process.platform,
        arch: process.arch,
        locale: app.getLocale ? app.getLocale() : '',
        uptimeSec: process.uptime(),
        rssBytes: process.memoryUsage().rss
      },
      paths: { 数据目录: userDataDir, 诊断报告: diagnosticsDir(userDataDir), 模型目录: modelsDir },
      usage: summarizeDir(userDataDir, { fs, path }),
      models,
      crashes
    },
    // 打包侧信息（档位、各运行时版本）与 mainInfo.runtime 同源，只是换了个用法：
    // 报告里是给人读的一行字，json 里是给机器读的字段。
    appInfo: {
      gitHead: gitHead(),
      isPackaged: app.isPackaged,
      electron: process.versions.electron,
      node: process.versions.node,
      chrome: process.versions.chrome,
      platform: process.platform,
      arch: process.arch,
      locale: app.getLocale ? app.getLocale() : ''
    },
    systemInfo: {
      操作系统: `${process.platform} ${process.arch}`,
      平台: process.getSystemVersion ? process.getSystemVersion() : '',
      CPU: String(process.env.PROCESSOR_IDENTIFIER || '').trim(),
      CPU核心数: os.cpus().length,
      内存总量GB: Number((os.totalmem() / 1024 / 1024 / 1024).toFixed(1)),
      空闲内存GB: Number((os.freemem() / 1024 / 1024 / 1024).toFixed(1)),
      已运行分钟: Math.round(process.uptime() / 60),
      进程内存MB: Number((process.memoryUsage().rss / 1024 / 1024).toFixed(1)),
      数据目录: userDataDir,
      数据目录占用MB: Number((summarizeDir(userDataDir, { fs, path }).totalBytes / 1024 / 1024).toFixed(1)),
      导出时间: now.toISOString()
    },
    models,
    modelsDir,
    reportsDir
  }
}

/** @param {any} o */
function registerAppIpc({
  ipcMain,
  assertTrusted,
  app,
  shell,
  dialog,
  session,
  fs = defaultFs,
  path = defaultPath,
  userDataDir,
  getAbnormalExit = () => false,
  now = () => new Date(),
  spawn = defaultSpawn,
  execPath = process.execPath
}) {
  ipcMain.handle('app:version', (/** @type {any} */ event) => {
    assertTrusted(event)
    return app.getVersion()
  })

  ipcMain.handle('app:bootInfo', (/** @type {any} */ event) => {
    assertTrusted(event)
    return { id: process.env.EDU_E2E === '1' ? '' : APP_BOOT_ID }
  })

  // 启动自检（P1-5 / 愿景 F3）：上次异常退出 + 存在完整备份时，渲染层给恢复提示。
  ipcMain.handle('app:startupHealth', (/** @type {any} */ event) => {
    assertTrusted(event)
    const backup = path.join(userDataDir(), 'backups', '最新完整备份.zip')
    let hasBackup = false
    try { hasBackup = fs.existsSync(backup) } catch (_) {}
    return { abnormalExit: getAbnormalExit(), hasBackup }
  })

  ipcMain.handle('app:userDataPath', (/** @type {any} */ event) => {
    assertTrusted(event)
    return app.getPath('userData')
  })

  /**
   * 数据目录占用（批次五 · 7b）。
   *
   * 设置页要能回答一个很具体的问题：**我的数据到底在这台电脑的哪儿、占了多大**。
   * 在这之前，界面只说一句"数据存储：IndexedDB"，用户既找不到它、也不知道它有多大，
   * 于是"卸载重装会不会丢"这种问题只能靠猜 —— 而猜错的代价是重装一次、数据全没。
   *
   * 只读：读 userData 的直接子项与各自体积（递归到 summarizeDir 的上限）。
   * 不读文件内容，也不往网络上去，符合本项目"诊断只数条数不取正文"的一贯口径。
   *
   * 与 `app:diagnostics` 里那份目录占用是同一个 `summarizeDir` —— 一份实现
   * 两个出口（报告里那段文字、界面上这张卡片），免得两处各算一遍再对不上。
   *
   * 两处"0 也可能是谎"的地方单独标出来（readable / 目录不存在）：
   * summarizeDir 读不动就返回 0，而**"读不动"和"真的是空的"在界面上长得一样**。
   * 诊断报告里那段文字是将就着看的，卡片不是 —— 用户就是拿这张卡判断
   * "要不要清一清"的，把"没权限看"说成"0 B"，他会以为里面没东西。
   */
  ipcMain.handle('app:storageInfo', (/** @type {any} */ event) => {
    assertTrusted(event)
    const userData = app.getPath('userData')
    if (!fs.existsSync(userData)) {
      // 首次启动、还没落过盘：这不是错误，但也不能报成"占用 0 B"的一份明细
      return { ok: false, error: '数据目录尚未创建（应用写入一次数据后才会生成）', userDataDir: userData }
    }
    const { totalBytes, entries } = summarizeDir(userData, { fs, path })
    const list = entries.map((e) => {
      let readable = true
      try {
        fs.statSync(path.join(userData, e.name))
      } catch (_) {
        readable = false
      }
      return { ...e, readable }
    })
    // 占地方的大头排前面：用户看这一列就是为了找"谁把盘吃满了"
    list.sort((a, b) => b.bytes - a.bytes)
    return { ok: true, userDataDir: userData, totalBytes, entries: list }
  })

  /**
   * 数据明细里的分项清理。
   *
   * `category` 只能命中上面的白名单；路径由主进程拼，渲染层不能传任意目录。
   * 删除失败逐项返回，不把“部分成功”说成整体成功。
   */
  ipcMain.handle('app:cleanupStorageCategory', async (/** @type {any} */ event, /** @type {any} */ category) => {
    assertTrusted(event)
    const names = (/** @type {Record<string, string[]>} */ (STORAGE_CLEANUP_DIRS))[String(category || '')]
    if (!names) return { ok: false, error: '这一类数据不支持在这里直接清理' }

    const userData = app.getPath('userData')
    let removedBytes = 0
    const failed = []
    for (const name of names) {
      const full = path.join(userData, name)
      try {
        if (!fs.existsSync(full)) continue
        removedBytes += summarizeDir(full, { fs, path }).totalBytes
        fs.rmSync(full, { recursive: true, force: true })
      } catch (error) {
        failed.push({ name, error: String((error && error.message) || error) })
      }
    }
    return failed.length
      ? { ok: false, failed, removedBytes, error: '部分缓存文件正在使用，未能全部清理' }
      : { ok: true, removedBytes }
  })

  ipcMain.handle('app:openPath', async (/** @type {any} */ event, /** @type {any} */ p) => {
    assertTrusted(event)
    const userData = path.resolve(app.getPath('userData'))
    // 闸门在 trust.js 的 isInsideDir：比到分隔符，否则 ".../userData-evil"
    // 这类同前缀的兄弟目录会被判为"在里面"（前缀比较是路径校验最经典的洞）。
    if (!isInsideDir(p, userData)) throw new Error('路径越界')
    // shell.openPath 返回空串表示成功、非空表示系统打不开的原因；吞掉它，
    // 界面就永远不知道“打开目录”到底成没成（备份子目录尚未创建时尤其常见）。
    return await shell.openPath(path.resolve(String(p || '')))
  })

  /**
   * P-3：卸载程序。只对安装版可用（开发/未安装返回不可用，界面据此隐藏按钮）。
   * 卸载器由安装目录里的 Uninstall*.exe 提供；先让应用退出，再拉起卸载向导。
   */
  function findUninstaller() {
    try {
      const dir = path.dirname(execPath)
      const hit = fs.readdirSync(dir).find(/** @param {string} n */ n => /^Uninstall.*\.exe$/i.test(n))
      return hit ? path.join(dir, hit) : ''
    } catch (_) {
      return ''
    }
  }
  function uninstallState() {
    if (app.isPackaged === false) return { ok: true, available: false, reason: 'dev' }
    const uninstaller = findUninstaller()
    return uninstaller
      ? { ok: true, available: true, reason: '' }
      : { ok: true, available: false, reason: 'not-installed' }
  }

  ipcMain.handle('app:uninstallInfo', async (/** @type {any} */ event) => {
    assertTrusted(event)
    return uninstallState()
  })

  ipcMain.handle('app:uninstall', async (/** @type {any} */ event) => {
    assertTrusted(event)
    const state = uninstallState()
    if (!state.available) return state
    const uninstaller = findUninstaller()
    try {
      // 不传 /S：让用户看到卸载向导；先退出应用，避免文件占用导致卸载失败。
      const child = spawn(uninstaller, [], { detached: true, stdio: 'ignore' })
      if (child && typeof child.unref === 'function') child.unref()
      setTimeout(() => { try { app.quit() } catch (_) { /* 退出失败也把结果交给界面 */ } }, 300)
      return { ok: true, available: true, reason: '' }
    } catch (error) {
      return { ok: false, available: true, reason: String((error && error.message) || error) }
    }
  })

  ipcMain.handle('app:factoryReset', async (/** @type {any} */ event) => {
    assertTrusted(event)
    const userData = app.getPath('userData')
    const failed = []
    const protectedTopLevel = protectedBackupTopLevel(userData, fs, path)
    const keep = new Set([...FACTORY_RESET_KEEP, protectedTopLevel].filter(Boolean))

    // 先让 Electron 自己清一遍 Cookie / LocalStorage / IndexedDB / SessionStorage
    // 与 HTTP 缓存。只靠渲染层 destroyStorage 清不掉 Chromium 持有的 Cache/Network
    // 等目录，主进程随后 rmSync 会大面积 EBUSY（实测 18 项），用户只看到“重置没完成”。
    let storageCleared = false
    try {
      if (session && session.defaultSession) {
        await session.defaultSession.clearStorageData()
        await session.defaultSession.clearCache()
        storageCleared = true
      }
    } catch (_) {
      // 清不掉就仍按真实失败报；不能因为这一步异常就把锁着的业务库当成“可忽略”。
    }

    for (const name of fs.readdirSync(userData)) {
      if (keep.has(name)) continue
      const full = path.join(userData, name)
      try {
        if (fs.statSync(full).isDirectory()) fs.rmSync(full, { recursive: true, force: true })
        else fs.unlinkSync(full)
      } catch (error) {
        // 以前这里是一个空 catch：删不掉就静默跳过，用户以为"恢复出厂"清干净了，
        // 实际上一部分文件还在。把删不掉的报回去，界面才能如实说一句。
        failed.push({ name, error: String((error && error.message) || error) })
      }
    }

    const fatal = storageCleared ? failed.filter(item => !RESET_RUNTIME_ONLY.has(item.name)) : failed
    return fatal.length ? { ok: false, failed: fatal } : { ok: true, failed: [] }
  })

  /**
   * 恢复出厂"会清什么 / 会留什么"（审计 L2 的界面那半）。
   *
   * 确认框原先只有一句"清除所有数据，此操作不可撤销" —— 而这句话**不准确**：
   * 备份、授权、模型、用户自己导进来的资料都留着。含糊的措辞让用户在最需要
   * 重置的时候不敢按，或者按了之后以为附件也没了。
   * 清单本体在主进程（就在 `FACTORY_RESET_KEEP` 旁边），界面只负责显示。
   */
  ipcMain.handle('app:factoryResetInfo', async (/** @type {any} */ event) => {
    assertTrusted(event)
    const userData = app.getPath('userData')
    return {
      ok: true,
      ...FACTORY_RESET_SUMMARY,
      stats: factoryResetStats(userData, fs, path)
    }
  })

  /**
   * 导出诊断信息：渲染层把界面侧的少量信息传进来，主进程补齐环境、目录占用、
   * 崩溃报告，写成一个 txt 落到 userData/diagnostics/，返回路径。
   *
   * ⚠️ **渲染层报错必须先脱敏**（审计 S3）。`rendererErrors` 收的是 `error.message`
   * 全文，而业务报错经常自带学生信息（真实例子："读取学号 2024010001 失败"）；
   * 报告正文却印着"不含任何学生数据的正文，可安全发送给开发者" ——
   * 用户正是照着这句话把这份 txt **贴进聊天窗口**发出去的。
   * zip 那条路早在交给 buildDiagnosticsReport 之前就洗过了
   * （见 diagnosticPackage 的 `scrubErrors`），只有 txt 这条路漏了。
   * 所以这里复用**同一份**清洗函数，而不是各写一遍脱敏规则。
   */
  ipcMain.handle('app:diagnostics', async (/** @type {any} */ event, /** @type {any} */ rendererInfo) => {
    assertTrusted(event)
    const userData = app.getPath('userData')
    const collected = collectMainInfo({ app, fs, path, userDataDir: userData, now: now() })

    const info = rendererInfo && typeof rendererInfo === 'object' ? rendererInfo : {}
    const safeRendererInfo = Array.isArray(info.errors)
      ? { ...info, errors: scrubErrors(info.errors) }
      : info

    const text = buildDiagnosticsReport({
      now: now(),
      mainInfo: collected.mainInfo,
      rendererInfo: safeRendererInfo
    })

    const dir = diagnosticsDir(userData)
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, diagnosticsFileName(now()))
    fs.writeFileSync(file, text, 'utf8')
    return { ok: true, path: file, dir }
  })

  /**
   * 一键导出诊断包（批次四 · 4C）：一个 zip，落在 userData/diagnostics/。
   *
   * 与上面那个 txt 的关系写在 diagnosticPackage.js 的文件头：txt 适合贴进
   * 聊天窗口，zip 适合整个发过来，两者并存不互相替代。
   *
   * 渲染层负责给"只有它知道"的那几样（操作日志、设置、当前页、界面报错、
   * 档位），主进程负责环境与目录占用 —— 但**脱敏一律在主进程做**：
   * 让渲染层自己洗一遍再交过来的话，"洗没洗干净"就取决于每个调用点记不记得，
   * 而这是唯一一个"漏一处就等于把学生数据发出去"的地方。
   *
   * rendererInfo 里**不要**带授权码（见 Settings.vue 的调用点：只传档位名与
   * 是否已激活两个值）。即便真的传进来，settings 那一侧也会被 SECRET_KEY_RE 拦掉。
   */
  ipcMain.handle('app:exportDiagnosticPackage', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const userData = app.getPath('userData')
    const p = payload && typeof payload === 'object' ? payload : {}
    const collected = collectMainInfo({ app, fs, path, userDataDir: userData, now: now() })

    const { fileName, buffer } = buildDiagnosticPackage({
      now: now(),
      version: app.getVersion(),
      appInfo: { ...collected.appInfo, tierLabel: p.tierLabel, activated: p.activated === true },
      systemInfo: collected.systemInfo,
      mainInfo: collected.mainInfo,
      rendererInfo: p.rendererInfo,
      logs: Array.isArray(p.logs) ? p.logs : [],
      settings: p.settings,
      modelInfo: { ...(p.modelInfo || {}), 本地模型文件: collected.models },
      // 带 feedback 时同一个包会改名成「反馈包」并在里面多一个 反馈.txt
      // 与 截图/ 目录 —— 反馈的"备选通道"就是复用它，不再单开一条打包逻辑
      feedback: p.feedback && typeof p.feedback === 'object' ? p.feedback : null
    })

    const dir = diagnosticsDir(userData)
    fs.mkdirSync(dir, { recursive: true })
    // 同一秒连点两次导出会同名：加序号而不是覆盖，让两次结果都在
    let file = path.join(dir, fileName)
    let i = 1
    while (fs.existsSync(file)) file = path.join(dir, fileName.replace(/\.zip$/, `-${i++}.zip`))
    fs.writeFileSync(file, buffer)
    return { ok: true, path: file, dir, bytes: buffer.length }
  })

  /**
   * 诊断包预览（P1-4 / 愿景 F2）：导出前把「包里有什么 / 没有什么」给渲染层，
   * 让用户在确认导出前先看到清单 —— 而不是导出完了才发现里面装了什么。
   * 复用 buildReadme（与打包时同一份内容，不另抄清单）。
   */
  ipcMain.handle('app:diagnosticPackagePreview', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const p = payload && typeof payload === 'object' ? payload : {}
    const readme = buildReadme({
      version: app.getVersion(),
      tierLabel: p.tierLabel,
      now: now(),
      withFeedback: !!(p.feedback && typeof p.feedback === 'object'),
      screenshotCount: Array.isArray(p.screenshots) ? p.screenshots.length : 0
    })
    return { ok: true, readme }
  })
}

module.exports = {
  registerAppIpc,
  FACTORY_RESET_KEEP,
  FACTORY_RESET_SUMMARY,
  STORAGE_CLEANUP_DIRS,
  diagnosticsDir
}
