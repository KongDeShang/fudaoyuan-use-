/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 用户可见文案禁词 —— 静态守卫（「最后一厘米」批次 1 · 术语人话化，2026-11-19）。
 *
 * 为什么用源码断言：这批改的全是**文案**，行为测试只能测到「有没有这句话」，
 * 测不到「实现层术语有没有漏回来」。禁词表小、稳定、不涉模板结构，
 * 属于 tests/static「无法行为化的不变量」。
 *
 * 口径（2026-11-03 计划批次 1）：
 * - AI 面板状态标签：「内置统计应答」→「快速问答（免模型）」；
 * - 模型页加速状态：主文案只说「已启用（更快）/ 未启用（较慢）」，
 *   参与推理的层数只进悬停诊断（`gpuStateDetail`），不再写「移入显存」；
 * - 帮助中心同步同一口径；
 * - 班委端冲突文案：「两台设备改了同一条」，不再用「未处理冲突」这类实现层说法。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/renderer/src')
const read = (p) => readFileSync(path.join(SRC, p), 'utf8')
/** 去掉注释再断言：禁词表管的是**用户可见文案**，注释里写反例是好事。 */
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')

describe('用户可见文案禁词（最后一厘米 · 批次 1）', () => {
  it('AI 面板状态标签说人话：快速问答（免模型）', () => {
    const runtime = code(read('ai/session/runtime.js'))
    expect(runtime).toContain('快速问答（免模型）')
    expect(runtime).not.toContain('内置统计应答')
  })

  it('模型页主文案只说更快/较慢，层数只进悬停诊断', () => {
    const panel = code(read('components/model/ModelPanel.vue'))
    expect(panel).toContain('AI 加速')
    expect(panel).toContain('已启用（更快）')
    expect(panel).toContain('未启用（较慢）')
    expect(panel).toContain('gpuStateDetail')
    expect(panel).not.toContain('移入显存')
    expect(panel).not.toContain('纯 CPU 推理')
  })

  it('帮助中心与模型页同一口径', () => {
    const help = code(read('content/help/scenarios.js'))
    expect(help).toContain('AI 加速')
    expect(help).not.toContain('移入显存')
  })

  it('班委端冲突文案：两台设备改了同一条，不再用实现层说法', () => {
    const ledger = code(read('apps/cadre/CollabConflictLedger.vue'))
    expect(ledger).toContain('两台设备改了同一条')
    const collab = code(read('apps/cadre/CadreCollab.vue'))
    expect(collab).not.toContain('也没有未处理冲突')
    expect(collab).toContain('两台设备改同一条')
  })

  it('首页动线文案（最后一厘米 · 批次 3）：最短路径提示 + 待办收尾', () => {
    const home = code(read('views/Home.vue'))
    expect(home).toContain('也可以直接在 AI 助手说一句话记录')
    expect(home).toContain('已完成')
    expect(home).toContain('今天的事都办完了')
  })
})
