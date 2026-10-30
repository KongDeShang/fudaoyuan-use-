/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 文档资料库 IPC（addFile / open / delete / readAll）。
 *
 * 从 index.js 拆出来，理由与 backupIpc / reportIpc 相同：让探针注册**同一份实现**
 * 去验真实的落盘、扩展名白名单与路径越界，而不是验一份自己抄的副本。
 *
 * ── 这一批做了什么，以及为什么 ─────────────────────────────────────
 * 原来的 `docs:addFile` 接受任意 `buffer`（内容）或 `srcPath`（任意绝对路径）落盘，
 * 文件名取 basename 后**保留调用方给的扩展名**；而 `docs:open` 会 `shell.openPath`
 * 这个路径。三件事串起来是一条执行链：渲染层若被注入 JS，可以写一个 `.exe`/`.bat`/
 * `.lnk`/`.html` 进 documents 目录再请求打开它。上面还有 contextIsolation + sandbox
 * 与 assertTrusted，所以这条链**需要先有渲染层的任意 JS 执行**才能触发 —— 但
 * "能执行 JS 就什么都挡不住"正是纵深防御要否掉的前提：写文件这一步应当自己站稳。
 *
 * 现在：
 *   ① **扩展名白名单**：只收办公文档 / 图片 / 纯文本 / 压缩包。可执行、脚本、
 *      快捷方式、HTML/SVG（浏览器里能跑脚本的"文档"）一律拒 —— 白名单而不是黑名单，
 *      因为漏一个黑名单项就等于没拦。
 *   ② **`srcPath` 分支删除**：它是"把磁盘上任意文件拷进资料库"的原语，没有任何调用方。
 *   ③ 单文件上限 64MB，避免一次调用把磁盘填满。
 *   ④ `open` 同样走白名单：目录里若已有历史遗留的危险文件（或用户自己拷进去的），
 *      也不给它被 shell 打开的机会。
 *
 * 注：这个面此前在渲染层**一个调用方都没有**（ebridge 里四个包装函数无人引用）。
 * 收紧之后接上了界面入口（views/Docs.vue），四个通道都有人用了。
 */
const path = require('path')
const fs = require('fs')
const crypto = require('crypto')
const { shell } = require('electron')

/** 只放行"打开它不会执行代码"的类型。注意这里**没有** html/htm/svg/js/exe/bat/cmd/
 *  ps1/vbs/lnk/url/hta/scr/iso —— 那几类要么能在浏览器里跑脚本，要么能被系统直接执行。 */
const ALLOWED_EXT = new Set([
  'pdf', 'txt', 'md', 'csv', 'rtf',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'wps', 'et', 'dps',
  'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'tif', 'tiff',
  'zip', 'rar', '7z'
])

/**
 * 随安装包分发的只读资料。
 *
 * 这些文件不在 userData/documents 里，也不接受渲染层传路径：
 * `readAll` 只回固定 id，`openBundled` 再按 id 解析到安装目录里的唯一文件。
 * 因此用户资料库仍然禁止 HTML，而经过审核、随包发布的 HTML 可以被安全打开。
 */
const BUNDLED_DOCS = Object.freeze([
  Object.freeze({
    id: 'cadre-life-guide',
    edition: 'cadre',
    title: '高性价比人生指南',
    file: '高性价比人生指南.html',
    relativePath: path.join('library', 'cadre', '高性价比人生指南.html'),
    sha256: '7fc4a71cc60d16a9e469fb32fb5a5fe07b7d1197cf9fe8ca45331833c9f09937',
    description: '767 条按成本、收益与证据等级整理的生活、健康、财务、法律与成长建议'
  })
])

/** 单文件上限 64MB。资料库放的是政策文件与材料，不是模型权重。 */
const MAX_BYTES = 64 * 1024 * 1024

/** 取小写扩展名（不含点）；没有扩展名返回空串 */
/** @param {any} name */
function extOf(name) {
  const m = String(name || '').match(/\.([A-Za-z0-9]+)$/)
  return m ? m[1].toLowerCase() : ''
}

/**
 * 落盘文件名的净化：清掉 Windows 非法字符（其中 `:` 尤其要紧）。
 *
 * ⚠️ `:` 不是"看着别扭"而已（审计 L1）。NTFS 上 `evil.exe:foo.pdf` 是**备用数据流**
 * （ADS）：扩展名判据看到的是末尾那个 `pdf`，于是放行；真正落到磁盘上的基文件却是
 * `documents/evil.exe`（0 字节），内容进了那条流里。后果是"白名单只放行不会执行
 * 代码的类型"这句话被绕过，目录里还多出一个可执行后缀的空文件
 * （`docs:readAll` 照常把它当正常资料列出来）。
 *
 * 同一个 userData 下的 `recordFilesIpc`（政策库 / 竞赛附件）早就在做
 * `[<>:"/\\|?*] → _`，只有资料库这边漏了 —— 现在两边共用这一个函数。
 */
/** @param {any} name */
function safeFileName(name) {
  return String(name || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
}

/** 名称里是否带着 NTFS 数据流的冒号（基线文件的 basename 不该有它） */
/** @param {any} name */
function hasStreamSeparator(name) {
  return String(name || '').includes(':')
}

/** @param {any} name */
function isAllowedExt(name) {
  return ALLOWED_EXT.has(extOf(name))
}

/**
 * @param {Object} deps
 * @param {import('electron').IpcMain} deps.ipcMain
 * @param {(event: any) => void} deps.assertTrusted 来源校验（由 index.js 传入）
 * @param {() => string} deps.userDataDir 取 userData 目录（探针可指向临时目录）
 * @param {(p: string) => Promise<string>} [deps.openPath] 打开方式，默认 shell.openPath
 * @param {'counselor'|'cadre'} [deps.edition] 当前运行角色
 * @param {() => string} [deps.resourcesDir] 随包 resources 根目录
 */
function registerDocsIpc({ ipcMain, assertTrusted, userDataDir, openPath, edition = 'counselor', resourcesDir }) {
  const open = openPath || ((p) => shell.openPath(p))
  const docsDir = () => path.join(userDataDir(), 'documents')
  const bundledRoot = () => path.resolve(String((resourcesDir && resourcesDir()) || ''))

  /** @param {{relativePath:string,sha256:string}} item */
  const inspectBundledFile = (item) => {
    const full = path.resolve(path.join(bundledRoot(), item.relativePath))
    const stat = fs.statSync(full)
    if (!stat.isFile()) throw new Error('不是文件')
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex')
    if (sha256 !== item.sha256) throw new Error('随包资料校验失败')
    return { full, stat }
  }

  const bundledDocs = () => {
    if (edition !== 'cadre' || !resourcesDir) return []
    const root = bundledRoot()
    if (!root) return []
    return BUNDLED_DOCS.filter(item => item.edition === edition).flatMap((item) => {
      try {
        const { stat } = inspectBundledFile(item)
        return [{
          id: item.id,
          name: item.file,
          title: item.title,
          description: item.description,
          size: stat.size,
          mtime: stat.mtime.toISOString(),
          source: 'bundled',
          readonly: true
        }]
      } catch (_) {
        return []
      }
    })
  }

  const resolveInDocs = (/** @type {string} */ p) => {
    const root = path.resolve(docsDir())
    const target = path.resolve(String(p || ''))
    if (target === root || !target.startsWith(root + path.sep)) return null
    return target
  }

  ipcMain.handle('docs:addFile', async (event, payload) => {
    assertTrusted(event)
    // basename 先砍掉目录部分，再净化非法字符（`:` 就是 ADS 那条路，见 safeFileName）
    const name = safeFileName(path.basename(String((payload && payload.name) || '')))
    if (!name || name === '.' || name === '..') throw new Error('文件名无效')
    if (!isAllowedExt(name)) {
      throw new Error(`不支持的文件类型：${extOf(name) ? '.' + extOf(name) : '（无扩展名）'}`)
    }
    const buf = payload && payload.buffer
    if (!buf) throw new Error('缺少文件内容')
    // 经 IPC 过来的是 Uint8Array（结构化克隆），Buffer.from 能吃；但传进来的若是
    // 别的东西（对象、数字…），Buffer.byteLength 会抛一个跟"文件内容"毫无关系的
    // TypeError。先归一化成 Buffer，把体积判断和写入都建在同一个值上。
    let data
    try {
      data = Buffer.from(buf)
    } catch (error) {
      throw new Error('文件内容无效', { cause: error })
    }
    if (data.length > MAX_BYTES) throw new Error(`文件过大（上限 ${MAX_BYTES / 1024 / 1024}MB）`)

    const dir = docsDir()
    const dest = resolveInDocs(path.join(dir, name))
    if (!dest) throw new Error('路径越界')
    fs.mkdirSync(dir, { recursive: true })
    await fs.promises.writeFile(dest, data)
    return { ok: true, path: dest, name }
  })

  ipcMain.handle('docs:open', async (event, payload) => {
    assertTrusted(event)
    const target = resolveInDocs(payload && payload.path)
    if (!target) throw new Error('路径越界')
    // 目录里已有的历史文件同样过白名单：不给自己留"绕过写入侧"的口子
    if (!isAllowedExt(target)) throw new Error('不支持的文件类型，已拒绝打开')
    // 数据流写法同样拒（审计 L1）：`evil.exe:foo.pdf` 的 basename 带冒号，
    // 打开它等于打开那个**基文件**（可执行后缀），而不是用户以为的那份资料
    if (hasStreamSeparator(path.basename(target))) throw new Error('文件名非法，已拒绝打开')
    const err = await open(target)
    if (err) throw new Error(String(err))
    return { ok: true }
  })

  ipcMain.handle('docs:delete', async (event, payload) => {
    assertTrusted(event)
    const target = resolveInDocs(payload && payload.path)
    if (!target) throw new Error('路径越界')
    await fs.promises.unlink(target)
    return { ok: true }
  })

  ipcMain.handle('docs:openBundled', async (event, payload) => {
    assertTrusted(event)
    if (edition !== 'cadre' || !resourcesDir) throw new Error('当前产品没有随包资料')
    const id = String((payload && payload.id) || '')
    const item = BUNDLED_DOCS.find(doc => doc.id === id && doc.edition === edition)
    if (!item) throw new Error('随包资料不存在')
    /** @type {string} */
    let target
    try {
      target = inspectBundledFile(item).full
    } catch (error) {
      throw new Error(
        error && error.message === '随包资料校验失败' ? '随包资料校验失败' : '随包资料文件缺失',
        { cause: error }
      )
    }
    const err = await open(target)
    if (err) throw new Error(String(err))
    return { ok: true }
  })

  // 列表里回传 `path` 是给界面点「打开 / 删除」用的 —— 不返回它，界面就只能拿
  // name 自己拼路径，而它不知道 userData 在哪，于是只能传个 undefined 过来，
  // 被 resolveInDocs 判成越界：**列表看得见、按钮点不动**，且失败原因还指向
  // "路径越界"这种听着像 bug 的话。回传绝对路径没有扩大攻击面：open/delete
  // 两侧都会拿它重新做一次落点复核，主进程不信任这个值。
  ipcMain.handle('docs:readAll', async (event) => {
    assertTrusted(event)
    const dir = docsDir()
    const files = []
    if (fs.existsSync(dir)) {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name)
        const stat = fs.statSync(full)
        if (stat.isFile()) {
          files.push({
            name,
            size: stat.size,
            mtime: stat.mtime.toISOString(),
            path: full,
            source: 'user',
            readonly: false
          })
        }
      }
    }
    return [...bundledDocs(), ...files]
  })
}

module.exports = {
  registerDocsIpc, isAllowedExt, extOf, ALLOWED_EXT, MAX_BYTES,
  BUNDLED_DOCS,
  // 落盘文件名的净化：recordFilesIpc 也用它（原先那边自己写了一份正则）
  safeFileName
}
