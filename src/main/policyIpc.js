/**
 * 政策文件库的附件 IPC（批次七 · 7A）：addFile / openFile / deleteFile。
 *
 * ── 为什么不是复用 docsIpc ────────────────────────────────────────────
 * 资料库（userData/documents）是**用户自己放东西的地方**，政策附件是**记录的一部分**。
 * 两者共用一个目录会立刻出事：`docs:readAll` 是「把目录里所有文件都列出来」，
 * 政策附件混进去就变成资料库里凭空多出一堆用户没放过的文件；反过来，用户在资料库里
 * 删掉一个文件，会顺手删掉某条政策记录的正文来源 —— 而记录还指着一个不存在的文件。
 *
 * 所以目录分开（userData/policy-files），而**规矩一字不差地复用**：
 * 扩展名白名单、64MB 上限、落点复核全部来自 docsIpc 的导出，
 * 不在这里抄第二份 —— 抄一份就等于以后会有一处漏掉新规矩。
 *
 * ── 落盘文件名的规矩（与 docsIpc 唯一不同的地方，也是必须不同的地方）────
 * docsIpc 用原文件名落盘，重名直接覆盖：资料库是"用户自己管理的文件夹"，这样合理。
 * 但政策附件被记录引用着，两份学校都发「关于开展…的通知.pdf」是常态，
 * 覆盖的后果是**第一条记录指向了第二份文件的内容**，而且悄无声息。
 * 所以这里由主进程生成 `${时间戳}-${随机}-${原名}` 作为落盘名：
 *   · 重名不再覆盖，每条记录各有各的文件；
 *   · 原名仍在记录里（file.name），界面显示的是它，用户不会被一串乱码文件名吓到；
 *   · 名字由主进程定，渲染层递进来的名字只当"建议"，注入路径分隔符也没用。
 */
const path = require('path')
const fs = require('fs')
const { randomUUID } = require('crypto')
const { shell } = require('electron')
const { isAllowedExt, extOf, MAX_BYTES } = require('./docsIpc')

/** 原名保留多长。Windows 单段路径上限 255，加上前缀留够余量。 */
const MAX_NAME_CHARS = 80

/** 清掉文件名里的控制字符与 Windows 非法字符 —— 只影响落盘名，记录里存的仍是原名 */
function safeBaseName(name) {
  const base = path.basename(String(name || '')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
  const stripped = base.replace(/^\.+/, '') || 'file'
  if (stripped.length <= MAX_NAME_CHARS) return stripped
  const ext = extOf(stripped)
  const keep = MAX_NAME_CHARS - (ext ? ext.length + 1 : 0)
  return stripped.slice(0, Math.max(1, keep)) + (ext ? '.' + ext : '')
}

/**
 * @param {Object} deps
 * @param {import('electron').IpcMain} deps.ipcMain
 * @param {(event: any) => void} deps.assertTrusted
 * @param {() => string} deps.userDataDir
 * @param {(p: string) => Promise<string>} [deps.openPath]
 */
function registerPolicyIpc({ ipcMain, assertTrusted, userDataDir, openPath }) {
  const open = openPath || ((p) => shell.openPath(p))
  const filesDir = () => path.join(userDataDir(), 'policy-files')

  /** 把渲染层递来的 storedName 解析到 policy-files 里；越界或名字不合法返回 null */
  const resolveInStore = (storedName) => {
    const raw = String(storedName || '')
    if (!raw) return null
    const root = path.resolve(filesDir())
    const target = path.resolve(path.join(root, raw))
    if (target === root || !target.startsWith(root + path.sep)) return null
    return target
  }

  ipcMain.handle('policy:addFile', async (event, payload) => {
    assertTrusted(event)
    const name = path.basename(String((payload && payload.name) || ''))
    if (!name || name === '.' || name === '..') throw new Error('文件名无效')
    if (!isAllowedExt(name)) {
      throw new Error(`不支持的文件类型：${extOf(name) ? '.' + extOf(name) : '（无扩展名）'}`)
    }
    const buf = payload && payload.buffer
    if (!buf) throw new Error('缺少文件内容')
    let data
    try {
      data = Buffer.from(buf)
    } catch (error) {
      throw new Error('文件内容无效', { cause: error })
    }
    if (data.length > MAX_BYTES) throw new Error(`文件过大（上限 ${MAX_BYTES / 1024 / 1024}MB）`)

    const dir = filesDir()
    const storedName = `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}-${safeBaseName(name)}`
    const dest = resolveInStore(storedName)
    if (!dest) throw new Error('路径越界')
    fs.mkdirSync(dir, { recursive: true })
    await fs.promises.writeFile(dest, data)
    return { ok: true, name, storedName, path: dest, size: data.length, ext: extOf(name) }
  })

  /**
   * 打开附件。与 docsIpc 的 open 同一条规矩：**目录里已有的历史文件也过白名单**，
   * 不给自己留"绕过写入侧"的口子（用户自己往这个目录里拷一个 .exe 进来也一样）。
   */
  ipcMain.handle('policy:openFile', async (event, payload) => {
    assertTrusted(event)
    const target = resolveInStore(payload && payload.storedName)
    if (!target) throw new Error('路径越界')
    if (!isAllowedExt(target)) throw new Error('不支持的文件类型，已拒绝打开')
    if (!fs.existsSync(target)) throw new Error('文件已不在本机（可能被手动删除或清理过）')
    const err = await open(target)
    if (err) throw new Error(String(err))
    return { ok: true }
  })

  /**
   * 删附件。
   *
   * 文件本来就不在时**不抛错**，但把 `removed: false` 如实回给界面：
   * 删除记录这件事必须能做完（不然用户被一个早就没了的文件卡住），
   * 而"附件早就不在了"和"刚刚删掉了"是两件事，界面得说得出区别。
   */
  ipcMain.handle('policy:deleteFile', async (event, payload) => {
    assertTrusted(event)
    const target = resolveInStore(payload && payload.storedName)
    if (!target) throw new Error('路径越界')
    try {
      await fs.promises.unlink(target)
      return { ok: true, removed: true }
    } catch (error) {
      if (error && error.code === 'ENOENT') return { ok: true, removed: false }
      throw error
    }
  })

  /**
   * 目录里现在有哪些附件（只回文件名，不回路径、不读内容）。
   *
   * 存在的理由是一件会真发生的事：**附件不进备份包**（备份是纯 JSON，
   * 见 utils/backup.js），所以"恢复备份 / 换台电脑 / 用户自己删了 policy-files"
   * 之后，记录还说它有附件，而文件已经不在了。界面拿这份名单逐个比对，
   * 才能把那种记录标出来 —— 否则用户点「打开附件」只会得到一个报错弹窗，
   * 而且不知道该怪谁。
   *
   * 设置页的「数据与存储」不靠它统计体积：app:storageInfo 是遍历 userData
   * 整个目录的，policy-files 建起来就自动算进去了，不需要第二处记账。
   */
  ipcMain.handle('policy:listFiles', async (event) => {
    assertTrusted(event)
    const dir = filesDir()
    if (!fs.existsSync(dir)) return []
    return fs.readdirSync(dir).filter((name) => {
      try {
        return fs.statSync(path.join(dir, name)).isFile()
      } catch (_) {
        return false
      }
    })
  })
}

module.exports = { registerPolicyIpc, safeBaseName }
