import { describe, it, expect } from 'vitest'
import {
  PACKAGE_SCHEMA_VERSION, MAX_LOGS_IN_PACKAGE,
  packageFileName, stampFor, safeSettingValue, summarizeSettings,
  buildPackageEntries, buildDiagnosticPackage
} from '../src/main/diagnosticPackage.js'
import { readZip } from '../src/main/zip.js'

/**
 * 诊断包（批次四 · 4C）。
 *
 * 重点不在"文件生成了没有"，而在**包里到底装了什么**：这份 zip 是要用户
 * 主动发给别人的，最后两组用例专门拿最难看的输入去冲它。
 */

const NOW = new Date(2026, 9, 4, 12, 0, 0) // 本地 2026-10-04 12:00:00

const baseOpts = (over = {}) => ({
  now: NOW,
  version: '1.1.0',
  appInfo: { tierLabel: '标准版', activated: false, isPackaged: true, electron: '44.0.0', node: '22.0.0', chrome: '140.0.0', platform: 'win32', arch: 'x64', locale: 'zh-CN' },
  systemInfo: { 操作系统: 'Windows 11', CPU: 'i7-12700', 核心数: 12, 内存: '16.0 GB' },
  mainInfo: { runtime: { version: '1.1.0' }, paths: {}, crashes: [], models: [] },
  rendererInfo: { version: '1.1.0', route: '/logs', counts: { students: 512, scores: 5000 }, errors: [] },
  logs: [],
  settings: {},
  modelInfo: { 当前: 'qwen2.5-0.5b-instruct-q4_k_m.gguf' },
  ...over
})

describe('文件名', () => {
  it('诊断包_辅导员工作平台_v1.1.0_20261004_120000.zip', () => {
    expect(packageFileName({ version: '1.1.0', now: NOW })).toBe('诊断包_辅导员工作平台_v1.1.0_20261004_120000.zip')
  })

  it('版本号前面已经带 v 时不出现 vv', () => {
    expect(packageFileName({ version: 'v2.0.0', now: NOW })).toContain('_v2.0.0_')
  })

  it('时间戳补零（个位数月份/分钟不能写成 1 位）', () => {
    expect(stampFor(new Date(2026, 0, 5, 3, 4, 5))).toBe('20260105_030405')
  })
})

describe('设置摘要：逐项判断，拿不准的不导出', () => {
  it('普通字符串值留着，但过一遍兜底扫描', () => {
    expect(safeSettingValue('张三')).toBe('张三')
    expect(safeSettingValue('备份到 D:\\13812345678')).toBe('备份到 D:\\138****5678')
  })

  it('数组与对象只记"有几项"，不导出内容', () => {
    expect(safeSettingValue(['计科2101', '计科2102'])).toBe('[数组 2 项]')
    expect(safeSettingValue({ a: 1 })).toBe('[对象 1 键]')
  })

  it('授权/密钥类整个不导出，但要在"按设计未导出"里列出键名', () => {
    const s = summarizeSettings({ userName: '王老师', licenseKey: 'AAAA-BBBB', apiToken: 'xyz', backupDir: 'D:\\bak' })
    expect(s.配置项.userName).toBe('王老师')
    expect(s.配置项.backupDir).toBe('D:\\bak')
    expect(s.配置项).not.toHaveProperty('licenseKey')
    expect(s.配置项).not.toHaveProperty('apiToken')
    // 列出来是为了让用户读到一句"这几项按设计不导出"，而不是以为导出漏了
    expect(s.按设计未导出.sort()).toEqual(['apiToken', 'licenseKey'])
    expect(JSON.stringify(s)).not.toContain('AAAA-BBBB')
  })

  it('设置不是对象时不抛（界面传了个 null 也得能导出）', () => {
    expect(summarizeSettings(null).配置项).toEqual({})
    expect(summarizeSettings('坏了').配置项).toEqual({})
  })
})

describe('包内清单', () => {
  it('八个文件都在，名字固定', () => {
    const names = buildPackageEntries(baseOpts()).map(e => e.name)
    expect(names).toEqual([
      'README.txt', '诊断报告.txt', 'app-info.json', 'system-info.json',
      'operation-logs.json', 'error-logs.json', 'data-stats.json',
      'model-info.json', 'settings-summary.json'
    ])
  })

  it('每个 json 都能解析（写坏了的话收件人那边第一步就卡住）', () => {
    for (const e of buildPackageEntries(baseOpts())) {
      if (!e.name.endsWith('.json')) continue
      expect(() => JSON.parse(e.data), e.name).not.toThrow()
    }
  })

  it('app-info 里带上档位与运行时版本，README 里也复述一遍', () => {
    const entries = buildPackageEntries(baseOpts())
    const app = JSON.parse(entries.find(e => e.name === 'app-info.json').data)
    expect(app).toMatchObject({ 应用版本: '1.1.0', 档位: '标准版', 包内格式版本: PACKAGE_SCHEMA_VERSION })
    const readme = entries.find(e => e.name === 'README.txt').data
    expect(readme).toContain('标准版')
  })

  it('data-stats 只有条数，没有任何一条记录', () => {
    const stats = JSON.parse(buildPackageEntries(baseOpts()).find(e => e.name === 'data-stats.json').data)
    expect(stats.条数.students).toBe(512)
    expect(JSON.stringify(stats)).toContain('只有条数')
  })

  it('日志超过上限时只取前 N 条，但如实说明总数', () => {
    const many = Array.from({ length: MAX_LOGS_IN_PACKAGE + 30 }, (_, i) => ({ id: String(i), action: '添加', module: '成绩管理', target: 'x' }))
    const out = JSON.parse(buildPackageEntries(baseOpts({ logs: many })).find(e => e.name === 'operation-logs.json').data)
    expect(out.总条数).toBe(MAX_LOGS_IN_PACKAGE + 30)
    expect(out.本次导出).toHaveLength(MAX_LOGS_IN_PACKAGE)
  })
})

describe('README 要把"没有什么"讲清楚', () => {
  const readme = buildPackageEntries(baseOpts()).find(e => e.name === 'README.txt').data

  it('写明不含学生具体数据、谈话/心理记录正文、政策文件、授权码', () => {
    expect(readme).toContain('学生姓名、学号、身份证号、电话、成绩、处分')
    expect(readme).toContain('谈话记录、心理记录、家庭情况')
    expect(readme).toContain('政策文件内容')
    expect(readme).toContain('授权码 / 密钥 / 口令')
  })

  it('写明日志里的姓名/学号/电话/身份证号已打码，并给出示例', () => {
    expect(readme).toContain('张*三')
    expect(readme).toContain('2024****01')
  })

  it('没采集截图这件事要说明，否则看的人会以为导出残了', () => {
    expect(readme).toContain('未自动采集界面截图')
  })
})

describe('整包：拿最坏情况的输入去打', () => {
  const worst = baseOpts({
    logs: [{
      id: 'l1', timestamp: '2026-10-04T04:00:00.000Z', actor: '本机用户',
      module: '成绩管理', action: '编辑', target: '张三', person: true, source: 'manual',
      detail: '成绩管理 · 张三',
      diff: [{ field: 'score', label: '成绩', old: 88, new: 92 }],
      before: { score: 88 }, after: { score: 92 },
      undo: { full: { studentName: '张三', idCard: '130102200001010011', phone: '13812345678' } }
    }],
    settings: { userName: '王老师', licenseKey: 'SECRET-CODE-1234', classes: ['计科2101'] },
    rendererInfo: {
      version: '1.1.0', route: '/scores', counts: { students: 512 },
      errors: [{ time: '2026-10-04T04:00:00.000Z', source: 'vue', message: '读取学号 2024010001 失败', stack: 'at foo (file:///C:/x.js:1:1)', where: 'C:/x.js:1' }]
    }
  })

  it('学生姓名、学号、身份证、电话、成绩、授权码，一个都不出现在包里', () => {
    const { buffer } = buildDiagnosticPackage(worst)
    const all = readZip(buffer).map(e => e.data.toString('utf8')).join('\n')
    for (const leak of ['张三', '130102200001010011', '13812345678', 'SECRET-CODE-1234', '2024010001', '88', '92']) {
      expect(all).not.toContain(leak)
    }
  })

  it('但诊断要的东西还在：模块、动作、字段名、条数、报错消息', () => {
    const { buffer } = buildDiagnosticPackage(worst)
    const all = readZip(buffer).map(e => e.data.toString('utf8')).join('\n')
    expect(all).toContain('成绩管理')
    expect(all).toContain('成绩')
    expect(all).toContain('512')
    expect(all).toContain('读取学号')
    // 报错消息里的学号被打码，而不是整条丢掉
    expect(all).toContain('2024****01')
  })

  it('打出来的是真 zip，且文件名与包内容对得上', () => {
    const { buffer, fileName, entries } = buildDiagnosticPackage(worst)
    expect(fileName).toMatch(/^诊断包_辅导员工作平台_v1\.1\.0_\d{8}_\d{6}\.zip$/)
    const back = readZip(buffer)
    expect(back.map(e => e.name)).toEqual(entries.map(e => e.name))
  })

  it('同一时刻 + 同一输入 → 逐字节相同（可复现，便于比对两次导出差在哪）', () => {
    const a = buildDiagnosticPackage(worst).buffer
    const b = buildDiagnosticPackage(worst).buffer
    expect(a.equals(b)).toBe(true)
  })

  it('界面侧什么都不知道（rendererInfo 是 null）时也能导出', () => {
    const { buffer } = buildDiagnosticPackage(baseOpts({ rendererInfo: null, logs: null, settings: null }))
    expect(readZip(buffer).length).toBe(9)
  })
})

describe('反馈的备选通道：同一个包 + 反馈.txt + 截图/', () => {
  // 1×1 透明 png
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='
  const withFeedback = baseOpts({
    feedback: { text: '点保存没反应\n\n【问题描述】\n点保存没反应', screenshots: [PNG, PNG] }
  })

  it('文件名换成「反馈包」—— 两种包同时在手里时得分得清', () => {
    expect(buildDiagnosticPackage(withFeedback).fileName).toMatch(/^反馈包_辅导员工作平台_v1\.1\.0_/)
    expect(buildDiagnosticPackage(baseOpts()).fileName).toMatch(/^诊断包_/)
  })

  it('反馈.txt 与 截图/01.png、截图/02.png 都在包里，png 能解回来', () => {
    const back = readZip(buildDiagnosticPackage(withFeedback).buffer)
    const names = back.map(e => e.name)
    expect(names).toContain('反馈.txt')
    expect(names).toContain('截图/01.png')
    expect(names).toContain('截图/02.png')
    // 真的是一张 png（头 8 字节是 PNG 的魔数）
    const png = back.find(e => e.name === '截图/01.png')
    expect(png.data.slice(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  })

  it('反馈正文原样保留（用户敲的字是证词，不在这里替他改）', () => {
    const back = readZip(buildDiagnosticPackage(withFeedback).buffer)
    const txt = back.find(e => e.name === '反馈.txt').data.toString('utf8')
    expect(txt).toContain('点保存没反应')
    expect(txt).toContain('以下为用户填写的反馈内容')
  })

  it('坏掉的截图画不出文件，但要在 反馈.txt 里说明少的是第几张', () => {
    const back = readZip(buildDiagnosticPackage(baseOpts({
      feedback: { text: '正文', screenshots: ['data:image/png;base64,', '不是图片', PNG] }
    })).buffer)
    const names = back.map(e => e.name)
    expect(names).not.toContain('截图/01.png')
    expect(names).not.toContain('截图/02.png')
    // 第三张（索引 2）是好的，编号按**原顺序**给 → 仍然是 03，
    // 这样"第 1、2 张没写进去"那句话才对得上
    expect(names).toContain('截图/03.png')
    expect(back.find(e => e.name === '反馈.txt').data.toString('utf8')).toContain('第 1、2 张')
  })

  it('README 里会列出反馈与截图，并说明反馈正文是人写的', () => {
    const back = readZip(buildDiagnosticPackage(withFeedback).buffer)
    const readme = back.find(e => e.name === 'README.txt').data.toString('utf8')
    expect(readme).toContain('反馈.txt')
    expect(readme).toContain('2 张截图')
    expect(readme).toContain('由使用者手写')
  })

  it('不带反馈时 README 仍然说清"没有截图不是导出失败"', () => {
    const back = readZip(buildDiagnosticPackage(baseOpts()).buffer)
    const readme = back.find(e => e.name === 'README.txt').data.toString('utf8')
    expect(readme).toContain('未自动采集界面截图')
  })

  it('取消勾选「附带诊断信息」→ 包里真的只剩反馈与截图（勾选框不是装饰）', () => {
    const back = readZip(buildDiagnosticPackage(baseOpts({
      feedback: { text: '只想说句话', screenshots: [PNG], includeDiagnostics: false },
      logs: [{ id: 'l1', action: '添加', module: '成绩管理' }],
      settings: { userName: '王老师' }
    })).buffer)
    expect(back.map(e => e.name).sort()).toEqual(['截图/01.png', '反馈.txt'].sort())
    const all = back.map(e => e.data.toString('utf8')).join('\n')
    expect(all).not.toContain('成绩管理')   // 日志没进去
    expect(all).not.toContain('王老师')     // 设置没进去
  })

  it('默认（没写 includeDiagnostics）＝ 带诊断信息', () => {
    const names = readZip(buildDiagnosticPackage(withFeedback).buffer).map(e => e.name)
    expect(names).toContain('诊断报告.txt')
    expect(names).toContain('operation-logs.json')
  })
})
