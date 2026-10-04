import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { registerReportIpc, safeReportName, REPORTS_DIR, MAX_BYTES, KEEP } from '../src/main/reportIpc.js'

/**
 * AI 报告页落盘（report:open）。
 *
 * 这条 IPC 是"打包后导出报告页"唯一的通路：原来渲染层 `window.open(blobUrl)`，
 * 而主进程只放行 http/https/mailto，blob: 被 deny —— 按钮点了没反应。
 * 换成主进程落盘之后，这里就成了一处**文件写入面**，所以下面每一条都是
 * 边界判据而不是功能演示：落点必须在 reports 目录内、后缀由主进程决定、
 * 超限要拒、写坏了要说清原因。
 *
 * 用假的 ipcMain 注册**同一份实现**（与 backupIpc 探针同一手法），
 * 而不是在测试里抄一遍逻辑 —— 抄一份等于没测。
 */

const tmpDirs = []
function tmpDir(label = 'report') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `edu-${label}-`))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  vi.restoreAllMocks()
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

/** 注册实现并取出 report:open handler */
function setup({ userData = tmpDir(), openPath } = {}) {
  const handlers = {}
  const opened = []
  let trusted = 0
  registerReportIpc({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
    assertTrusted: () => { trusted++ },
    userDataDir: () => userData,
    openPath: openPath || (async (p) => { opened.push(p); return '' })
  })
  return { open: handlers['report:open'], userData, opened, trustedCount: () => trusted }
}

describe('report:open 落盘', () => {
  it('写进 userData/reports 并用传入的打开方式打开，回传真实路径', async () => {
    const { open, userData, opened } = setup()
    const r = await open({}, { html: '<html><body>hi</body></html>', name: '成绩不及格名单' })

    expect(r.ok).toBe(true)
    expect(r.path.startsWith(path.join(userData, REPORTS_DIR) + path.sep)).toBe(true)
    expect(fs.readFileSync(r.path, 'utf-8')).toContain('hi')
    expect(opened).toEqual([r.path])
  })

  it('后缀由主进程定，调用方给什么名字都只能是 .html', async () => {
    const { open, userData } = setup()
    // 穿越 + 可执行后缀 + 非法字符，一次全塞进去
    const r = await open({}, { html: 'x', name: '../../evil.exe' })
    expect(r.ok).toBe(true)
    expect(path.dirname(r.path)).toBe(path.join(userData, REPORTS_DIR))
    expect(r.path.endsWith('.html')).toBe(true)
    expect(r.path).not.toContain('..')
    expect(fs.existsSync(path.join(userData, 'evil.exe'))).toBe(false)
  })

  it('空内容 / 超过上限都不写盘', async () => {
    const { open, userData, opened } = setup()
    expect((await open({}, { html: '   ' })).ok).toBe(false)
    expect((await open({}, { html: 'x'.repeat(MAX_BYTES + 1) })).ok).toBe(false)
    const dir = path.join(userData, REPORTS_DIR)
    expect(fs.existsSync(dir) ? fs.readdirSync(dir) : []).toEqual([])
    expect(opened).toEqual([])
  })

  it('来源校验先于一切（assertTrusted 被调用）', async () => {
    const { open, trustedCount } = setup()
    await open({}, { html: '<p>x</p>' })
    expect(trustedCount()).toBe(1)
  })

  it('写入失败时回传原因，不抛异常', async () => {
    const { open } = setup()
    // 把 reports 目录指到一个**文件**上，mkdir/writeFile 必然失败
    const blocked = path.join(tmpDir('blocked'), 'nope')
    fs.writeFileSync(blocked, 'not a dir')
    const handlers = {}
    registerReportIpc({
      ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
      assertTrusted: () => {},
      userDataDir: () => blocked,
      openPath: async () => ''
    })
    const r = await handlers['report:open']({}, { html: '<p>x</p>' })
    expect(r.ok).toBe(false)
    expect(typeof r.error).toBe('string')
    expect(r.error.length).toBeGreaterThan(0)
    void open
  })

  it('打不开也要把路径回传 —— 文件已经写好了，用户得知道去哪儿找', async () => {
    const { open } = setup({ openPath: async () => '没有默认浏览器' })
    const r = await open({}, { html: '<p>x</p>' })
    expect(r.ok).toBe(false)
    expect(fs.existsSync(r.path)).toBe(true)
    expect(r.error).toContain('没有默认浏览器')
  })

  it('只轮转自己写的 .html，超过 50 份删最旧', async () => {
    const { open, userData } = setup()
    const dir = path.join(userData, REPORTS_DIR)
    fs.mkdirSync(dir, { recursive: true })
    for (let i = 0; i < KEEP; i++) {
      const p = path.join(dir, `旧报告-${i}.html`)
      fs.writeFileSync(p, '<p>x</p>')
      fs.utimesSync(p, new Date(1e12 + i * 1000), new Date(1e12 + i * 1000))
    }
    // 用户自己放在这个目录里的东西（不是本模块写的）一个都不能动
    const foreign = path.join(dir, '用户自己放的.txt')
    fs.writeFileSync(foreign, 'keep me')

    const r = await open({}, { html: '<p>new</p>', name: '新报告' })
    expect(r.ok).toBe(true)
    expect(fs.existsSync(foreign)).toBe(true)
    const htmls = fs.readdirSync(dir).filter(f => f.endsWith('.html'))
    expect(htmls.length).toBe(KEEP)
    expect(fs.existsSync(path.join(dir, '旧报告-0.html'))).toBe(false)
    expect(fs.existsSync(path.join(dir, `旧报告-${KEEP - 1}.html`))).toBe(true)
  })
})

describe('safeReportName', () => {
  it('固定格式：净化后的前缀 + 本地时间戳 + .html', () => {
    const n = safeReportName('计算机1班 不及格/名单', new Date(2026, 9, 4, 9, 5, 3))
    expect(n).toBe('计算机1班 不及格名单-20261004-090503.html')
  })

  it('空名字、纯符号、超长名字都有兜底', () => {
    expect(safeReportName('')).toMatch(/^AI查询报告-\d{8}-\d{6}\.html$/)
    expect(safeReportName('   ')).toMatch(/^AI查询报告-/)
    expect(safeReportName('***')).toMatch(/^AI查询报告-/)
    const long = safeReportName('啊'.repeat(200))
    expect(long.length).toBeLessThan(70)
    expect(long.endsWith('.html')).toBe(true)
  })

  it('已经带 .html 的题目不会被写成 .html.html', () => {
    expect(safeReportName('上周报告.html', new Date(2026, 9, 4, 9, 5, 3)))
      .toBe('上周报告-20261004-090503.html')
  })
})
