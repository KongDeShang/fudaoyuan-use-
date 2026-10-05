import { describe, it, expect, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { registerCompIpc } from '../src/main/compIpc.js'
import { registerPolicyIpc, safeBaseName as policySafeBaseName } from '../src/main/policyIpc.js'
import { safeBaseName as recordSafeBaseName } from '../src/main/recordFilesIpc.js'
import { MAX_BYTES } from '../src/main/docsIpc.js'

/**
 * 竞赛条目通知文件的落盘边界（批次七 · 7F）。
 *
 * 实现与政策附件是**同一个工厂**（recordFilesIpc.js），7A 那份
 * tests/policyIpc.test.js 原样通过就是这次搬家的回归证明。这里要钉的是
 * **7F 新引入的那个风险**：
 *
 *   两个功能各自按"这个名字在我这批里有没有"判断"文件还在不在本机"
 *   （`listFiles` 的返回值逐个比对）。所以两边**必须各看各的目录** ——
 *   一旦共用一个目录，竞赛详情页会把某个政策 PDF 认成自己的通知文件，
 *   界面上显示"文件在"，点开却是别人的东西，而且没有任何报错。
 *
 * 顺带钉住"规矩只有一份"这件事本身：safeBaseName 在两处导出的必须是
 * **同一个函数对象**，不是两份长得一样的代码。
 */

const ROOT = path.resolve(__dirname, '..')

const tmpDirs = []
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-comp-'))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

/** 同一个 userData 下同时注册两个通道 —— 这样才测得出"会不会串" */
function setup({ userData = tmpDir(), trusted = true } = {}) {
  const handlers = {}
  const opened = []
  const revealed = []
  const deps = {
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
    assertTrusted: () => { if (!trusted) throw new Error('不受信任的调用来源') },
    userDataDir: () => userData,
    openPath: async (p) => { opened.push(p); return '' },
    // 单测里绝不能真的弹出资源管理器
    revealPath: (p) => { revealed.push(p) }
  }
  registerPolicyIpc(deps)
  registerCompIpc(deps)
  return {
    h: handlers,
    userData,
    opened,
    revealed,
    policyDir: path.join(userData, 'policy-files'),
    compDir: path.join(userData, 'comp-files')
  }
}

async function call(handlers, ch, payload) {
  try {
    return { ok: true, value: await handlers[ch]({}, payload) }
  } catch (e) {
    return { ok: false, error: String(e.message || e) }
  }
}

const NOTICE = '关于举办大学生创新创业大赛的通知.pdf'

describe('comp:addFile 落在 comp-files', () => {
  it('六个通道都注册上了，名字与前缀都对', () => {
    const { h } = setup()
    for (const name of ['addFile', 'openFile', 'deleteFile', 'listFiles', 'readFile', 'revealFile']) {
      expect(typeof h[`comp:${name}`], `comp:${name} 没注册`).toBe('function')
    }
    // 政策那六个不受影响（同一次注册里两套都在）
    for (const name of ['addFile', 'openFile', 'deleteFile', 'listFiles', 'readFile', 'revealFile']) {
      expect(typeof h[`policy:${name}`], `policy:${name} 被弄丢了`).toBe('function')
    }
  })

  it('落盘到 comp-files，回传原名、落盘名、体积、扩展名', async () => {
    const { h, compDir } = setup()
    const r = await call(h, 'comp:addFile', { name: NOTICE, buffer: Buffer.from('通知内容') })
    expect(r.ok).toBe(true)
    expect(r.value.name).toBe(NOTICE)
    expect(r.value.ext).toBe('pdf')
    expect(r.value.size).toBe(Buffer.byteLength('通知内容'))

    const files = fs.readdirSync(compDir)
    expect(files.length).toBe(1)
    expect(files[0]).not.toBe(NOTICE)          // 落盘名加了前缀
    expect(files[0].endsWith(NOTICE)).toBe(true) // 原名仍在，用户认得出
    expect(r.value.storedName).toBe(files[0])
  })

  it('**不**落进 policy-files（两套清单各看各的目录）', async () => {
    const { h, policyDir } = setup()
    await call(h, 'comp:addFile', { name: NOTICE, buffer: Buffer.from('x') })
    expect(fs.existsSync(policyDir)).toBe(false)

    const files = await call(h, 'comp:listFiles')
    expect(files.value.length).toBe(1)
    // 政策那边看同一个 userData，必须一条也看不到
    const pol = await call(h, 'policy:listFiles')
    expect(pol.value).toEqual([])
  })

  it('反过来也一样：政策附件不进竞赛的清单', async () => {
    const { h } = setup()
    await call(h, 'policy:addFile', { name: '学生管理规定.docx', buffer: Buffer.from('x') })
    expect((await call(h, 'comp:listFiles')).value).toEqual([])
    expect((await call(h, 'policy:listFiles')).value.length).toBe(1)
  })

  it('重名不覆盖：两份同名通知各占一个落盘名', async () => {
    const { h, compDir } = setup()
    const a = await call(h, 'comp:addFile', { name: NOTICE, buffer: Buffer.from('第一份') })
    const b = await call(h, 'comp:addFile', { name: NOTICE, buffer: Buffer.from('第二份') })
    expect(a.value.storedName).not.toBe(b.value.storedName)
    expect(fs.readdirSync(compDir).length).toBe(2)
    // 两份内容各归各的 —— 这正是"不覆盖"要保的东西
    expect(fs.readFileSync(path.join(compDir, a.value.storedName), 'utf8')).toBe('第一份')
    expect(fs.readFileSync(path.join(compDir, b.value.storedName), 'utf8')).toBe('第二份')
  })
})

describe('与政策附件同一条规矩（来自 docsIpc，不是抄来的）', () => {
  it('扩展名白名单照样拦 .exe', async () => {
    const { h } = setup()
    const r = await call(h, 'comp:addFile', { name: '木马.exe', buffer: Buffer.from('MZ') })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('不支持的文件类型')
  })

  it('体积上限用同一个 MAX_BYTES，话术里写的是同一个数', async () => {
    const { h } = setup()
    const r = await call(h, 'comp:addFile', {
      name: '超大.pdf',
      buffer: Buffer.alloc(MAX_BYTES + 1)
    })
    expect(r.ok).toBe(false)
    expect(r.error).toContain(String(MAX_BYTES / 1024 / 1024))
  })

  it('safeBaseName 全仓只有一份实现，两个入口都是转手导出', () => {
    // 为什么不直接断言 `policySafeBaseName === recordSafeBaseName`：
    // 在 vitest 里这条**会红**，而且红得没有信息量 —— 测试文件用 import、
    // 主进程文件用 require，Vite 的 SSR interop 会给同一条路径造出两个模块实例。
    // （实机是 `node require`，两个入口拿到的是同一个对象，已实测。）
    // 真正要证的是"没有第二份实现"，那件事在源码层面才说得清。
    const walk = (dir, out = []) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) walk(p, out)
        else if (e.name.endsWith('.js') || e.name.endsWith('.vue')) out.push(p)
      }
      return out
    }
    const defines = walk(path.join(ROOT, 'src'))
      .filter((p) => /function\s+safeBaseName\s*\(/.test(fs.readFileSync(p, 'utf8')))
      .map((p) => path.relative(path.join(ROOT, 'src'), p).replace(/\\/g, '/'))
    expect(defines, 'safeBaseName 被实现了不止一次').toEqual(['main/recordFilesIpc.js'])

    // 转手导出的那个也真的能用（清掉非法字符、保留扩展名）
    expect(policySafeBaseName('a/b\\c:d*.pdf')).toBe('c_d_.pdf')
    expect(recordSafeBaseName('a/b\\c:d*.pdf')).toBe('c_d_.pdf')
  })

  it('来源不受信任时，两个通道都当场拒绝', async () => {
    const { h } = setup({ trusted: false })
    expect((await call(h, 'comp:addFile', { name: NOTICE, buffer: Buffer.from('x') })).ok).toBe(false)
    expect((await call(h, 'comp:listFiles')).ok).toBe(false)
    expect((await call(h, 'policy:listFiles')).ok).toBe(false)
  })
})

describe('通知文件的读取、打开、定位、删除', () => {
  it('readFile 回的字节和写进去的一致', async () => {
    const { h } = setup()
    const added = await call(h, 'comp:addFile', { name: NOTICE, buffer: Buffer.from('通知内容') })
    const r = await call(h, 'comp:readFile', { storedName: added.value.storedName })
    expect(r.ok).toBe(true)
    expect(Buffer.from(r.value.data).toString('utf8')).toBe('通知内容')
    expect(r.value.ext).toBe('pdf')
  })

  it('openFile 打开的是 comp-files 里那一个', async () => {
    const { h, opened, compDir } = setup()
    const added = await call(h, 'comp:addFile', { name: NOTICE, buffer: Buffer.from('x') })
    expect((await call(h, 'comp:openFile', { storedName: added.value.storedName })).ok).toBe(true)
    expect(opened).toEqual([path.join(compDir, added.value.storedName)])
  })

  it('revealFile 定位的也是那一个', async () => {
    const { h, revealed, compDir } = setup()
    const added = await call(h, 'comp:addFile', { name: NOTICE, buffer: Buffer.from('x') })
    expect((await call(h, 'comp:revealFile', { storedName: added.value.storedName })).ok).toBe(true)
    expect(revealed).toEqual([path.join(compDir, added.value.storedName)])
  })

  it('文件不在时：删除返回 removed:false（不是失败），打开/定位/读取如实报错', async () => {
    const { h, compDir } = setup()
    const added = await call(h, 'comp:addFile', { name: NOTICE, buffer: Buffer.from('x') })
    fs.unlinkSync(path.join(compDir, added.value.storedName))

    const del = await call(h, 'comp:deleteFile', { storedName: added.value.storedName })
    expect(del.ok).toBe(true)
    expect(del.value.removed).toBe(false)   // 「本来就不在」≠「刚刚删掉」

    const open = await call(h, 'comp:openFile', { storedName: added.value.storedName })
    expect(open.ok).toBe(false)
    expect(open.error).toContain('已不在本机')
    expect((await call(h, 'comp:revealFile', { storedName: added.value.storedName })).ok).toBe(false)
    expect((await call(h, 'comp:readFile', { storedName: added.value.storedName })).ok).toBe(false)
  })

  it('越界的名字读不到，也删不掉目录外面那个文件', async () => {
    const { h, userData } = setup()
    fs.mkdirSync(path.join(userData, 'comp-files'), { recursive: true })
    const secret = path.join(userData, '秘密.txt')
    fs.writeFileSync(secret, '不该被读到')

    // 三种形状：相对上跳、Windows 反斜杠上跳、中间夹一段再上跳。
    // （另外还试了 '/etc/passwd' 这种"绝对路径形状"的名字：Windows 上
    //  path.join 会把它并成 root\etc\passwd —— 落在目录**里面**、又不存在的
    //  一个名字，于是它和"随便编一个不存在的文件名"是同一种情况，
    //  不是越界。真正要保的是下面那条：外面的文件一个字都没动。）
    for (const storedName of ['../秘密.txt', '..\\秘密.txt', 'a/../../秘密.txt']) {
      for (const ch of ['comp:readFile', 'comp:openFile', 'comp:revealFile']) {
        const r = await call(h, ch, { storedName })
        expect(r.ok, `${ch} 认了越界名 ${storedName}`).toBe(false)
        expect(r.error, `${ch} 该说越界`).toContain('路径越界')
      }
    }
    // deleteFile 对"本来就不在"的文件也返回 ok（这正是设计），所以这里
    // **不看返回值看结果** —— 外面那个文件必须原封不动。
    await call(h, 'comp:deleteFile', { storedName: '../秘密.txt' })
    expect(fs.existsSync(secret), '目录外面的文件被删掉了').toBe(true)
    expect(fs.readFileSync(secret, 'utf8')).toBe('不该被读到')

    // 空名字单独钉：不能因为 `if (!raw) return null` 被删掉而变成"目录本身"
    expect((await call(h, 'comp:readFile', { storedName: '' })).ok).toBe(false)
    expect((await call(h, 'comp:deleteFile', { storedName: '' })).ok).toBe(false)
  })

  it('删掉之后清单里就没它了', async () => {
    const { h, compDir } = setup()
    const a = await call(h, 'comp:addFile', { name: NOTICE, buffer: Buffer.from('x') })
    expect((await call(h, 'comp:deleteFile', { storedName: a.value.storedName })).value.removed).toBe(true)
    expect((await call(h, 'comp:listFiles')).value).toEqual([])
    expect(fs.readdirSync(compDir)).toEqual([])
  })
})

describe('两个入口都只是把参数递给工厂（规矩不许出现第二份）', () => {
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
  /**
   * 去掉注释再断言。这一段里恰好处处都有"把过去的做法写在注释里"的地方
   * （policyIpc 记着为什么要分目录、compIpc 记着它和政策的关系），
   * 那是**好**注释 —— 但"工厂里不许出现某个具体功能的名字"这条规则
   * 如果连着注释一起查，就会因为解释这条规则的注释本身而变红。
   */
  const code = (p) =>
    read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('policyIpc / compIpc 里没有自己动手写文件、判白名单的代码', () => {
    for (const f of ['src/main/policyIpc.js', 'src/main/compIpc.js']) {
      const src = code(f)
      expect(src, `${f} 自己落盘了`).not.toContain('writeFile')
      expect(src, `${f} 自己判白名单了`).not.toContain('isAllowedExt')
      expect(src, `${f} 自己拼落盘名了`).not.toMatch(/Date\.now\(\)\.toString\(36\)/)
      expect(src, `${f} 没有走工厂`).toContain('registerRecordFilesIpc')
    }
  })

  it('工厂里目录名与前缀都来自参数，没有写死的 policy', () => {
    const src = code('src/main/recordFilesIpc.js')
    // 工厂不该认识任何一个具体功能
    expect(src).not.toContain('policy-files')
    expect(src).not.toContain("'policy:")
    expect(src).toContain('channelPrefix')
    expect(src).toContain('dirName')
  })

  it('两个入口传的就是各自那套参数（写反了会静默串到对方的目录）', () => {
    expect(code('src/main/policyIpc.js')).toMatch(/channelPrefix: 'policy',\s*dirName: 'policy-files'/)
    expect(code('src/main/compIpc.js')).toMatch(/channelPrefix: 'comp',\s*dirName: 'comp-files'/)
  })
})
