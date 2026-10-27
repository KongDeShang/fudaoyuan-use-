import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  formatCrashReport,
  writeCrashReport,
  rotateReports,
  listCrashReports,
  summarizeCrashReport,
  crashReportsDir,
  registerCrashGuard
} from '../src/main/crashGuard.js'

/**
 * 崩溃兜底。
 *
 * 这一段的价值全在"出了事之后还查不查得出来"，所以测的重点不是"正常路径"，
 * 而是三件很容易写错的事：
 *   · 崩溃处理代码**自己**不能再抛（原始错误会随之消失）
 *   · 报告要轮转（启动即崩的场景每次都写一份，不轮转会把用户目录塞满）
 *   · clean-exit / killed 不是崩溃，不能每次都弹"程序遇到错误"
 */

const tmpDirs = []
function tmpDir(label = 'crash') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `edu-${label}-`))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

describe('formatCrashReport：正文里要有能查的东西', () => {
  it('含时间、类型、版本环境、栈', () => {
    const text = formatCrashReport({
      kind: 'uncaughtException',
      error: Object.assign(new Error('炸了'), { stack: 'Error: 炸了\n  at foo (a.js:1)' }),
      now: new Date('2026-10-04T08:00:00.000Z'),
      meta: {
        version: '1.1.0',
        electron: '44.0.0',
        node: '22.0.0',
        platform: 'win32',
        arch: 'x64',
        isPackaged: true,
        pid: 4242,
        extra: { 退出码: 3 }
      }
    })
    expect(text).toContain('2026-10-04T08:00:00.000Z')
    expect(text).toContain('uncaughtException')
    expect(text).toContain('1.1.0')
    expect(text).toContain('win32')
    expect(text).toContain('at foo (a.js:1)')
    expect(text).toContain('退出码：3')
  })

  it('抛出来的不是 Error（字符串、对象）也写得出来', () => {
    expect(formatCrashReport({ kind: 'x', error: '只是一句话' })).toContain('只是一句话')
    expect(formatCrashReport({ kind: 'x', error: { a: 1 } })).toContain('object')
    expect(formatCrashReport({ kind: 'x', error: undefined })).toContain('undefined')
  })
})

describe('summarizeCrashReport：人话摘要', () => {
  it('从报告正文抽出时间/类型/版本/提交/关键调用点', () => {
    const text = [
      '时间：2026-10-27T15:00:00.000Z',
      '类型：uncaughtException',
      '版本：4.1.0（Electron 44.3.0 / Chrome 132.0.0.0 / Node 22.0.0）',
      '提交：abc123def456',
      '平台：win32 x64',
      '打包：否',
      '──────── 错误 ────────',
      'Error: 炸了',
      '    at foo (src/main/crashGuard.js:12:3)'
    ].join('\n')
    const s = summarizeCrashReport(text)
    expect(s.kind).toBe('uncaughtException')
    expect(s.version).toContain('4.1.0')
    expect(s.gitHead).toBe('abc123def456')
    expect(s.topFrame).toContain('crashGuard.js')
  })
})

describe('writeCrashReport：轮转与重名', () => {
  it('写进目录，返回路径', () => {
    const dir = tmpDir()
    const file = writeCrashReport({ dir, text: 'hi', now: new Date('2026-10-04T08:00:00.000Z') })
    expect(file).toBeTruthy()
    expect(fs.readFileSync(file, 'utf8')).toBe('hi')
  })

  it('同一毫秒内的两份报告不互相覆盖（启动即崩会连着写）', () => {
    const dir = tmpDir()
    const at = new Date('2026-10-04T08:00:00.000Z')
    const a = writeCrashReport({ dir, text: 'A', now: at })
    const b = writeCrashReport({ dir, text: 'B', now: at })
    expect(a).not.toBe(b)
    const texts = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).sort()
    expect(texts).toEqual(['A', 'B'])
  })

  it('只留最近 keep 份', () => {
    const dir = tmpDir()
    for (let i = 0; i < 8; i++) {
      writeCrashReport({ dir, text: `#${i}`, now: new Date(1_700_000_000_000 + i * 1000), keep: 3 })
    }
    const files = fs.readdirSync(dir)
    expect(files).toHaveLength(3)
    // 留下的是最新的三份（#5 #6 #7）
    const texts = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).sort()
    expect(texts).toEqual(['#5', '#6', '#7'])
  })

  it('目录里不是我们写的文件不动（用户自己放的东西不能被删）', () => {
    const dir = tmpDir()
    fs.writeFileSync(path.join(dir, '我的笔记.txt'), '别删我')
    for (let i = 0; i < 5; i++) writeCrashReport({ dir, text: `#${i}`, now: new Date(1_700_000_000_000 + i * 1000), keep: 2 })
    expect(fs.existsSync(path.join(dir, '我的笔记.txt'))).toBe(true)
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.log'))).toHaveLength(2)
  })

  it('目录建不出来时返回 null，不抛（崩溃路径里再抛会让原始错误消失）', () => {
    const root = tmpDir()
    fs.writeFileSync(path.join(root, 'a.txt'), 'x') // a.txt 是文件，它下面建不了目录
    const bad = path.join(root, 'a.txt', 'sub')
    expect(writeCrashReport({ dir: bad, text: 'hi' })).toBeNull()
  })

  it('rotateReports / listCrashReports 对不存在的目录返回空而不是抛', () => {
    const missing = path.join(tmpDir(), 'nope')
    expect(() => rotateReports({ dir: missing })).not.toThrow()
    expect(listCrashReports({ dir: missing })).toEqual([])
  })

  it('listCrashReports 按时间倒序（新的在前）', () => {
    const dir = tmpDir()
    writeCrashReport({ dir, text: 'old', now: new Date(1_700_000_000_000) })
    writeCrashReport({ dir, text: 'new', now: new Date(1_700_000_000_000 + 60_000) })
    const list = listCrashReports({ dir })
    expect(list).toHaveLength(2)
    expect(fs.readFileSync(path.join(dir, list[0].file), 'utf8')).toBe('new')
    // 这里原来比的是 `list[0].mtime > list[1].mtime` —— 在真机上必红：连写两份报告
    // statSync 回来的 mtimeMs 是**同一个数**（分辨率 1ms，实测 1791121889676.373 两份），
    // 于是一条正确的实现也过不了、只能看机器脸色。契约是"写入早的排在后面"，
    // 用文件名里那个定宽时刻来钉才测得准（见 crashGuard.reportSortKey）。
    expect(list.map((x) => x.file)).toEqual([
      '2023-11-14T22-14-20-000Z.log',
      '2023-11-14T22-13-20-000Z.log'
    ])
  })

  it('⚠️ 同一毫秒里的两份报告：顺序按写入先后，不按 mtime', () => {
    // "启动即崩"会在一毫秒里连写几份，而这些文件的 mtimeMs 全相等（见上一条）。
    // 只按 mtime 排的话比较键全相等，顺序退回 readdir 原序 —— 和写入先后无关，
    // 于是"新的在前"在真机上不成立，`rotateReports` 更可能把**最新那份**删掉，
    // 而那正是最需要留住的一份。文件名里的序号就是为这个场合加的。
    const dir = tmpDir()
    const at = new Date('2026-10-04T08:00:00.000Z')
    writeCrashReport({ dir, text: '先', now: at })
    writeCrashReport({ dir, text: '后', now: at })
    const list = listCrashReports({ dir })
    expect(list.map((x) => fs.readFileSync(path.join(dir, x.file), 'utf8'))).toEqual(['后', '先'])
  })
})

describe('registerCrashGuard：事件接线', () => {
  let listeners
  let app
  let dialog
  let processOn

  beforeEach(() => {
    listeners = new Map()
    // 不碰真的 process：直接收下注册的处理器，想触发哪个自己调
    processOn = vi.spyOn(process, 'on').mockImplementation((name, fn) => {
      if (!listeners.has(name)) listeners.set(name, [])
      listeners.get(name).push(fn)
      return process
    })
    const appListeners = new Map()
    app = {
      getVersion: () => '1.1.0',
      isPackaged: true,
      exit: vi.fn(),
      on: (name, fn) => {
        if (!appListeners.has(name)) appListeners.set(name, [])
        appListeners.get(name).push(fn)
        return app
      },
      _emit: (name, ...args) => (appListeners.get(name) || []).forEach((fn) => fn(...args))
    }
    dialog = { showMessageBoxSync: vi.fn(() => 0) }
  })
  afterEach(() => {
    processOn.mockRestore()
  })

  function install(userData, opts = {}) {
    registerCrashGuard({ app, dialog, userDataDir: () => userData, log: { error: () => {} }, ...opts })
  }

  it('uncaughtException：写报告 → 弹框 → 退出码 1', () => {
    const userData = tmpDir()
    install(userData)
    listeners.get('uncaughtException')[0](new Error('主进程炸了'))

    const files = fs.readdirSync(crashReportsDir(userData))
    expect(files).toHaveLength(1)
    const text = fs.readFileSync(path.join(crashReportsDir(userData), files[0]), 'utf8')
    expect(text).toContain('uncaughtException')
    expect(text).toContain('主进程炸了')
    expect(dialog.showMessageBoxSync).toHaveBeenCalledTimes(1)
    expect(app.exit).toHaveBeenCalledWith(1)
  })

  it('unhandledRejection：只记报告，不弹框、不退出', () => {
    const userData = tmpDir()
    install(userData)
    listeners.get('unhandledRejection')[0](new Error('一个 promise 挂了'))

    expect(fs.readdirSync(crashReportsDir(userData))).toHaveLength(1)
    expect(dialog.showMessageBoxSync).not.toHaveBeenCalled()
    expect(app.exit).not.toHaveBeenCalled()
  })

  it('渲染进程崩溃：clean-exit / killed / launch-failed 不算崩溃', () => {
    const userData = tmpDir()
    install(userData)
    for (const reason of ['clean-exit', 'killed', 'launch-failed']) {
      app._emit('render-process-gone', {}, {}, { reason, exitCode: 0 })
    }
    expect(fs.existsSync(crashReportsDir(userData))).toBe(false)
    expect(dialog.showMessageBoxSync).not.toHaveBeenCalled()
  })

  it('渲染进程真的崩了：写报告，选「重新加载」才 reload', () => {
    const userData = tmpDir()
    install(userData)
    const contents = { reload: vi.fn(), isDestroyed: () => false }

    dialog.showMessageBoxSync.mockReturnValue(1) // 暂不处理
    app._emit('render-process-gone', {}, contents, { reason: 'crashed', exitCode: 133 })
    expect(contents.reload).not.toHaveBeenCalled()
    expect(fs.readdirSync(crashReportsDir(userData))).toHaveLength(1)

    dialog.showMessageBoxSync.mockReturnValue(0) // 重新加载
    app._emit('render-process-gone', {}, contents, { reason: 'oom', exitCode: 5 })
    expect(contents.reload).toHaveBeenCalledTimes(1)
    expect(fs.readdirSync(crashReportsDir(userData))).toHaveLength(2)
  })

  it('渲染进程已销毁时不去 reload（会抛）', () => {
    const userData = tmpDir()
    install(userData)
    const contents = { reload: vi.fn(), isDestroyed: () => true }
    dialog.showMessageBoxSync.mockReturnValue(0)
    expect(() => app._emit('render-process-gone', {}, contents, { reason: 'crashed' })).not.toThrow()
    expect(contents.reload).not.toHaveBeenCalled()
  })

  it('child-process-gone 记报告但不打扰用户', () => {
    const userData = tmpDir()
    install(userData)
    app._emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed', exitCode: 1 })
    expect(fs.readdirSync(crashReportsDir(userData))).toHaveLength(1)
    expect(dialog.showMessageBoxSync).not.toHaveBeenCalled()
  })

  it('弹框自己抛错也仍然要退出（不能在崩溃路径里卡住进程）', () => {
    const userData = tmpDir()
    install(userData)
    dialog.showMessageBoxSync.mockImplementation(() => { throw new Error('没有显示器') })
    expect(() => listeners.get('uncaughtException')[0](new Error('炸'))).not.toThrow()
    expect(app.exit).toHaveBeenCalledWith(1)
  })
})
