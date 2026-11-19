import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * C-1 · 组件引用守卫（静态）。
 *
 * components/ 与 apps/cadre/ 下的每个 .vue 必须被真实引用，否则就是死代码：
 *   · 2026-11-02 全项目审计列出三处零引用组件（CadreConflictResolver 62 行、
 *     CadreHandoffCenter 87 行、SettingsDetailsPanel 131 行），它们的存在让
 *     "接收下发"这类未接线能力看起来像已实现，会误导下一个开发者与 AI 代理。
 *   · 本守卫把「零引用」变成门禁：新增组件未接线 → 红；确属刻意保留的进
 *     UNREFERENCED_ALLOWED 豁免清单（只减不增）。
 *
 * 引用判定：组件名（去 .vue 的文件名）出现在 src 源码、components.d.ts 或
 * auto-imports.d.ts 的任意文本里即算引用。unplugin 全局注册的组件会在
 * components.d.ts 里出现，因此不算漏报。
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SRC = path.join(ROOT, 'src/renderer/src')
const SCAN_DIRS = ['components', 'apps/cadre']

/** 刻意保留、允许零引用的组件（相对 src/renderer/src，只减不增）。 */
const UNREFERENCED_ALLOWED = new Set([
  // 暂无——删除三处死代码后当前应全量被引用。新增豁免必须在此注明原因。
])

function walkVue(dir, out) {
  if (!existsSync(dir)) return
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) walkVue(full, out)
    else if (name.endsWith('.vue')) out.push(path.relative(SRC, full).split(path.sep).join('/'))
  }
}

/** 收集全仓"引用面"文本：src 源码 + 两个全局组件声明文件。 */
function referenceCorpus() {
  const chunks = []
  for (const file of ['components.d.ts', 'auto-imports.d.ts']) {
    const p = path.join(ROOT, file)
    if (existsSync(p)) chunks.push(readFileSync(p, 'utf8'))
  }
  const stack = [SRC]
  while (stack.length) {
    const dir = stack.pop()
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name)
      if (statSync(full).isDirectory()) stack.push(full)
      else if (/\.(vue|js|ts|json)$/.test(name)) chunks.push(readFileSync(full, 'utf8'))
    }
  }
  return chunks
}

describe('组件引用守卫：components/ 与 apps/cadre/ 不得出现零引用死代码', () => {
  const files = []
  for (const d of SCAN_DIRS) walkVue(path.join(SRC, d), files)

  it('扫描面非空（目录结构变化时这里会先红，防止守卫静默失效）', () => {
    expect(files.length).toBeGreaterThan(30)
  })

  // 一次性读全集：200+ 文件各读一遍比逐组件 grep 快一个数量级。
  const corpus = referenceCorpus()

  for (const rel of files) {
    const name = path.basename(rel, '.vue')
    it(`${rel} 必须被引用（豁免清单只减不增）`, () => {
      const referenced = corpus.some((text) => text.includes(name))
      if (UNREFERENCED_ALLOWED.has(rel)) {
        expect(referenced).toBe(false) // 豁免条目若已被引用，应从清单移除（收敛）
        return
      }
      expect(referenced).toBe(true)
    })
  }
})
