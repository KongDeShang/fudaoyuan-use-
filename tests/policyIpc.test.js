import { describe, it, expect, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { registerPolicyIpc, safeBaseName } from '../src/main/policyIpc.js'

/**
 * 政策附件的落盘边界（批次七 · 7A）。
 *
 * 这个文件与 docsIpc 是**两个目录、两套通道**，但规矩是同一份（白名单、
 * 体积上限、落点复核都是从 docsIpc require 过来的）。这里要钉住的，
 * 是**只有政策附件才有的那两个新问题**：
 *
 *   ① **重名不能互相覆盖**。docsIpc 用原文件名落盘、重名直接覆盖 ——
 *      资料库是"用户自己管的文件夹"，这样合理；但政策附件被记录引用着，
 *      两份「关于开展…的通知.pdf」覆盖之后，第一条记录打开的是第二份文件，
 *      而且没有任何提示。所以落盘名由主进程加前缀生成。
 *   ② **文件不在 = 说得出的一个状态，不是失败**。恢复备份、换台电脑、
 *      用户自己清了 policy-files 之后，记录还在、文件没了。删记录时要能删完，
 *      但要如实告诉界面"附件本来就不在了"。
 */

const tmpDirs = []
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-policy-'))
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
  registerPolicyIpc({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
    assertTrusted: () => {},
    userDataDir: () => userData,
    openPath: openPath || (async (p) => { opened.push(p); return '' })
  })
  return { h: handlers, userData, opened, filesDir: path.join(userData, 'policy-files') }
}

/** 把 handler 的抛错变成返回值，方便断言"拒绝了" */
async function call(handlers, ch, payload) {
  try {
    return { ok: true, value: await handlers[ch]({}, payload) }
  } catch (e) {
    return { ok: false, error: String(e.message || e) }
  }
}

describe('policy:addFile', () => {
  it('落进 policy-files，回传原名、落盘名、体积、扩展名', async () => {
    const { h, filesDir } = setup()
    const r = await call(h, 'policy:addFile', { name: '关于资助的通知.pdf', buffer: Buffer.from('PDF内容') })
    expect(r.ok).toBe(true)
    expect(r.value.name).toBe('关于资助的通知.pdf')
    expect(r.value.ext).toBe('pdf')
    expect(r.value.size).toBe(Buffer.byteLength('PDF内容'))
    expect(fs.existsSync(path.join(filesDir, r.value.storedName))).toBe(true)
    expect(fs.readFileSync(path.join(filesDir, r.value.storedName), 'utf-8')).toBe('PDF内容')
  })

  it('**同名两份互不覆盖** —— 这是它与资料库唯一必须不同的地方', async () => {
    const { h, filesDir } = setup()
    const a = await call(h, 'policy:addFile', { name: '通知.pdf', buffer: Buffer.from('第一份') })
    const b = await call(h, 'policy:addFile', { name: '通知.pdf', buffer: Buffer.from('第二份') })
    expect(a.value.storedName).not.toBe(b.value.storedName)
    // 两份都在，各是各的内容 —— 覆盖过一次，第一条记录就会打开第二条的文件
    expect(fs.readFileSync(path.join(filesDir, a.value.storedName), 'utf-8')).toBe('第一份')
    expect(fs.readFileSync(path.join(filesDir, b.value.storedName), 'utf-8')).toBe('第二份')
    // 落盘名带上了原名，用户自己去目录里翻也认得出
    expect(a.value.storedName).toContain('通知.pdf')
    // 记录里存的原名没被改写
    expect(a.value.name).toBe('通知.pdf')
  })

  it('扩展名白名单与资料库同一份：可执行 / 脚本 / HTML 全拒', async () => {
    const { h, filesDir } = setup()
    for (const name of ['virus.exe', 'run.bat', 'link.lnk', 'page.html', 'pic.svg', 'x.ps1', '无扩展名']) {
      const r = await call(h, 'policy:addFile', { name, buffer: Buffer.from('x') })
      expect(r.ok, name).toBe(false)
      expect(r.error, name).toContain('不支持的文件类型')
    }
    expect(fs.existsSync(filesDir) ? fs.readdirSync(filesDir) : []).toEqual([])
  })

  it('办公文档 / 图片能进来（政策附件本来就可能是扫描件照片）', async () => {
    const { h } = setup()
    for (const name of ['政策.pdf', '通知.docx', '照片.JPG', '材料.zip']) {
      const r = await call(h, 'policy:addFile', { name, buffer: Buffer.from('x') })
      expect(r.ok, name).toBe(true)
    }
  })

  it('缺内容 / 内容不是字节 → 拒绝，且说的是这件事本身', async () => {
    const { h } = setup()
    const noBuf = await call(h, 'policy:addFile', { name: 'a.pdf' })
    expect(noBuf.ok).toBe(false)
    expect(noBuf.error).toContain('缺少文件内容')
    const badBuf = await call(h, 'policy:addFile', { name: 'a.pdf', buffer: { 不是: '字节' } })
    expect(badBuf.ok).toBe(false)
    expect(badBuf.error).toContain('文件内容无效')
  })

  it('文件名只有扩展名或带路径分隔符时，落点仍在 policy-files 里', async () => {
    const { h, filesDir } = setup()
    // path.basename 之后只剩 ".pdf" → 仍会落进本目录，不会跑到上级去
    const r = await call(h, 'policy:addFile', { name: '../../逃出去.pdf', buffer: Buffer.from('x') })
    expect(r.ok).toBe(true)
    const full = path.resolve(path.join(filesDir, r.value.storedName))
    expect(full.startsWith(path.resolve(filesDir) + path.sep)).toBe(true)
    expect(r.value.storedName).not.toContain('..')
    expect(r.value.storedName).not.toContain('/')
  })

  it('落盘名清掉 Windows 非法字符（原名照旧留在记录里）', async () => {
    const { h } = setup()
    const r = await call(h, 'policy:addFile', { name: '关于<资助>:通知?.pdf', buffer: Buffer.from('x') })
    expect(r.ok).toBe(true)
    expect(r.value.storedName).not.toMatch(/[<>:"/\\|?*]/)
    expect(r.value.name).toBe('关于<资助>:通知?.pdf')
  })

  it('空 buffer 也是合法的（0 字节文件）', async () => {
    const { h } = setup()
    const r = await call(h, 'policy:addFile', { name: '空.pdf', buffer: new Uint8Array(0) })
    expect(r.ok).toBe(true)
    expect(r.value.size).toBe(0)
  })
})

describe('policy:openFile', () => {
  it('打开的是 policy-files 里的那个文件', async () => {
    const { h, opened, filesDir } = setup()
    const r = await call(h, 'policy:addFile', { name: '通知.pdf', buffer: Buffer.from('x') })
    const o = await call(h, 'policy:openFile', { storedName: r.value.storedName })
    expect(o.ok).toBe(true)
    expect(opened).toHaveLength(1)
    expect(path.resolve(opened[0])).toBe(path.resolve(path.join(filesDir, r.value.storedName)))
  })

  it('越界的 storedName 一律拒绝（不给"路径穿越"留口子）', async () => {
    const { h, opened } = setup()
    for (const storedName of ['../外面的文件.pdf', '..\\..\\windows\\system32\\x.txt', 'a/../../b.pdf', '', null]) {
      const r = await call(h, 'policy:openFile', { storedName })
      expect(r.ok, String(storedName)).toBe(false)
      expect(r.error, String(storedName)).toContain('路径越界')
    }
    expect(opened).toEqual([])
  })

  it('目录里已有的危险文件同样不给打开（绕过写入侧也没用）', async () => {
    const { h, filesDir, opened } = setup()
    fs.mkdirSync(filesDir, { recursive: true })
    fs.writeFileSync(path.join(filesDir, '埋的.exe'), 'x')
    const r = await call(h, 'policy:openFile', { storedName: '埋的.exe' })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('不支持的文件类型')
    expect(opened).toEqual([])
  })

  it('文件不在了 → 明说"已不在本机"，而不是一个打不开的空窗', async () => {
    const { h } = setup()
    const r = await call(h, 'policy:openFile', { storedName: '不存在.pdf' })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('已不在本机')
  })
})

describe('policy:deleteFile', () => {
  it('删掉之后文件真的没了', async () => {
    const { h, filesDir } = setup()
    const a = await call(h, 'policy:addFile', { name: '通知.pdf', buffer: Buffer.from('x') })
    const d = await call(h, 'policy:deleteFile', { storedName: a.value.storedName })
    expect(d.ok).toBe(true)
    expect(d.value.removed).toBe(true)
    expect(fs.existsSync(path.join(filesDir, a.value.storedName))).toBe(false)
  })

  it('文件本来就不在 → 不抛错，但 removed:false（「早就不在」与「刚删掉」得分得开）', async () => {
    const { h } = setup()
    const d = await call(h, 'policy:deleteFile', { storedName: '早就没了.pdf' })
    expect(d.ok).toBe(true)
    expect(d.value.removed).toBe(false)
  })

  it('越界仍然拒绝（删除比读取更不能放行）', async () => {
    const { h } = setup()
    const r = await call(h, 'policy:deleteFile', { storedName: '../别处的文件.pdf' })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('路径越界')
  })
})

describe('policy:listFiles', () => {
  it('目录不存在时返回空数组（首次启动、还没存过附件）', async () => {
    const { h } = setup()
    expect(await call(h, 'policy:listFiles')).toEqual({ ok: true, value: [] })
  })

  it('列出现有的落盘名，但不列子目录', async () => {
    const { h, filesDir } = setup()
    const a = await call(h, 'policy:addFile', { name: '甲.pdf', buffer: Buffer.from('x') })
    const b = await call(h, 'policy:addFile', { name: '乙.docx', buffer: Buffer.from('y') })
    fs.mkdirSync(path.join(filesDir, '一个目录'), { recursive: true })
    const list = (await call(h, 'policy:listFiles')).value
    expect(list.sort()).toEqual([a.value.storedName, b.value.storedName].sort())
  })

  it('界面靠这份名单认出「记录说有附件、文件却不在」的那种记录', async () => {
    const { h, filesDir } = setup()
    const a = await call(h, 'policy:addFile', { name: '在的.pdf', buffer: Buffer.from('x') })
    const b = await call(h, 'policy:addFile', { name: '要丢的.pdf', buffer: Buffer.from('y') })
    expect((await call(h, 'policy:listFiles')).value).toHaveLength(2)

    // 模拟"用户在资源管理器里自己删了一个" —— 记录里那条 storedName 仍在，
    // 但名单里没有了，界面据此把那条标成"附件不在这台电脑上"
    fs.unlinkSync(path.join(filesDir, b.value.storedName))
    const after = (await call(h, 'policy:listFiles')).value
    expect(after).toEqual([a.value.storedName])
    expect(after).not.toContain(b.value.storedName)
  })
})

describe('safeBaseName', () => {
  it('去掉目录部分与非法字符', () => {
    expect(safeBaseName('C:\\tmp\\通知.pdf')).toBe('通知.pdf')
    expect(safeBaseName('a<b>c:d"e|f?g*h.pdf')).toBe('a_b_c_d_e_f_g_h.pdf')
  })

  it('全是非法字符时也有个名字，不会是空的', () => {
    expect(safeBaseName('...')).toBeTruthy()
    expect(safeBaseName('///')).toBeTruthy()
    expect(safeBaseName('')).toBeTruthy()
  })

  it('超长的名字截短，但**留住扩展名**（不然就认不出类型了）', () => {
    const long = '很长的文件名'.repeat(30) + '.pdf'
    const out = safeBaseName(long)
    expect(out.length).toBeLessThanOrEqual(80)
    expect(out.endsWith('.pdf')).toBe(true)
  })

  it('开头是点的名字不会变成隐藏文件', () => {
    expect(safeBaseName('.bashrc')).not.toMatch(/^\./)
  })
})
