/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 「记录型附件」的 IPC 工厂：把一批**属于某条记录**的文件管起来
 * （addFile / openFile / deleteFile / listFiles / readFile / revealFile）。
 *
 * ── 为什么要抽成工厂 ──────────────────────────────────────────────────
 * 批次七 · 7A 先有了政策附件（userData/policy-files，通道前缀 policy:），
 * 7F 又要给竞赛条目加通知文件（userData/comp-files，通道前缀 comp:）。
 * 两边的差别只有两个**参数**：目录名、通道前缀。其余全部一字不差 ——
 * 扩展名白名单、64MB 上限、落点复核、`时间戳-随机-原名` 的落盘名、
 * 「文件早就不在」和「刚刚删掉了」的区分、读字节前的体积复核。
 *
 * 照抄第二份的代价不是多几十行，而是**以后一定会漏掉一处**：
 * 下次给白名单加一个扩展名、把上限调大、或者发现某个路径复核有洞，
 * 改了一处、另一处原样留着旧错，而且两个功能表现得像两个不同软件。
 * 所以这里是**唯一实现**，policyIpc.js / compIpc.js 都只是把参数传进来。
 *
 * ── 为什么目录要分开（而不是共用一个 attachments 目录）──────────────
 * 见 policyIpc.js 头部那段。一句话：`*:listFiles` 是"把目录里所有文件列出来"，
 * 两类附件混在一个目录里，A 功能的清单里会冒出 B 功能的文件，
 * 删记录时更容易删掉别人的。目录分开、规矩共用 —— 这是两个正交的决定。
 *
 * ── 落盘文件名的规矩 ─────────────────────────────────────────────────
 * docsIpc 用原文件名落盘、重名覆盖（资料库是"用户自己管理的文件夹"，合理）。
 * 记录型附件被记录引用着，两份学校都发「关于开展…的通知.pdf」是常态，
 * 覆盖的后果是**第一条记录指向了第二份文件的内容**，而且悄无声息。
 * 所以落盘名由主进程生成 `${时间戳}-${随机}-${原名}`：
 *   · 重名不覆盖，每条记录各有各的文件；
 *   · 原名仍在记录里（file.name），界面显示的是它；
 *   · 名字由主进程定，渲染层递进来的名字只当"建议"，注入路径分隔符也没用。
 */
const path = require('path')
const fs = require('fs')
const { randomUUID } = require('crypto')
const { shell } = require('electron')
const { isAllowedExt, extOf, MAX_BYTES, safeFileName } = require('./docsIpc')

/** 原名保留多长。Windows 单段路径上限 255，加上前缀留够余量。 */
const MAX_NAME_CHARS = 80

/**
 * 清掉文件名里的控制字符与 Windows 非法字符 —— 只影响落盘名，记录里存的仍是原名。
 *
 * 非法字符那一步**与资料库共用 docsIpc.safeFileName**（原先这里自己写了一份正则，
 * 两边各写一份的代价就是资料库那边漏了 `:`，于是 ADS 能绕过扩展名白名单 —— 审计 L1）。
 * 这里多做两件资料库不需要的事：去掉开头的点（`..pdf` 这类），以及按长度截断。
 */
/** @param {any} name */
function safeBaseName(name) {
  const base = safeFileName(path.basename(String(name || '').replace(/\\/g, '/')))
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
 * @param {string} deps.channelPrefix IPC 通道前缀，如 'policy' → policy:addFile
 * @param {string} deps.dirName userData 下的子目录名，如 'policy-files'
 * @param {(p: string) => Promise<string>} [deps.openPath]
 * @param {(p: string) => void} [deps.revealPath] 在资源管理器里定位，默认 shell.showItemInFolder
 */
function registerRecordFilesIpc({
  ipcMain,
  assertTrusted,
  userDataDir,
  channelPrefix,
  dirName,
  openPath,
  revealPath
}) {
  const open = openPath || ((p) => shell.openPath(p))
  const reveal = revealPath || ((p) => shell.showItemInFolder(p))
  const filesDir = () => path.join(userDataDir(), dirName)
  const ch = (/** @type {string} */ name) => `${channelPrefix}:${name}`

  /** 把渲染层递来的 storedName 解析到这个目录里；越界或名字不合法返回 null */
  const resolveInStore = (/** @type {string} */ storedName) => {
    const raw = String(storedName || '').replace(/\\/g, '/')
    if (!raw) return null
    const root = path.resolve(filesDir())
    const target = path.resolve(path.join(root, raw))
    if (target === root || !target.startsWith(root + path.sep)) return null
    return target
  }

  ipcMain.handle(ch('addFile'), async (event, payload) => {
    assertTrusted(event)
    const name = path.basename(String((payload && payload.name) || '').replace(/\\/g, '/'))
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
  ipcMain.handle(ch('openFile'), async (event, payload) => {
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
  ipcMain.handle(ch('deleteFile'), async (event, payload) => {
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
   * 见 utils/backup.js），所以"恢复备份 / 换台电脑 / 用户自己删了目录"
   * 之后，记录还说它有附件，而文件已经不在了。界面拿这份名单逐个比对，
   * 才能把那种记录标出来 —— 否则用户点「打开附件」只会得到一个报错弹窗，
   * 而且不知道该怪谁。
   *
   * 设置页的「数据与存储」不靠它统计体积：app:storageInfo 是遍历 userData
   * 整个目录的，这个子目录建起来就自动算进去了，不需要第二处记账。
   */
  ipcMain.handle(ch('listFiles'), async (event) => {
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

  /**
   * 把附件内容读给渲染层（7C：详情抽屉里的内嵌预览）。
   *
   * 为什么不走 file:// 或者自定义协议直接给渲染层一个地址：
   *   · 生产 CSP 是 `object-src 'none'`，且没有 frame-src —— 只能落到
   *     `default-src 'self'`，而 file:// 页面的 'self' 不认第二个 file:// 地址，
   *     更不认 blob:。于是 <iframe>/<embed> 这条路在打包后必然被拦掉，
   *     而开发环境（http://localhost，CSP_DEV）里是好的 —— 典型的"只有打包后才坏"。
   *   · 页面本来就是靠 IPC 拿数据的（附件列表、打开、删除都是），
   *     预览走同一条路，就不需要在 CSP 上开口子。
   * PDF 交给 pdfjs 画进 canvas、图片进 blob: 的 <img>（CSP 里 img-src 本来就允许
   * blob:），两者都不碰 CSP。
   *
   * 扩展名白名单与 openFile 同源：目录里若被塞进一个 .exe，也不把字节交给渲染层。
   * 体积上限同样在**读之前**按文件大小拦一道 —— 上限本来是给"写入"定的，
   * 但用户完全可以自己往目录里拷一个 2GB 的文件，那一下会把主进程内存吃光。
   */
  ipcMain.handle(ch('readFile'), async (event, payload) => {
    assertTrusted(event)
    const target = resolveInStore(payload && payload.storedName)
    if (!target) throw new Error('路径越界')
    if (!isAllowedExt(target)) throw new Error('不支持的文件类型，已拒绝读取')
    let stat
    try {
      stat = await fs.promises.stat(target)
    } catch (error) {
      // 只把 ENOENT 翻成人话，其余原样抛 —— 原因挂在 cause 上，
      // 不然日志里就只剩一句"文件不在了"，查不出它到底是怎么没的。
      if (error && error.code === 'ENOENT') {
        throw new Error('文件已不在本机（可能被手动删除或清理过）', { cause: error })
      }
      throw error
    }
    if (!stat.isFile()) throw new Error('这不是一个文件')
    if (stat.size > MAX_BYTES) {
      throw new Error(`文件过大（${Math.round(stat.size / 1024 / 1024)}MB），这一版不内嵌预览超过 ${MAX_BYTES / 1024 / 1024}MB 的附件`)
    }
    const data = await fs.promises.readFile(target)
    return { ok: true, data, size: stat.size, ext: extOf(target) }
  })

  /**
   * 在资源管理器里定位这个附件（「打开文件夹」）。
   *
   * 比 "打开目录" 更有用的是 "选中它" —— 这个目录里堆着几十个
   * `时间戳-随机码-原名.pdf`，只把目录打开，用户还得自己找。
   *
   * 文件不在时**抛和 openFile 同一句话**：界面已经在处理"附件不在本机"
   * 这个状态了，两条路给两种说法只会让界面多一个分支。
   */
  ipcMain.handle(ch('revealFile'), async (event, payload) => {
    assertTrusted(event)
    const target = resolveInStore(payload && payload.storedName)
    if (!target) throw new Error('路径越界')
    if (!fs.existsSync(target)) throw new Error('文件已不在本机（可能被手动删除或清理过）')
    reveal(target)
    return { ok: true }
  })
}

module.exports = { registerRecordFilesIpc, safeBaseName }
