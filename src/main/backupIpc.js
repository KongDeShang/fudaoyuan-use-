/**
 * 备份相关的 IPC（导出 / 导入 / 自动备份 / 选目录）。
 *
 * 从 index.js 里拆出来，理由与 registerLlmIpc / registerModelsIpc 一样：
 * 主进程文件已经几百行、混着窗口、CSP、生命周期；备份这一段有明确的输入输出，
 * 拆开之后**探针可以注册同一份实现**去验真实的落盘与轮转行为
 * （见 .tmp-probe/backup.js）—— 否则探针只能验一份自己抄的副本，等于没验。
 *
 * 所有 handler 都假定调用方已做来源校验（assertTrusted 由 index.js 传入），
 * 与 llm/modelManager 的约定一致，避免同一段规则多处维护。
 */
const path = require('path')
const fs = require('fs')
const { dialog } = require('electron')

/** 轮转文件的前缀。清理时**只认这个名字**，见 rotateBackups。 */
const BACKUP_PREFIX = '教育工作台-自动备份-'
/** 固定入口（F2）：每次同时更新，永远指向最新那一份 */
const LATEST_BACKUP_NAME = '最新备份.json'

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
 */
function resolveBackupDir(input, defaultRoot) {
  const raw = String(input || '').trim()
  if (!raw) return { ok: true, dir: path.join(defaultRoot, 'backups') }
  if (!path.isAbsolute(raw)) return { ok: false, error: `备份目录必须是绝对路径：${raw}` }
  return { ok: true, dir: raw }
}

function writeJson(file, payload) {
  fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf-8')
}

/**
 * 只保留最近的 20 份。
 *
 * **只删自己写出来的文件**（前缀 `教育工作台-自动备份-`）——目录可配置之后，
 * 用户完全可能把备份目录指到一个**本来就有别的东西**的文件夹（D 盘的一个数据目录、
 * U 盘的根目录）。以前这里筛的是 `f.endsWith('.json')`，在旧行为下没问题
 * （目录是应用自己建的，只有自己写的东西），目录一可配置就变成了"删用户的文件"。
 * `最新备份.json` 也因此不会被自己轮转掉。
 */
function rotateBackups(dir) {
  const files = fs.readdirSync(dir)
    .filter(f => f.startsWith(BACKUP_PREFIX) && f.endsWith('.json'))
    .map(f => ({ f, p: path.join(dir, f), t: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
  for (const old of files.slice(20)) fs.unlinkSync(old.p)
}

/** 把 fs 的报错翻译成用户看得懂的一句话（原始 message 只有 errno 和路径） */
function readableFsError(error, dir) {
  const code = error && error.code
  if (code === 'EACCES' || code === 'EPERM') return `没有权限写入「${dir}」`
  if (code === 'ENOENT') return `目录不存在且无法创建：「${dir}」`
  if (code === 'ENOSPC') return `磁盘空间不足，写不进「${dir}」`
  if (code === 'EROFS') return `「${dir}」是只读的（比如只读的 U 盘或光盘）`
  return `${(error && error.message) || error}`
}

/**
 * @param {Object} deps
 * @param {import('electron').IpcMain} deps.ipcMain
 * @param {(event: any) => void} deps.assertTrusted 来源校验（由 index.js 传入）
 * @param {() => import('electron').BrowserWindow|undefined} deps.getWindow 对话框父窗口
 * @param {() => string} deps.userDataDir 取 userData 目录（探针可指向临时目录）
 */
function registerBackupIpc({ ipcMain, assertTrusted, getWindow, userDataDir }) {
  const resolveDir = (input) => resolveBackupDir(input, userDataDir())

  ipcMain.handle('backup:export', async (event, payload, options) => {
    assertTrusted(event)
    // 文件名只取 basename，防止渲染层用 '../../x.json' 把文件写到用户选定的目录之外。
    const suggested = path.basename(String(options?.filename || '')).trim()
    const result = await dialog.showSaveDialog(getWindow(), {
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
    const result = await dialog.showOpenDialog(getWindow(), {
      title: '导入备份',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true }
    const content = await fs.promises.readFile(result.filePaths[0], 'utf-8')
    return { ok: true, data: JSON.parse(content) }
  })

  // 自动备份（静默）：写入备份目录，保留最近 20 份，不弹任何对话框。
  // 渲染层在启动时检查距上次备份超过 7 天则调用，防"误删/库损坏后无备份可用"。
  //
  // 目录可配置（F1）：默认仍是 userData/backups，但用户可以在设置页指到 D 盘或 U 盘。
  // 这样"我知道文件在哪、我能拿着走"这个真实诉求被满足，而**代价为零** ——
  // 数据仍留在 userData 里，没有拆掉「卸载重装不丢数据」那道白送的保护。
  ipcMain.handle('backup:autoExport', async (event, payload, options) => {
    assertTrusted(event)
    const picked = resolveDir(options?.dir)
    if (!picked.ok) return { ok: false, error: picked.error }
    const dir = picked.dir
    try {
      fs.mkdirSync(dir, { recursive: true })
      writeJson(path.join(dir, LATEST_BACKUP_NAME), payload)

      const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)
      const file = path.join(dir, `${BACKUP_PREFIX}${stamp}.json`)
      writeJson(file, payload)
      rotateBackups(dir)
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
    const r = await dialog.showOpenDialog(getWindow(), {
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
      return { ok: true, dir }
    } catch (error) {
      return { ok: false, dir, error: readableFsError(error, dir) }
    }
  })
}

module.exports = {
  registerBackupIpc,
  resolveBackupDir,
  rotateBackups,
  readableFsError,
  BACKUP_PREFIX,
  LATEST_BACKUP_NAME
}
