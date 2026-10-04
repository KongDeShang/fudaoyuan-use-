import { describe, it, expect, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { buildDiagnosticsReport, summarizeDir, diagnosticsFileName, tailLines, dirSize } from '../src/main/diagnostics.js'

/**
 * 诊断报告的正文与目录统计。
 *
 * 这份文件是要**发给别人**看的，所以有一条硬要求：只出现计数与环境，
 * 不出现任何学生数据正文。它跑在用户的机器上、读的是用户的数据目录，
 * 一旦把记录内容带进去，就是一次由"帮我们查问题"引发的数据外泄。
 * 下面把这条写成断言。
 */

const tmpDirs = []
function tmpDir(label = 'diag') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `edu-${label}-`))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

describe('buildDiagnosticsReport：结构完整', () => {
  const mainInfo = {
    runtime: {
      version: '1.1.0', isPackaged: true, electron: '44.0.0', node: '22.1.0', chrome: '140.0.0',
      platform: 'win32', arch: 'x64', locale: 'zh-CN', uptimeSec: 600, rssBytes: 300 * 1024 * 1024
    },
    paths: { 数据目录: 'C:\\Users\\x\\AppData\\Roaming\\edu', 模型目录: 'C:\\...\\models' },
    usage: { totalBytes: 3 * 1024 * 1024, entries: [{ name: 'IndexedDB', dir: true, bytes: 3 * 1024 * 1024 }] },
    models: [{ name: 'qwen2.5-1.5b-q4.gguf', bytes: 1_100_000_000 }],
    crashes: [{ file: 'a.log', size: 1024, tail: '时间：…\n类型：uncaughtException' }]
  }
  const rendererInfo = {
    version: '1.1.0',
    route: '/students',
    storage: 'IndexedDB：已就绪',
    counts: { 学生档案: 240 },
    errors: [{ time: '2026-10-04T07:00:00.000Z', source: 'vue', message: '某个组件炸了', stack: 'at A\nat B' }]
  }

  it('各段都在，且带上了关键值', () => {
    const text = buildDiagnosticsReport({ mainInfo, rendererInfo, now: new Date('2026-10-04T08:00:00.000Z') })
    for (const s of ['运行环境', '路径', '界面侧', '数据目录占用', '本地模型文件', '崩溃报告', '界面运行期错误']) {
      expect(text, `缺少「${s}」段`).toContain(`━━━━ ${s} ━━━━`)
    }
    expect(text).toContain('1.1.0')
    expect(text).toContain('（打包版）')
    expect(text).toContain('10 分钟')
    expect(text).toContain('学生档案: 240')
    expect(text).toContain('qwen2.5-1.5b-q4.gguf')
    expect(text).toContain('某个组件炸了')
    expect(text).toContain('at A')
    expect(text).toContain('（报告结束）')
  })

  it('首行就写明"不含学生数据正文"（用户得敢发出去）', () => {
    const text = buildDiagnosticsReport({ mainInfo, rendererInfo })
    expect(text.split('\n')[0]).toContain('诊断信息')
    expect(text).toContain('不含任何学生数据的正文')
  })

  it('数据目录占用按体积从大到小排（一眼看出谁占地方）', () => {
    const usage = {
      totalBytes: 100,
      entries: [
        { name: '小', dir: true, bytes: 10 },
        { name: '大', dir: true, bytes: 90 },
        { name: '中', dir: false, bytes: 50 }
      ]
    }
    const text = buildDiagnosticsReport({ mainInfo: { ...mainInfo, usage } })
    expect(text.indexOf('大')).toBeLessThan(text.indexOf('中'))
    expect(text.indexOf('中')).toBeLessThan(text.indexOf('小'))
  })

  it('没有崩溃 / 没有错误时说清楚"这是好事"，不写空段', () => {
    const text = buildDiagnosticsReport({ mainInfo: { ...mainInfo, crashes: [] }, rendererInfo: { errors: [] } })
    expect(text).toContain('没有崩溃报告')
    expect(text).toContain('没有记录到运行期错误')
  })

  it('两个 section 都缺也不炸（一启动就导出诊断的场景）', () => {
    const text = buildDiagnosticsReport({})
    expect(text).toContain('诊断信息')
    expect(text).toContain('（未采集）')
    expect(text).toContain('（userData/models 下没有文件）')
  })
})

describe('summarizeDir / dirSize：只统计，不读内容', () => {
  it('统计直接子项与总体积，目录与文件分开标', () => {
    const dir = tmpDir()
    fs.mkdirSync(path.join(dir, 'sub'))
    fs.writeFileSync(path.join(dir, 'sub', 'a.bin'), Buffer.alloc(100))
    fs.writeFileSync(path.join(dir, 'b.bin'), Buffer.alloc(50))

    const out = summarizeDir(dir)
    expect(out.totalBytes).toBe(150)
    const sub = out.entries.find((e) => e.name === 'sub')
    const b = out.entries.find((e) => e.name === 'b.bin')
    expect(sub).toMatchObject({ dir: true, bytes: 100 })
    expect(b).toMatchObject({ dir: false, bytes: 50 })
  })

  it('skip 里的名字不统计（诊断目录自己不该出现在自己的统计里）', () => {
    const dir = tmpDir()
    fs.writeFileSync(path.join(dir, 'keep.bin'), Buffer.alloc(10))
    fs.writeFileSync(path.join(dir, 'diagnostics'), Buffer.alloc(999))
    const out = summarizeDir(dir, { skip: ['diagnostics'] })
    expect(out.entries.map((e) => e.name)).toEqual(['keep.bin'])
    expect(out.totalBytes).toBe(10)
  })

  it('不存在的目录返回空结构而不是抛', () => {
    expect(summarizeDir(path.join(tmpDir(), 'nope'))).toEqual({ totalBytes: 0, entries: [] })
    expect(dirSize(path.join(tmpDir(), 'nope'), fs, path, 3)).toBe(0)
  })

  it('超深目录不会无限递归（maxDepth 封顶）', () => {
    const dir = tmpDir()
    let cur = dir
    for (let i = 0; i < 8; i++) {
      cur = path.join(cur, `d${i}`)
      fs.mkdirSync(cur)
    }
    fs.writeFileSync(path.join(cur, 'deep.bin'), Buffer.alloc(64))
    expect(dirSize(dir, fs, path, 3)).toBe(0) // 第 8 层在 3 层封顶之外
    expect(dirSize(dir, fs, path, 20)).toBe(64)
  })
})

describe('diagnosticsFileName / tailLines', () => {
  it('文件名可排序、无冒号（Windows 文件名不能有冒号）', () => {
    const name = diagnosticsFileName(new Date('2026-10-04T08:09:10.011Z'))
    expect(name).toBe('diagnostics-2026-10-04T08-09-10-011Z.txt')
    expect(name).not.toContain(':')
  })

  it('tailLines 取末尾 n 行（整份报告贴进来会太长）', () => {
    expect(tailLines('a\nb\nc\nd', 2)).toBe('c\nd')
    expect(tailLines('只有一行', 5)).toBe('只有一行')
    expect(tailLines('a\r\nb\r\nc', 1)).toBe('c')
  })
})
