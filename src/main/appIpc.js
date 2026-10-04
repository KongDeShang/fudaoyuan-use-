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
const { isInsideDir } = require('./trust')
const { buildDiagnosticsReport, summarizeDir, diagnosticsFileName, tailLines } = require('./diagnostics')
const { listCrashReports, crashReportsDir } = require('./crashGuard')

/**
 * 恢复出厂时**保留**的目录。
 *
 * models 刻意保留：恢复出厂清的是**业务数据**，而模型是可执行资源、不是数据。
 * 用户点这个按钮的意图是清空学生数据，不是删掉自己下的那份 1.1GB 模型 ——
 * 业务数据有导出和二次确认，模型只能重新下载，弱网/内网机器上可能根本下不回来。
 * 删除入口在「本地模型」页单独提供（models:delete），不该藏在一个叫"恢复出厂"的按钮里。
 * 附带说明：档位偏好 model-pref.json 会被清掉，那属于无害降级（回到自动选档），不特殊处理。
 *
 * diagnostics 也保留：它是刚生成的诊断报告，清掉只会让用户失去刚导出的东西；
 * 它本来就在 userData 下，用户想删自己删。
 */
const FACTORY_RESET_KEEP = ['IndexedDB', 'Local Storage', 'Session Storage', 'models', 'diagnostics']

/** 诊断报告落点 */
function diagnosticsDir(userDataDir) {
  return defaultPath.join(userDataDir, 'diagnostics')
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
   * 导出诊断信息：渲染层把界面侧的少量信息传进来，主进程补齐环境、目录占用、
   * 崩溃报告，写成一个 txt 落到 userData/diagnostics/，返回路径。
   */
  ipcMain.handle('app:diagnostics', async (event, rendererInfo) => {
    assertTrusted(event)
    const userData = app.getPath('userData')
    const modelsDir = path.join(userData, 'models')
    const reportsDir = crashReportsDir(userData)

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

    const text = buildDiagnosticsReport({
      now: now(),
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
        paths: { 数据目录: userData, 诊断报告: diagnosticsDir(userData), 模型目录: modelsDir },
        usage: summarizeDir(userData, { fs, path }),
        models,
        crashes
      },
      rendererInfo: rendererInfo && typeof rendererInfo === 'object' ? rendererInfo : {}
    })

    const dir = diagnosticsDir(userData)
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, diagnosticsFileName(now()))
    fs.writeFileSync(file, text, 'utf8')
    return { ok: true, path: file, dir }
  })
}

module.exports = { registerAppIpc, FACTORY_RESET_KEEP, diagnosticsDir }
