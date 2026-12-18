import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, resolve, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 相对导入必须真的指得到一个文件。
 *
 * 这条守卫是批次六花钱买来的：`views/ModelHub.vue` 原样复制成
 * `components/model/ModelPanel.vue`（视图搬到组件目录，深了一层），
 * 里面的 `from '../utils/llmClient'` 于是指到了 `components/utils/llmClient` ——
 * **不存在**。而它在那一刻全绿：
 *   · eslint 不看模块能不能解析（这是打包器的事）；
 *   · vitest 根本没加载这个文件（node 环境没有 DOM，`.vue` 一律按源码读文本断言）；
 *   · `npm run dev` 也能起来 —— 那个文件属于懒加载的路由 chunk，没点进那一页就不解析。
 * 只有 `npm run build` 会炸，报的还是 `UNRESOLVED_IMPORT`（不是"文件不存在"）。
 *
 * 搬迁、改名、复制组件是这类错误的常见来源，而"深了一层/浅了一层"这种错
 * 靠读 diff 几乎看不出来（两边看着都像对的）。所以这里把 83 个 `.vue` 里的
 * 每一条相对导入都解一遍路径。
 */

const HERE = dirname(fileURLToPath(import.meta.url))
const RENDERER = resolve(HERE, '../src/renderer/src')

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (name.endsWith('.vue')) out.push(full)
  }
  return out
}

/** 打包器那套解析顺序（够这里用）：原样、补扩展名、当目录找 index */
const EXTS = ['', '.js', '.mjs', '.json', '.vue', '.css']
const INDEXES = ['index.js', 'index.vue', 'index.mjs']
function resolves(from, spec) {
  const base = resolve(dirname(from), spec)
  for (const e of EXTS) if (existsSync(base + e)) return true
  for (const i of INDEXES) if (existsSync(join(base, i))) return true
  return false
}

const FILES = walk(RENDERER)

describe('相对导入都能解析到文件', () => {
  it('扫到的 .vue 数量正常（少了说明 walk 没走对目录，断言会变成空转）', () => {
    expect(FILES.length).toBeGreaterThan(60)
  })

  it('每一条 ./ 或 ../ 的导入都指得到一个真实文件', () => {
    const bad = []
    for (const file of FILES) {
      const lines = readFileSync(file, 'utf8').split(/\r?\n/)
      lines.forEach((line, i) => {
        // 只看 import/export ... from '…' 与裸 import '…'；动态 import('…') 也一并管上
        for (const m of line.matchAll(/(?:from|import)\s*\(?\s*'(\.\.?\/[^']*)'/g)) {
          const spec = m[1]
          if (spec.includes('?')) continue          // ?raw / ?url 这类交给打包器
          if (!resolves(file, spec)) {
            bad.push(`${relative(RENDERER, file).split('\\').join('/')}:${i + 1} → ${spec}`)
          }
        }
      })
    }
    expect(bad, `这些相对导入指不到文件：\n${bad.join('\n')}`).toEqual([])
    // 扫描整棵渲染层目录只做文件存在性判断；全量并发运行时机器负载高，避免 5s 默认超时误报。
  }, 20_000)
})
