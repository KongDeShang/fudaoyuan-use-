import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * 崩溃可观测性（第二梯队）：上次异常退出时，启动提示必须给「导出诊断包」的一键
 * 路径——无论有没有完整备份（有备份才多给恢复/留底入口）。minidump 收集必须保留
 * （本地 Crashpad，不上传）。
 */
const read = (p) => readFileSync(fileURLToPath(new URL('../../src/renderer/src/' + p, import.meta.url)), 'utf8')

describe('异常退出提示（StartupHealthPrompt）', () => {
  it('abnormalExit 即弹提示，不再要求 hasBackup', () => {
    const src = read('components/StartupHealthPrompt.vue')
    expect(src).toContain('h.abnormalExit')
    expect(src).not.toMatch(/abnormalExit\s*&&\s*h\.hasBackup/)
  })

  it('两种分支都有「导出诊断包」入口', () => {
    const src = read('components/StartupHealthPrompt.vue')
    const hits = (src.match(/导出诊断包/g) || []).length
    expect(hits).toBeGreaterThanOrEqual(2)
  })
})

describe('minidump 收集保留（主进程）', () => {
  it('crashReporter 本地落盘、不上传', () => {
    const src = readFileSync(fileURLToPath(new URL('../../src/main/index.js', import.meta.url)), 'utf8')
    expect(src).toContain('crashReporter.start')
    expect(src).toContain('uploadToServer: false')
  })

  it('异常退出标记链路仍在（startupHealth）', () => {
    const src = readFileSync(fileURLToPath(new URL('../../src/main/startupHealth.js', import.meta.url)), 'utf8')
    expect(src).toContain('wasAbnormalExit')
    expect(src).toContain('markRunning')
    expect(src).toContain('markCleanShutdown')
  })
})
