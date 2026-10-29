import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

/**
 * 设计令牌的两条底线（缺陷清单第 8 条：深色模式下的幽灵令牌）。
 *
 * 改前的错：全仓有 14 个自定义属性**被用了却从没定义过** —— --line-soft（30 处）、
 * --accent-ink（9）、--accent-soft2、--accent-soft-border、--fill-1、--fill-2、
 * --line-3、--border、--border-color、--radius、--bg-mute、--ok-ink、--shadow-sm、
 * --text-4。它们的写法一律是内联兜底：
 *
 *     border: 1px solid var(--line-soft, #f0efec);
 *
 * 浅色下兜底的颜色看着没问题（那也是它一直没被发现的原因），**深色下就露出
 * 浅色边框、浅色底** —— 因为兜底值是照着浅色写的，而令牌本身不存在、也就
 * 永远不会跟着主题变。兜底值自己还漂移成三套（#f0efec / #f0efeb / #ecebe7）。
 * 其中 --border-color 连兜底都没有：那两条 border 声明在"计算值阶段无效"，
 * 于是那两块元素**根本没有边框**，谁也没发现少了什么。
 *
 * 所以这里钉两条，都是为了拦"同类换个名字再来一次"：
 *   ① 渲染层里每一个 var(--x) 都必须解析得到（EP 自己的 --el-* 除外）；
 *   ② 配色族的令牌必须在 :root.dark 里**自己**给一个值 —— 光有浅色那一份，
 *      就是幽灵令牌的深层形态。
 *
 * 行为那一半（深色下界面的边框到底是不是浅色的）由真实渲染层探针在打包产物上
 * 量过计算样式（探针不入库）；单测这边只做静态的、能穷尽扫描的检查。
 */

const ROOT = path.resolve(__dirname, '..', '..')
const RENDERER = path.join(ROOT, 'src', 'renderer')

/** 注释要抹掉（抹成空白，保住行号）：注释里写 `var(--line-soft, …)` 是在**说明**
 *  那个坑，不是在用它。不剥的话断言就变成"注释里不许提这个词"了。 */
const blank = (m) => m.replace(/[^\n]/g, ' ')
const stripComments = (t) => t
  .replace(/\/\*[\s\S]*?\*\//g, blank)
  .replace(/<!--[\s\S]*?-->/g, blank)
  .replace(/^[ \t]*\/\/.*$/gm, blank)
  .replace(/^[ \t]*\*.*$/gm, blank)

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const st = fs.statSync(full)
    if (st.isDirectory()) walk(full, out)
    else if (/\.(css|vue|js|mjs|html)$/.test(name)) out.push(full)
  }
  return out
}

const FILES = walk(RENDERER).map((f) => ({
  rel: path.relative(ROOT, f).split(path.sep).join('/'),
  text: stripComments(fs.readFileSync(f, 'utf8'))
}))

/** 收集：哪里定义了 --x，哪里用了 var(--x) */
function collect() {
  const defined = new Map()   // name -> [位置]
  const used = new Map()      // name -> [{ 位置, 有兜底 }]
  for (const f of FILES) {
    f.text.split(/\r?\n/).forEach((line, i) => {
      const at = `${f.rel}:${i + 1}`
      // 定义：`--x:`（CSS 声明，或 JS 对象字面量里的 '--x':）
      for (const m of line.matchAll(/(^|[\s;{(,'"`])--([\w-]+)\s*:/g)) {
        if (!defined.has(m[2])) defined.set(m[2], [])
        defined.get(m[2]).push(at)
      }
      for (const m of line.matchAll(/var\(\s*--([\w-]+)(\s*,)?/g)) {
        if (!used.has(m[1])) used.set(m[1], [])
        used.get(m[1]).push({ at, hasFallback: !!m[2] })
      }
    })
  }
  return { defined, used }
}

const { defined, used } = collect()

describe('设计令牌：引用得到的东西必须真的存在', () => {
  it('渲染层里没有"幽灵令牌"（用了却从没定义，靠内联兜底活着）', () => {
    // --el-* 是 Element Plus 自己主题里定义的，不在我们这边
    const ghosts = [...used.keys()].filter((k) => !defined.has(k) && !/^el-/.test(k))
    const detail = ghosts.map((k) => `--${k}（${used.get(k).length} 处，例如 ${used.get(k)[0].at}）`)
    // 这条断言曾经会列出 14 个名字。带兜底的幽灵**看着能跑**，所以它比"少写了
    // 一个令牌"更值得拦：它把"没定义"这件事藏在了浅色兜底里，深色时才现形。
    expect(detail).toEqual([])
  })

  it('没有兜底的裸 var() 更不许出现（那是当场就失效的声明）', () => {
    const bare = []
    for (const [k, spots] of used) {
      if (/^el-/.test(k) || defined.has(k)) continue
      for (const s of spots) if (!s.hasFallback) bare.push(`--${k} @ ${s.at}`)
    }
    expect(bare).toEqual([])
  })
})

describe('设计令牌：拆出的组件不重新写死间距/字号/圆角（B-4）', () => {
  // 只钉"有对应 token 的硬编码"这几个已清扫的精确字面量——11px 字级、10px 间距
  // 这类没有 token 的少量遗留不在此列（避免为了凑令牌把视觉改坏）。
  const readRel = (p) => fs.readFileSync(path.join(RENDERER, 'src', p), 'utf8')

  it('ProfileTabPane / settingsDataSection 不再含可映射 token 的硬编码', () => {
    const pane = readRel('components/student/ProfileTabPane.vue')
    for (const lit of ['font-size: 12px;', 'font-size: 13px;', 'font-size: 16px;', 'padding: 12px;', 'gap: 8px;', 'gap: 12px;', 'border-radius: 10px;']) {
      expect(pane, `ProfileTabPane 里还有硬编码 ${lit}`).not.toContain(lit)
    }
    const section = readRel('utils/settingsDataSection.js')
    expect(section).not.toContain('font-size:')
    expect(section).not.toContain('padding:')
  })
})

describe('设计令牌：深色方案必须自己开口', () => {
  const css = stripComments(fs.readFileSync(path.join(RENDERER, 'src', 'styles', 'tokens.css'), 'utf8'))
  const darkBlock = (css.match(/:root\.dark\s*\{([\s\S]*?)\n\}/) || [])[1] || ''

  // 配色族：这些值在深色下**每一种都得换个说法**。清单是从 tokens.css 自己的
  // 结构来的（线三档 / 主色系 / 文字四级 / 表面 / 侧边栏），不是凭空列的。
  const COLOR_FAMILY = [
    'line', 'line-2', 'line-strong',
    'accent', 'accent-hover', 'accent-soft', 'accent-line', 'accent-ink',
    'bg', 'bg-sunken', 'card', 'card-2', 'surface-overlay',
    'text-1', 'text-2', 'text-3', 'text-mute',
    'sidebar-bg', 'sidebar-text', 'sidebar-text-2', 'sidebar-text-3',
    'success-ink', 'warn-ink', 'danger-ink', 'info-ink'
  ]

  it('tokens.css 里确实有这个 :root.dark 块（否则下面两条都是空过）', () => {
    expect(darkBlock.length).toBeGreaterThan(400)
  })

  it('深色块给配色族每一个令牌都写了值', () => {
    const missing = COLOR_FAMILY.filter((k) => !new RegExp('--' + k + '\\s*:').test(darkBlock))
    // 漏掉的那一个会**从 :root 继承浅色值** —— 与幽灵令牌一模一样的表现
    // （深色底上一条浅色边框），只是层次深了一层，更难看出来。
    expect(missing).toEqual([])
  })

  it('配色族的令牌确实被界面用到（防止清单变成自说自话）', () => {
    const unusedInFamily = COLOR_FAMILY.filter((k) => !used.has(k))
    expect(unusedInFamily).toEqual([])
  })
})
