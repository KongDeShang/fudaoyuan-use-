import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { FLOATING_SELECTOR, isFloatingLayer } from '../src/renderer/src/utils/floatingLayer.js'

/**
 * 「点自己家的浮层算不算点了外面」（审查 C7）。
 *
 * 学生档案抽屉没有遮罩，靠一个 document 级 pointerdown 判断"点在抽屉里没有"。
 * 白名单原先只有 `.el-overlay` / `.el-drawer`，而 Element Plus 的下拉菜单、
 * 日期面板都是 **teleport 到 body** 的 `.el-popper` —— 点「导出档案 → 导出
 * Markdown」，抽屉先一步关掉，菜单跟着消失。
 *
 * 这个环境里没有 DOM，所以 closest 用一个假的：它按"选择器里有没有我的类名"
 * 返回命中与否。这样测的是**选择器表**（也就是当初漏掉 el-popper 的地方），
 * 不是复述一遍 closest 的实现。
 */

/** 造一个有这些类名的元素；closest 支持逗号分隔的选择器 */
function fakeEl(...classes) {
  return {
    classes,
    closest(selector) {
      const wanted = String(selector).split(',').map(s => s.trim().replace(/^\./, ''))
      return classes.some(c => wanted.includes(c)) ? { matched: true } : null
    }
  }
}

describe('C7 isFloatingLayer —— 浮层里的元素不算"点了外面"', () => {
  it('下拉菜单 / 日期面板 / 气泡（.el-popper）都放行', () => {
    expect(isFloatingLayer(fakeEl('el-popper', 'el-dropdown__popper'))).toBeTruthy()
    expect(isFloatingLayer(fakeEl('el-popper', 'el-select__popper'))).toBeTruthy()
    expect(isFloatingLayer(fakeEl('el-popper', 'el-picker-panel'))).toBeTruthy()
  })

  it('对话框 / 抽屉 / 子抽屉（.el-overlay、.el-drawer）仍照旧放行', () => {
    expect(isFloatingLayer(fakeEl('el-overlay', 'el-dialog__wrapper'))).toBeTruthy()
    expect(isFloatingLayer(fakeEl('el-drawer'))).toBeTruthy()
  })

  it('抽屉外面真正的东西照旧判定为"外面"：导航项 / 普通按钮 / 空白处', () => {
    expect(isFloatingLayer(fakeEl('nav-item'))).toBeFalsy()
    expect(isFloatingLayer(fakeEl('el-button'))).toBeFalsy()
    expect(isFloatingLayer(fakeEl('el-message'))).toBeFalsy()   // 提示条不算浮层
    expect(isFloatingLayer(fakeEl())).toBeFalsy()
  })

  it('拿不到 closest 的目标（文本节点 / null）不炸，按"外面"处理', () => {
    expect(isFloatingLayer(null)).toBeFalsy()
    expect(isFloatingLayer(undefined)).toBeFalsy()
    expect(isFloatingLayer({ nodeType: 3 })).toBeFalsy()
  })

  it('选择器表里必须有 el-popper —— 这就是当初漏掉的那一项', () => {
    expect(FLOATING_SELECTOR).toContain('.el-popper')
    expect(FLOATING_SELECTOR).toContain('.el-overlay')
    expect(FLOATING_SELECTOR).toContain('.el-drawer')
  })
})

describe('C7 档案抽屉用的是这一份判断，而不是自己写一版白名单', () => {
  const src = readFileSync(
    new URL('../src/renderer/src/components/student/StudentProfileDrawer.vue', import.meta.url),
    'utf8'
  )

  it('引了 utils/floatingLayer 并在"点外面"那一处用它', () => {
    expect(src).toMatch(/import \{ isFloatingLayer \} from '\.\.\/\.\.\/utils\/floatingLayer'/)
    expect(src).toMatch(/if \(isFloatingLayer\(e\.target\)\) return/)
  })

  it('不再就地拼那几个类名（漏一个就又是一次"点导出关抽屉"）', () => {
    expect(src).not.toMatch(/closest\('\.el-overlay'\)/)
    expect(src).not.toMatch(/closest\('\.el-drawer'\)/)
  })
})
