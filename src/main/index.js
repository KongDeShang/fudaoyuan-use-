const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron')
const path = require('path')
const { createAssertTrusted } = require('./trust')
const { registerCrashGuard } = require('./crashGuard')
const { registerAppIpc } = require('./appIpc')
const { registerLlmIpc, runSelfVerify, disposeSession, releaseTierForRemoval } = require('./llm/llmEngine')
const { registerModelsIpc } = require('./llm/modelManager')
const { registerBackupIpc } = require('./backupIpc')
const { registerReportIpc } = require('./reportIpc')
const { registerDocsIpc } = require('./docsIpc')

let mainWindow

const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

const CSP_PROD = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

const CSP_DEV = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self'",
  "connect-src 'self' ws: http://localhost:5173",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

function registerIpc() {
  // 来源校验与路径闸门见 main/trust.js。原先这里用 url.startsWith('file://')，
  // 那个判断本身没错（file: 后面接不上别人），但它和 openPath 的前缀比较一样，
  // 属于"看起来对"的写法 —— 拆出去之后有 tests/trust.test.js 逐条盯着，
  // 而不是只能靠"打包后跑一遍看崩不崩"。
  const assertTrusted = createAssertTrusted({ isPackaged: app.isPackaged })

  // 应用信息：版本 / 数据目录 / 打开路径 / 恢复出厂 / 导出诊断 —— 实现见 main/appIpc.js。
  // 拆出去的理由与 backupIpc / reportIpc / docsIpc 相同：探针与单测要能注册
  // **同一份实现**，验的是真的路径闸门与真的删除循环，而不是一份抄来的副本。
  registerAppIpc({
    ipcMain,
    assertTrusted,
    app,
    shell,
    dialog,
    userDataDir: () => app.getPath('userData')
  })

  // 备份（导出 / 导入 / 自动备份 / 选目录）—— 实现见 main/backupIpc.js。
  // 拆出去是为了让探针能注册**同一份**实现去验真实的落盘与轮转，
  // 而不是验一份自己抄的副本；与 registerLlmIpc / registerModelsIpc 同理。
  registerBackupIpc({
    ipcMain,
    assertTrusted,
    getWindow: () => mainWindow,
    userDataDir: () => app.getPath('userData')
  })

  // AI 报告页落盘（report:open）—— 实现见 main/reportIpc.js。
  // 为什么不放在渲染层用 Blob URL：打包后 blob: 被 setWindowOpenHandler 拦掉，
  // "导出报告页"点了没反应；落盘到 userData/reports 再交给系统浏览器才是通的。
  registerReportIpc({
    ipcMain,
    assertTrusted,
    userDataDir: () => app.getPath('userData')
  })

  // 文档资料库 —— 实现见 main/docsIpc.js（扩展名白名单 + 体积上限 + 落点复核）。
  // 拆出去的理由与 backupIpc 相同：探针要注册**同一份实现**才有意义。
  registerDocsIpc({
    ipcMain,
    assertTrusted,
    userDataDir: () => app.getPath('userData')
  })

  // 本地模型引擎（node-llama-cpp，仅主进程）。
  // assertTrusted 由这里传入 —— 引擎内不再复制一份来源校验，避免同一段规则两处维护。
  registerLlmIpc({ ipcMain, assertTrusted })

  // 模型分发。release 钩子必须接：llama.cpp 把 GGUF 内存映射在进程里，
  // 删除前不释放会话，Windows 上 rmSync 必然 EPERM。
  registerModelsIpc({ ipcMain, assertTrusted, release: releaseTierForRemoval })
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 768,
    minHeight: 600,
    title: '教育工作台',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // preload 只用到 require('electron')，沙箱下完全可用；
      // 开启后渲染进程拿不到 Node，即使 XSS 也难落地。
      sandbox: true
    }
  })

  // CSP
  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [app.isPackaged ? CSP_PROD : CSP_DEV]
      }
    })
  })

  // 应用内不允许任何跳转（hash 路由的 URL 变化不触发 will-navigate），
  // 外链一律交给系统浏览器，防止被导航到任意页面。
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow.webContents.getURL()
    if (url.split('#')[0] !== current.split('#')[0]) {
      event.preventDefault()
      try {
        const u = new URL(url)
        if (EXTERNAL_PROTOCOLS.has(u.protocol)) shell.openExternal(url)
      } catch (_) {}
    }
  })

  // 外部链接用系统浏览器打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const u = new URL(url)
      if (EXTERNAL_PROTOCOLS.has(u.protocol)) {
        shell.openExternal(url)
        return { action: 'deny' }
      }
    } catch (_) {}
    return { action: 'deny' }
  })

  if (app.isPackaged) {
    mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'))
  } else {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools()
  }
}

/**
 * 崩溃与未捕获异常的兜底 —— 实现见 main/crashGuard.js。
 *
 * 注册点在 whenReady **之前**：启动阶段抛的错（模型目录、备份目录初始化）
 * 同样需要留下报告，而那正是最需要报告的一段 —— 打包后前端只有一个白窗口，
 * 没有报告就只能让用户口述"我点了一下它就没了"。
 */
registerCrashGuard({
  app,
  dialog,
  userDataDir: () => app.getPath('userData')
})

app.whenReady().then(() => {
  registerIpc()
  createWindow()

  // 安装自检：EDU_LLM_VERIFY=1 时加载模型 + 生成一次，结果写 userData/llm-verify.json。
  // 这也是验证"打包后 node-llama-cpp 原生二进制真的可用"的唯一手段 ——
  // 开发机 node_modules 完整，永远复现不了打包缺失（asarUnpack 漏了就是线上才炸）。
  if (process.env.EDU_LLM_VERIFY === '1') {
    runSelfVerify().then((r) => {
      console.log('[LLM-VERIFY]', JSON.stringify(r))
      if (process.env.EDU_LLM_VERIFY_EXIT === '1') setTimeout(() => app.quit(), 500)
    })
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

/**
 * 退出前释放模型会话。
 *
 * ModelSession 一直写着"切档/退出前调用"，但如果只在 window-all-closed 直接 quit，
 * 退出路径从来没有人调用过它 —— 旧模型的 context 与 mmap 只能等进程结束由系统回收，
 * 而 Windows 上 mmap 未释放会拖住进程退出、也让事后清理文件报 EPERM。
 */
let llmCleanedUp = false
app.on('before-quit', (event) => {
  if (llmCleanedUp) return
  event.preventDefault()
  llmCleanedUp = true
  // 超时兜底：清理失败或卡住绝不能把"关不掉的窗口"留在屏幕上。
  const timeout = new Promise((resolve) => setTimeout(resolve, 2500))
  Promise.race([
    disposeSession().catch((error) => {
      console.warn('[模型] 退出时释放会话异常：', error && error.message ? error.message : error)
    }),
    timeout
  ]).finally(() => app.quit())
})