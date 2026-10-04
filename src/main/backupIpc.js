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

/**
 * 导入文件的体积上限。
 *
 * 导入是 `readFile` 全量读进来再 `JSON.parse` —— 一个被点错的大文件（视频、
 * 数据库备份、镜像）会先把内存吃满再抛一个栈里全是 JSON.parse 的异常，
 * 用户看到的是"导入卡住然后崩了"。本应用的真实备份量级在 MB 以内，64MB 之上
 * 一定不是本应用导出的东西，早点说清楚比让它跑到底强。
 */
const MAX_IMPORT_BYTES = 64 * 1024 * 1024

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

/** Windows 上路径不区分大小写、且可能混用两种分隔符，比对前先归一化 */
function sameDir(a, b) {
  const norm = (p) => path.resolve(String(p)).replace(/[\\/]+$/, '').toLowerCase()
  return norm(a) === norm(b)
}

/** 读"用户亲手选过的备份目录"；没有就是空串（不是错误 —— 首次运行必然如此） */
function readTrustedDir(userDataDir) {
  try {
    const raw = fs.readFileSync(path.join(userDataDir, TRUSTED_DIR_FILE), 'utf-8')
    const dir = String(JSON.parse(raw).dir || '')
    return path.isAbsolute(dir) ? dir : ''
  } catch (_) {
    return ''
  }
}

/** 记下用户亲手选过的目录（只由 backup:chooseDir 调用） */
function writeTrustedDir(userDataDir, dir) {
  try {
    fs.mkdirSync(userDataDir, { recursive: true })
    fs.writeFileSync(
      path.join(userDataDir, TRUSTED_DIR_FILE),
      JSON.stringify({ dir, chosenAt: new Date().toISOString() }, null, 2),
      'utf-8'
    )
  } catch (_) {
    // 记不下清单不该让"选目录"这个动作失败：目录仍然可用，
    // 代价只是下次重启后自动备份会要求重新选择一次（错误信息里写了怎么做）。
  }
}

/** 这个目录里有没有我们自己写过的备份？用于升级迁移时判断"此前确实用过" */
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
 * @param {Object} [deps.dialogApi] 文件对话框，默认 electron 的 dialog。
 *   可注入是为了让探针能真的走一遍"选目录 → 记进清单 → 自动备份写进去"这条链，
 *   而不是把 handler 抄一份到测试里再验自己抄的那份。
 */
function registerBackupIpc({ ipcMain, assertTrusted, getWindow, userDataDir, dialogApi }) {
  const resolveDir = (input) => resolveBackupDir(input, userDataDir())
  const dlg = dialogApi || dialog

  ipcMain.handle('backup:export', async (event, payload, options) => {
    assertTrusted(event)
    // 文件名只取 basename，防止渲染层用 '../../x.json' 把文件写到用户选定的目录之外。
    const suggested = path.basename(String(options?.filename || '')).trim()
    const result = await dlg.showSaveDialog(getWindow(), {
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
    const result = await dlg.showOpenDialog(getWindow(), {
      title: '导入备份',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true }
    const file = result.filePaths[0]

    // 先看体积再读：readFile 会把整个文件吃进内存，点错一个大文件
    // 就是先卡死再抛一个 JSON.parse 的异常，用户完全看不出发生了什么。
    let size
    try {
      size = fs.statSync(file).size
    } catch (error) {
      return { ok: false, error: readableFsError(error, file) }
    }
    if (size > MAX_IMPORT_BYTES) {
      return {
        ok: false,
        error: `文件过大（${(size / 1024 / 1024).toFixed(1)}MB，上限 ${MAX_IMPORT_BYTES / 1024 / 1024}MB）` +
          '，这不像本应用导出的备份'
      }
    }

    const content = await fs.promises.readFile(file, 'utf-8')
    try {
      return { ok: true, data: JSON.parse(content) }
    } catch (_) {
      // JSON.parse 的原始报错是 "Unexpected token < in JSON at position 0"，
      // 对着这句话没人知道该怎么办。
      return { ok: false, error: '这个文件不是有效的 JSON，可能选错了文件或文件已损坏' }
    }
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
    const dir = picked.dir

    // 落点闸门：只往"用户亲手选过"的目录写（详见 TRUSTED_DIR_FILE 的注释）。
    // 空 dir = 默认 userData/backups，是应用自己算出来的，直接放行。
    const requested = String(options?.dir || '').trim()
    if (requested && !sameDir(dir, readTrustedDir(root)) && !hasOurBackups(dir)) {
      return {
        ok: false,
        dir,
        error: `「${dir}」不是本应用记录过的备份目录，已拒绝写入。请到「设置 → 数据备份」重新选择一次备份目录`
      }
    }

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
}

module.exports = {
  registerBackupIpc,
  resolveBackupDir,
  rotateBackups,
  readableFsError,
  readTrustedDir,
  writeTrustedDir,
  hasOurBackups,
  BACKUP_PREFIX,
  LATEST_BACKUP_NAME,
  MAX_IMPORT_BYTES,
  TRUSTED_DIR_FILE
}
