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
const os = require('os')
const { isInsideDir } = require('./trust')
const { buildDiagnosticsReport, summarizeDir, diagnosticsFileName, tailLines } = require('./diagnostics')
const { listCrashReports, crashReportsDir } = require('./crashGuard')
const { buildDiagnosticPackage, scrubErrors } = require('./diagnosticPackage')

/**
 * 恢复出厂时**保留**的目录 / 文件。
 *
 * models 刻意保留：恢复出厂清的是**业务数据**，而模型是可执行资源、不是数据。
 * 用户点这个按钮的意图是清空学生数据，不是删掉自己下的那份 1.1GB 模型 ——
 * 业务数据有导出和二次确认，模型只能重新下载，弱网/内网机器上可能根本下不回来。
 * 删除入口在「本地模型」页单独提供（models:delete），不该藏在一个叫"恢复出厂"的按钮里。
 * 附带说明：档位偏好 model-pref.json 会被清掉，那属于无害降级（回到自动选档），不特殊处理。
 *
 * diagnostics 也保留：它是刚生成的诊断报告，清掉只会让用户失去刚导出的东西；
 * 它本来就在 userData 下，用户想删自己删。
 *
 * ⚠️ backups 必须保留 —— 这是在修一条**真正的数据全丢路径**，不是顺手加的。
 * 这个列表原先没有 backups，而下面的循环会删掉 userData 下所有不在列表里的东西，
 * 于是 userData/backups/（最新备份 + 自动备份轮转 20 份 + 全部 pre-update-*.bak）
 * 会与业务数据在**同一次点击**里一起消失：用户手里的数据没了，本机仅存的
 * 救援副本也没了。而确认框只说"清除所有数据"，不会告诉他还删了备份。
 *
 * 语义上这是自洽的：「恢复出厂 = 清空业务数据（IndexedDB / 本地存储）」，
 * 而**备份是救援副本、模型是可执行资源、授权是用户买来的凭据**，三者都不属于"业务数据"。
 * 真要连备份一起清，用户可以在备份卡里逐份删，或直接删 userData 目录 ——
 * 那是两个各自独立、说得清后果的动作，不该藏在一个按钮里。
 *
 * ⚠️ license.json 同样必须保留。它原先不在列表里，于是「恢复出厂」会**顺手把授权删掉**：
 * 用户（或客服指导他）点一次，已购买的档位就没了，得重新输入激活码。
 * 而"恢复出厂"在故障排查里是**常用建议**（数据坏了先重置一次）——
 * 让一个排障动作产生"授权丢失"这种新工单，是最不划算的。
 * 授权落盘的位置与"每次读都重新验签"见 license.js；它不是学生数据，也没有"清掉"的语义。
 *
 * ⚠️ **documents / policy-files / comp-files 也必须保留**（审计 L2）。
 * 这三个目录装的是**用户自己导进来的文件**：资料库的 PDF、政策库与竞赛的附件。
 * 它们原先不在列表里，而这个循环会删掉 userData 下所有不在列表里的东西 ——
 * 于是「恢复出厂」把用户导入的原始材料一起清了，而且**没有任何办法找回**：
 * `recordFilesIpc` 明确写着"附件不进备份包"（备份里只有数据记录，没有文件本体），
 * 回收站也不保证有。清掉的是别处不存在的东西，这与"清空业务数据"不是一回事。
 * 删除入口在各自页面上单独提供（docs:deleteFile / policy:deleteFile / comp:deleteFile）。
 */
const FACTORY_RESET_KEEP = [
  'IndexedDB', 'Local Storage', 'Session Storage',
  'models', 'diagnostics', 'backups', 'license.json',
  // 用户自己导进来的文件（不可再生）
  'documents', 'policy-files', 'comp-files'
]

/**
 * 恢复出厂**会清掉**什么、**保留**什么 —— 给界面上的确认框用（不额外读磁盘）。
 *
 * 为什么要把这件事说出来：上面每一条"保留"都是**用户最怕丢的东西**
 * （备份、授权、自己导进来的材料），而按钮上的字是"清除所有数据"。
 * 不写清楚，用户只能在"可能丢材料"和"不敢重置"之间猜 —— 而这个按钮
 * 恰恰是故障排查时的常用建议。
 */
const FACTORY_RESET_SUMMARY = {
  clears: ['学生名单与各类业务记录', '操作日志与统计', '界面设置与偏好', '未完成的草稿'],
  keeps: ['备份文件（含最新备份与轮转副本）', '本地模型（可单独删除）', '授权（激活码）', '自己导入的资料与附件']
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

/** 诊断报告落点 */
function diagnosticsDir(userDataDir) {
  return defaultPath.join(userDataDir, 'diagnostics')
}

/**
 * 采集主进程侧的信息（环境、路径、目录占用、模型清单、崩溃报告尾部）。
 *
 * 抽成函数而不是在两个 handler 里各写一遍：`app:diagnostics`（一份 txt）与
 * `app:exportDiagnosticPackage`（一个 zip）要的是**同一份**环境画像，
 * 抄第二遍的下场是两份报告里的目录占用、崩溃清单慢慢长得不一样，
 * 而排查时正是拿这两份互相对照的。
 */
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

  const crashes = listCrashReports({ dir: reportsDir, fs, path }).slice(0, 5).map((c) => {
    let tail = ''
    try {
      tail = tailLines(fs.readFileSync(path.join(reportsDir, c.file), 'utf8'), 12)
    } catch (_) {}
    return { ...c, tail }
  })

  return {
    mainInfo: {
      runtime: {
        version: app.getVersion(),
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

function registerAppIpc({
  ipcMain,
  assertTrusted,
  app,
  shell,
  dialog,
  fs = defaultFs,
  path = defaultPath,
  userDataDir,
  now = () => new Date()
}) {
  ipcMain.handle('app:version', (event) => {
    assertTrusted(event)
    return app.getVersion()
  })

  ipcMain.handle('app:userDataPath', (event) => {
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
  ipcMain.handle('app:storageInfo', (event) => {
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
  ipcMain.handle('app:cleanupStorageCategory', async (event, category) => {
    assertTrusted(event)
    const names = STORAGE_CLEANUP_DIRS[String(category || '')]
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

  ipcMain.handle('app:openPath', async (event, p) => {
    assertTrusted(event)
    const userData = path.resolve(app.getPath('userData'))
    // 闸门在 trust.js 的 isInsideDir：比到分隔符，否则 ".../userData-evil"
    // 这类同前缀的兄弟目录会被判为"在里面"（前缀比较是路径校验最经典的洞）。
    if (!isInsideDir(p, userData)) throw new Error('路径越界')
    await shell.openPath(path.resolve(String(p || '')))
  })

  ipcMain.handle('app:factoryReset', async (event) => {
    assertTrusted(event)
    const userData = app.getPath('userData')
    const failed = []
    for (const name of fs.readdirSync(userData)) {
      if (FACTORY_RESET_KEEP.includes(name)) continue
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
    return failed.length ? { ok: false, failed } : { ok: true, failed: [] }
  })

  /**
   * 恢复出厂"会清什么 / 会留什么"（审计 L2 的界面那半）。
   *
   * 确认框原先只有一句"清除所有数据，此操作不可撤销" —— 而这句话**不准确**：
   * 备份、授权、模型、用户自己导进来的资料都留着。含糊的措辞让用户在最需要
   * 重置的时候不敢按，或者按了之后以为附件也没了。
   * 清单本体在主进程（就在 `FACTORY_RESET_KEEP` 旁边），界面只负责显示。
   */
  ipcMain.handle('app:factoryResetInfo', async (event) => {
    assertTrusted(event)
    return { ok: true, ...FACTORY_RESET_SUMMARY }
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
  ipcMain.handle('app:diagnostics', async (event, rendererInfo) => {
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
  ipcMain.handle('app:exportDiagnosticPackage', async (event, payload) => {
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
}

module.exports = {
  registerAppIpc,
  FACTORY_RESET_KEEP,
  FACTORY_RESET_SUMMARY,
  STORAGE_CLEANUP_DIRS,
  diagnosticsDir
}
