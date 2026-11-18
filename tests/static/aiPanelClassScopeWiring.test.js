/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * AI 面板读侧单班作用域 —— 静态接线守卫（缺陷批 2 补漏，2026-11-18）。
 *
 * 为什么用源码断言而不是行为断言：这条边界只在「班委端 + 库里存在跨班存量数据」
 * 这一组合下才可见，行为测试要么需要挂载整个面板并跑 cadre 构建，要么测不到
 * 「面板到底把哪个 store 传下去了」。这里钉的是**数据边界**（谁读数据），
 * 不是文案、样式或模板结构。
 *
 * 行为那一半在 tests/aiCadreScope.test.js（需要 EDU_APP_EDITION=cadre 构建），
 * 纯函数口径在 tests/studentRefs.test.js 与 tests/proactiveSuggest.test.js。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/renderer/src')
const PANEL = readFileSync(path.join(SRC, 'components/ai/AiChatPanel.vue'), 'utf8')
/** 去掉注释再断言：反例语句写在注释里是好事，不该把用例误报成红。 */
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')
const PANEL_CODE = code(PANEL)

describe('AI 面板读侧单班作用域（班委端不读跨班数据）', () => {
  it('面板用统一入口生成读侧作用域 store', () => {
    expect(PANEL_CODE).toContain("from '../../ai-core/classScope'")
    expect(PANEL_CODE).toContain('resolveClassScope')
    expect(PANEL_CODE).toContain('scopedStoreForAi')
    expect(PANEL_CODE).toContain('const aiStore = computed(')
  })

  it('主动建议、智能问法与姓名索引都读作用域 store', () => {
    expect(PANEL_CODE).toContain('buildProactiveSuggestions(aiStore.value')
    expect(PANEL_CODE).toContain('{ store: aiStore.value, now: new Date() }')
    expect(PANEL_CODE).toContain('buildNameIndexFromRosters(aiStore.value.students')
  })

  it('不得回退成直读全量 store（缺陷批 2 的同一个洞）', () => {
    expect(PANEL_CODE).not.toContain('buildProactiveSuggestions(store,')
    expect(PANEL_CODE).not.toContain('buildNameIndex(store.studentNames')
    expect(PANEL_CODE).not.toContain('{ store, now: new Date() }')
  })
})
