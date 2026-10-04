import { describe, it, expect, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { registerDocsIpc, isAllowedExt, MAX_BYTES } from '../src/main/docsIpc.js'

/**
 * 文档资料库的写入 / 打开边界。
 *
 * 原来这三件事串成一条执行链：`docs:addFile` 接收任意内容 + **保留调用方给的扩展名**
 * 落盘，`docs:open` 再 `shell.openPath` 它。渲染层一旦被注入 JS，就能写字再请求打开 ——
 * `.exe` / `.bat` / `.lnk` / `.html` 都是能"打开即执行"的扩展名。
 * 现在写入侧按扩展名白名单收（且删掉了 `srcPath` 那条"拷任意文件"的分支），
 * 打开侧也过同一张表。下面每一条都是这条链上的一环。
 */

const tmpDirs = []
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-docs-'))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

function setup({ userData = tmpDir(), openPath } = {}) {
  const handlers = {}
  const opened = []
  registerDocsIpc({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
    assertTrusted: () => {},
    userDataDir: () => userData,
    openPath: openPath || (async (p) => { opened.push(p); return '' })
  })
  return { h: handlers, userData, opened, docsDir: path.join(userData, 'documents') }
}

/** 把 handler 的抛错变成返回值，方便断言"拒绝了" */
async function call(handlers, ch, payload) {
  try {
    return { ok: true, value: await handlers[ch]({}, payload) }
  } catch (e) {
    return { ok: false, error: String(e.message || e) }
  }
}

describe('docs:addFile 的扩展名白名单', () => {
  it('办公文档 / 图片 / 压缩包能进来', async () => {
    const { h, docsDir } = setup()
    for (const name of ['政策文件.pdf', '名单.xlsx', '照片.JPG', '材料.zip', '说明.docx']) {
      const r = await call(h, 'docs:addFile', { name, buffer: Buffer.from('x') })
      expect(r.ok, name).toBe(true)
      expect(fs.existsSync(path.join(docsDir, name))).toBe(true)
    }
  })

  it('可执行 / 脚本 / 快捷方式 / HTML 一律拒绝', async () => {
    const { h, docsDir } = setup()
    const bad = ['x.exe', 'x.bat', 'x.cmd', 'x.ps1', 'x.vbs', 'x.lnk', 'x.url', 'x.html', 'x.htm', 'x.svg', 'x.js', 'x.hta', 'x.scr', 'x.jar', 'noext']
    for (const name of bad) {
      const r = await call(h, 'docs:addFile', { name, buffer: Buffer.from('x') })
      expect(r.ok, `${name} 不该被接收`).toBe(false)
      expect(r.error).toContain('不支持的文件类型')
    }
    // 一个都没落盘
    expect(fs.existsSync(docsDir) ? fs.readdirSync(docsDir) : []).toEqual([])
  })

  it('大小写与伪装都挡（.EXE / .html.txt / 双扩展名）', async () => {
    const { h } = setup()
    expect((await call(h, 'docs:addFile', { name: 'x.EXE', buffer: Buffer.from('x') })).ok).toBe(false)
    // .html.txt 的真实扩展名是 txt —— 会被接收，但它打开时是纯文本，这也是白名单的语义：
    // 认的是**最后一个扩展名**（系统打开时依据的也是它）
    expect((await call(h, 'docs:addFile', { name: 'x.html.txt', buffer: Buffer.from('x') })).ok).toBe(true)
    // 反过来，真正的 .exe 后缀无论前面叫什么都被拒
    expect((await call(h, 'docs:addFile', { name: '报告.pdf.exe', buffer: Buffer.from('x') })).ok).toBe(false)
  })

  it('srcPath 那条"拷任意文件"的分支已经删掉', async () => {
    const { h, docsDir, userData } = setup()
    const outside = path.join(tmpDir(), 'secret.pdf')
    fs.writeFileSync(outside, 'secret')
    const r = await call(h, 'docs:addFile', { name: 'stolen.pdf', srcPath: outside })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('缺少文件内容')
    expect(fs.existsSync(path.join(docsDir, 'stolen.pdf'))).toBe(false)
    void userData
  })

  it('路径穿越仍然拦住（basename + 落点复核）', async () => {
    const { h, docsDir } = setup()
    const r = await call(h, 'docs:addFile', { name: '../../escape.pdf', buffer: Buffer.from('x') })
    expect(r.ok).toBe(true)
    expect(path.dirname(r.value.path)).toBe(docsDir)
    expect(fs.existsSync(path.join(docsDir, '..', '..', 'escape.pdf'))).toBe(false)
  })

  it('超过上限拒绝，并说明上限（真分配一个超限的 Buffer，不是假对象）', async () => {
    const { h } = setup()
    const r = await call(h, 'docs:addFile', {
      name: 'big.pdf',
      buffer: Buffer.alloc(MAX_BYTES + 1)
    })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('过大')
  })

  it('内容不是字节时给一句人话，而不是 Buffer 的 TypeError', async () => {
    const { h } = setup()
    const r = await call(h, 'docs:addFile', { name: 'x.pdf', buffer: { not: 'bytes' } })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('文件内容无效')
  })

  it('Uint8Array 也能收（IPC 上真正过来的形态）', async () => {
    const { h, docsDir } = setup()
    const r = await call(h, 'docs:addFile', {
      name: 'from-renderer.pdf',
      buffer: new Uint8Array([1, 2, 3])
    })
    expect(r.ok).toBe(true)
    expect(fs.readFileSync(path.join(docsDir, 'from-renderer.pdf'))).toEqual(Buffer.from([1, 2, 3]))
  })
})

describe('docs:open 也过同一张白名单', () => {
  it('库里的危险文件不给打开（绕过写入侧的后门）', async () => {
    const { h, docsDir, opened } = setup()
    fs.mkdirSync(docsDir, { recursive: true })
    const bad = path.join(docsDir, 'legacy.exe')
    fs.writeFileSync(bad, 'MZ')
    const r = await call(h, 'docs:open', { path: bad })
    expect(r.ok).toBe(false)
    expect(opened).toEqual([])
  })

  it('正常文件交给系统打开；打不开要说出来（shell.openPath 返回错误串）', async () => {
    const { h, docsDir } = setup()
    fs.mkdirSync(docsDir, { recursive: true })
    const good = path.join(docsDir, 'a.pdf')
    fs.writeFileSync(good, 'x')
    expect((await call(h, 'docs:open', { path: good })).ok).toBe(true)

    const failing = setup({ openPath: async () => '没有默认应用' })
    fs.mkdirSync(failing.docsDir, { recursive: true })
    fs.writeFileSync(path.join(failing.docsDir, 'b.pdf'), 'x')
    const r2 = await call(failing.h, 'docs:open', { path: path.join(failing.docsDir, 'b.pdf') })
    expect(r2.ok).toBe(false)
    expect(r2.error).toContain('没有默认应用')
  })

  it('目录之外一律路径越界', async () => {
    const { h } = setup()
    expect((await call(h, 'docs:open', { path: 'C:/Windows/System32/cmd.exe' })).error).toContain('路径越界')
  })
})

describe('isAllowedExt', () => {
  it('认最后一个扩展名，且在大小写上不敏感', () => {
    expect(isAllowedExt('a.PDF')).toBe(true)
    expect(isAllowedExt('a.tar.gz')).toBe(false)   // gz 不在表里
    expect(isAllowedExt('a.html.txt')).toBe(true)  // 打开时按 txt
    expect(isAllowedExt('a.txt.html')).toBe(false) // 打开时按 html
    expect(isAllowedExt('')).toBe(false)
  })
})
