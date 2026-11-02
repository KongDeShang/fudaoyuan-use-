import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * O-7 · 双产品边界回归门禁（静态）。
 *
 * 辅导员端与班委端是同一仓库的两条路，不是靠 `if (isCadre)` / `__APP_EDITION__` /
 * 产品名硬编码在共享业务页里临时分叉出来的。这条门禁遍历 views + components，
 * 除「外壳 / 启动流程 / 设置页 / 布局」这几个显式允许的层次外，任何一处新增
 * isCadre、__APP_EDITION__ 或产品名字符串比较都会立刻红。
 *
 * 允许名单是刻意的：AGENTS.md 允许产品差异只出现在外壳、配置与班委协作模块里，
 * 启动页按角色换称呼（同学/老师）、设置页按角色隐藏授权卡，都属于这一层。
 */

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/renderer/src')
const read = p => readFileSync(p, 'utf8')

/** 显式允许做 edition 适配的外壳/启动/设置/布局文件（相对 src/renderer/src）。 */
const EDITION_AWARE = new Set([
  'views/Settings.vue',
  'components/layout/WorkspaceScope.vue',
  'components/startup/StartupGate.vue',
  'components/startup/Onboarding.vue',
  'components/startup/BootSplash.vue',
  'components/startup/LockScreen.vue',
  'components/settings/SettingsProfilePane.vue',
  'components/settings/SettingsAboutPane.vue'
])

/**
 * G-7：utils 里允许持有 edition 语义的 adapter/流程文件——它们是「能力收口层」，
 * 业务 utils 一律不得散写 isCadre / __APP_EDITION__。
 */
const UTILS_EDITION_AWARE = new Set([
  'utils/workspaceContext.js',  // 单班能力 adapter（页面从这里取 capability，不在页面里判断）
  'utils/startupFlow.js'        // 启动流程按角色选下一站（外壳层）
])

function walkVue(dir, base, out) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    const rel = path.relative(base, full).split(path.sep).join('/')
    if (statSync(full).isDirectory()) walkVue(full, base, out)
    else if (name.endsWith('.vue')) out.push(rel)
  }
}

function walkJs(dir, base, out) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    const rel = path.relative(base, full).split(path.sep).join('/')
    if (statSync(full).isDirectory()) walkJs(full, base, out)
    else if (name.endsWith('.js')) out.push(rel)
  }
}

const files = []
walkVue(path.join(SRC, 'views'), SRC, files)
walkVue(path.join(SRC, 'components'), SRC, files)
const business = files.filter(f => !EDITION_AWARE.has(f))

const utilFiles = []
walkJs(path.join(SRC, 'utils'), SRC, utilFiles)
const businessUtils = utilFiles.filter(f => !UTILS_EDITION_AWARE.has(f))

describe('O-7 双产品边界：共享业务页产品中立', () => {
  it('共享业务视图/组件不出现 isCadre 散写判断', () => {
    for (const f of business) {
      expect(read(path.join(SRC, f)), `${f} 散写了 isCadre 判断`).not.toContain('isCadre')
    }
  })

  it('共享业务视图/组件不出现 __APP_EDITION__ 散写判断', () => {
    for (const f of business) {
      expect(read(path.join(SRC, f)), `${f} 散写了 __APP_EDITION__`).not.toContain('__APP_EDITION__')
    }
  })

  it('共享业务页不做产品名字符串比较（不靠名字分叉）', () => {
    for (const f of business) {
      const src = read(path.join(SRC, f))
      for (const name of ['班干部工作平台', '辅导员工作平台']) {
        expect(src, `${f} 用产品名「${name}」做判断`).not.toMatch(new RegExp(`===\\s*['"\`]${name}['"\`]`))
      }
      expect(src, `${f} 用 productName 比较`).not.toContain('productName ===')
    }
  })

  it('G-7：业务 utils 不散写 isCadre / __APP_EDITION__（adapter 白名单除外）', () => {
    for (const f of businessUtils) {
      // 注释里提到不算散写（评审笔记常引用这两个词），只看代码行。
      const src = read(path.join(SRC, f))
        .split('\n')
        .filter(line => !/^\s*(\/\/|\*)/.test(line))
        .join('\n')
      expect(src, `${f} 散写了 isCadre 判断`).not.toContain('isCadre')
      expect(src, `${f} 散写了 __APP_EDITION__`).not.toContain('__APP_EDITION__')
    }
  })
})
