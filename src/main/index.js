const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron')
const path = require('path')
const fs = require('fs')
const { registerLlmIpc, runSelfVerify, disposeSession, releaseTierForRemoval } = require('./llm/llmEngine')
const { registerModelsIpc } = require('./llm/modelManager')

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

// 本地日期（YYYY-MM-DD）。toISOString() 走 UTC，东八区 00:00–08:00 会算成前一天。
function todayStr() {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

function registerIpc() {
  const assertTrusted = (event) => {
    const url = event.senderFrame?.url || event.sender.getURL()
    const ok = app.isPackaged
      ? url.startsWith('file://')
      : url.startsWith('http://localhost:5173')
    if (!ok) throw new Error('拒绝来自不可信来源的 IPC 调用')
  }

  // 应用信息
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
    const target = path.resolve(String(p || ''))
    // 必须比对 userData 目录本身或带分隔符的前缀，
    // 否则 ".../userData-evil" 这类同前缀兄弟目录可以绕过。
    const userData = path.resolve(app.getPath('userData'))
    if (target !== userData && !target.startsWith(userData + path.sep)) {
      throw new Error('路径越界')
    }
    await shell.openPath(target)
  })

  ipcMain.handle('app:factoryReset', async (event) => {
    assertTrusted(event)
    const userData = app.getPath('userData')
    // models 刻意保留：恢复出厂清的是**业务数据**，而模型是可执行资源、不是数据。
    // 用户点这个按钮的意图是清空学生数据，不是删掉自己下的那份 1.1GB 模型 ——
    // 业务数据有导出和二次确认，模型只能重新下载，弱网/内网机器上可能根本下不回来。
    // 删除入口在「本地模型」页单独提供（models:delete），不该藏在一个叫"恢复出厂"的按钮里。
    // 附带说明：档位偏好 model-pref.json 会被清掉，那属于无害降级（回到自动选档），不特殊处理。
    const keep = new Set(['IndexedDB', 'Local Storage', 'Session Storage', 'models'])
    for (const name of fs.readdirSync(userData)) {
      if (keep.has(name)) continue
      const full = path.join(userData, name)
      try {
        const stat = fs.statSync(full)
        if (stat.isDirectory()) fs.rmSync(full, { recursive: true, force: true })
        else fs.unlinkSync(full)
      } catch (_) {}
    }
    return { ok: true }
  })

  // 备份
  ipcMain.handle('backup:export', async (event, payload, options) => {
    assertTrusted(event)
    // 文件名只取 basename，防止渲染层用 '../../x.json' 把文件写到用户选定的目录之外。
    const suggested = path.basename(String(options?.filename || '')).trim()
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出备份',
      defaultPath: suggested || `教育工作台-备份-${todayStr()}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (result.canceled || !result.filePath) return { ok: false, canceled: true }
    await fs.promises.writeFile(result.filePath, JSON.stringify(payload, null, 2), 'utf-8')
    return { ok: true, path: result.filePath }
  })

  ipcMain.handle('backup:import', async (event) => {
    assertTrusted(event)
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '导入备份',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true }
    const content = await fs.promises.readFile(result.filePaths[0], 'utf-8')
    return { ok: true, data: JSON.parse(content) }
  })

  // 自动备份（静默）：写入 userData/backups/，保留最近 20 份，不弹任何对话框。
  // 渲染层在启动时检查距上次备份超过 7 天则调用，防"误删/库损坏后无备份可用"。
  ipcMain.handle('backup:autoExport', async (event, payload) => {
    assertTrusted(event)
    const dir = path.join(app.getPath('userData'), 'backups')
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)
    const file = path.join(dir, `教育工作台-自动备份-${stamp}.json`)
    await fs.promises.writeFile(file, JSON.stringify(payload, null, 2), 'utf-8')
    try {
      const files = fs.readdirSync(dir)
        .filter(f => f.endsWith('.json'))
        .map(f => ({ f, p: path.join(dir, f), t: fs.statSync(path.join(dir, f)).mtimeMs }))
        .sort((a, b) => b.t - a.t)
      for (const old of files.slice(20)) fs.unlinkSync(old.p)
    } catch (_) { /* 清理失败不阻断备份 */ }
    return { ok: true, path: file }
  })

  // 文档资料库
  const DOCS_DIR = () => path.join(app.getPath('userData'), 'documents')

  const resolveInDocs = (p) => {
    const root = path.resolve(DOCS_DIR())
    const target = path.resolve(String(p || ''))
    if (target === root || !target.startsWith(root + path.sep)) return null
    return target
  }

  ipcMain.handle('docs:addFile', async (event, payload) => {
    assertTrusted(event)
    const dir = DOCS_DIR()
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    // 文件名只取 basename，再用 resolveInDocs 复核一次，
    // 拦住 "../../xxx" 这类穿越（docs:open / docs:delete 已经是这么做的）。
    const safeName = path.basename(String(payload?.name || ''))
    if (!safeName) throw new Error('文件名无效')
    const dest = resolveInDocs(path.join(dir, safeName))
    if (!dest) throw new Error('路径越界')
    if (payload.buffer) {
      await fs.promises.writeFile(dest, Buffer.from(payload.buffer))
    } else if (payload.srcPath) {
      await fs.promises.copyFile(payload.srcPath, dest)
    }
    return { ok: true, path: dest }
  })

  ipcMain.handle('docs:open', async (event, payload) => {
    assertTrusted(event)
    const target = resolveInDocs(payload.path)
    if (!target) throw new Error('路径越界')
    await shell.openPath(target)
  })

  ipcMain.handle('docs:delete', async (event, payload) => {
    assertTrusted(event)
    const target = resolveInDocs(payload.path)
    if (!target) throw new Error('路径越界')
    await fs.promises.unlink(target)
    return { ok: true }
  })

  ipcMain.handle('docs:readAll', async (event) => {
    assertTrusted(event)
    const dir = DOCS_DIR()
    if (!fs.existsSync(dir)) return []
    const files = []
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name)
      const stat = fs.statSync(full)
      if (stat.isFile()) {
        files.push({ name, size: stat.size, mtime: stat.mtime.toISOString() })
      }
    }
    return files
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