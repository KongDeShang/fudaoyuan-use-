const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron')
const path = require('path')
const fs = require('fs')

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

const DB_FILE_NAME = 'edu-workbench.db'

function dbPath() {
  return path.join(app.getPath('userData'), DB_FILE_NAME)
}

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

  // 数据库读写
  ipcMain.handle('db:read', async (event) => {
    assertTrusted(event)
    const file = dbPath()
    if (!fs.existsSync(file)) return null
    const buffer = await fs.promises.readFile(file)
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
  })

  ipcMain.handle('db:write', async (event, arrayBuffer) => {
    assertTrusted(event)
    const file = dbPath()
    const tmp = `${file}.tmp`
    try {
      const buffer = Buffer.from(arrayBuffer)
      await fs.promises.writeFile(tmp, buffer)
      await fs.promises.rename(tmp, file)
      return { ok: true }
    } catch (error) {
      try { await fs.promises.unlink(tmp) } catch (_) {}
      throw error
    }
  })

  ipcMain.handle('db:clear', async (event) => {
    assertTrusted(event)
    const file = dbPath()
    if (fs.existsSync(file)) await fs.promises.unlink(file)
    return { ok: true }
  })

  ipcMain.handle('db:info', async (event) => {
    assertTrusted(event)
    const file = dbPath()
    if (!fs.existsSync(file)) return { exists: false }
    const stat = await fs.promises.stat(file)
    return { exists: true, size: stat.size, mtime: stat.mtime.toISOString() }
  })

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

  ipcMain.handle('app:readWasm', async (event) => {
    assertTrusted(event)
    const wasmPath = app.isPackaged
      ? path.join(process.resourcesPath, 'dist', 'assets', 'sql-wasm.wasm')
      : path.join(__dirname, '..', '..', 'dist', 'assets', 'sql-wasm.wasm')
    if (!fs.existsSync(wasmPath)) return null
    const buffer = await fs.promises.readFile(wasmPath)
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
  })

  ipcMain.handle('app:factoryReset', async (event) => {
    assertTrusted(event)
    const userData = app.getPath('userData')
    const keep = new Set(['IndexedDB', 'Local Storage', 'Session Storage'])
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
  ipcMain.handle('backup:export', async (event, payload) => {
    assertTrusted(event)
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出备份',
      defaultPath: `教育工作台-备份-${todayStr()}.json`,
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

  // 本地模型引擎（占位，后续实现）
  ipcMain.handle('llm:status', (event) => {
    assertTrusted(event)
    return { available: false, model: null }
  })

  ipcMain.handle('llm:load', (event) => {
    assertTrusted(event)
    return { ok: false, error: '本地模型未配置' }
  })

  ipcMain.handle('llm:generate', (event) => {
    assertTrusted(event)
    return { ok: false, error: '本地模型未配置' }
  })

  ipcMain.handle('llm:cancel', (event) => {
    assertTrusted(event)
    return { ok: true }
  })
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

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})