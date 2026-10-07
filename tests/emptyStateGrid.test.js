import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * 空态落在网格容器里时，必须横跨整行。
 *
 * 为什么值得一条测试：很多栏目页是「卡片网格」，而"一条记录都没有"的空态
 * 就写在这个网格里当替代品。空态自己没有宽度，于是它跟普通卡片一样只占
 * 一个格子 —— 屏幕上表现为空态缩在左上角、右边空一大片。这既不报错、
 * DOM 里也一切正常（元素存在、可见、文案正确），`verify` 结构上抓不到，
 * 只有把界面画出来看才发现（2026-10-06 目视复查 Alumni 时才发现，
 * 一查全仓库有 12 处：Alumni / Comp / Finance / Honor / Meeting / Org /
 * Party / Psych）。
 *
 * 修法放在 EmptyState 组件自己的样式里（`grid-column: 1 / -1`），不逐页补：
 * 非网格环境下这条属性对普通元素完全没有作用，所以组件里写一次就够，
 * 九个页面也不必各自维护一条。这条测试守的就是"别再被删掉"。
 */

const ROOT = fileURLToPath(new URL('../src/renderer/src/', import.meta.url))
const VOID = new Set(['br', 'img', 'input', 'hr', 'meta', 'link', 'source', 'area', 'col'])

function vueFiles (dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = `${dir}/${entry}`
    if (statSync(full).isDirectory()) vueFiles(full, out)
    else if (entry.endsWith('.vue')) out.push(full)
  }
  return out
}

/** 从 <style> 里挑出声明体含 display: grid 的规则，收集其类选择器 */
function gridClasses (src) {
  const style = /<style[^>]*>([\s\S]*?)<\/style>/.exec(src)
  if (!style) return new Set()
  const css = style[1].replace(/\/\*[\s\S]*?\*\//g, '')
  const out = new Set()
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/display:\s*grid/.test(rule[2])) continue
    for (const c of rule[1].matchAll(/\.([A-Za-z_][\w-]*)/g)) out.add(c[1])
  }
  return out
}

/**
 * 共享容器组件：标签名 → 它根元素上的栅格类（2026-10-07）。
 *
 * 八个栏目页的「分组卡片网格」原先各写一份 `display: grid`，所以"这个容器
 * 是网格"在页面自己的 <style> 里就能看出来。统一到 `<ClassGrid>` 之后，
 * 栅格声明搬进了组件文件，页面上只剩 `<ClassGrid class="xxx-groups">` ——
 * 而**页面源码里那个 class 属性是 `xxx-groups`**（组件的 class 由运行时合并
 * 进去，源码上看不出来），所以按类名匹配会让这些现场凭空消失：测试还在，
 * 只是再也看不见它们了。这里按**标签**认这些容器。
 */
const SHARED_GRIDS = new Map([
  ['ClassGrid', 'components/class/ClassGrid.vue']
])

function sharedGridClasses (tag) {
  const rel = SHARED_GRIDS.get(tag)
  if (!rel) return []
  return [...gridClasses(readFileSync(new URL(`../src/renderer/src/${rel}`, import.meta.url), 'utf8'))]
}

/** 每个 <EmptyState> 的直接父元素（标签名 + class 列表，靠开标签栈求，注释先剥掉） */
function emptyStateParents (src) {
  const tplMatch = /<template[^>]*>([\s\S]*)<\/template>/.exec(src)
  if (!tplMatch) return []
  const tpl = tplMatch[1].replace(/<!--[\s\S]*?-->/g, '')
  const stack = []
  const found = []
  const classOf = (attrs) => {
    const m = /\sclass="([^"]*)"/.exec(attrs)
    return m ? m[1].split(/\s+/).filter(Boolean) : []
  }
  const tagRe = /<(\/?)([A-Za-z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g
  let t
  while ((t = tagRe.exec(tpl)) !== null) {
    const [, closing, name, attrs, selfClose] = t
    if (closing) {
      // 弹出到与之匹配的开标签为止（写成函数式标签时中间可能没有对应闭合）
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === name) { stack.length = i; break }
      }
      continue
    }
    if (name === 'EmptyState') {
      const top = stack[stack.length - 1]
      found.push(top ? { tag: top.name, classes: top.classes } : { tag: '', classes: [] })
    }
    if (selfClose || VOID.has(name)) continue
    stack.push({ name, classes: classOf(attrs) })
  }
  return found
}

/** 所有「EmptyState 的直接父元素是网格容器」的现场 */
function emptyStateInGrid () {
  const hits = []
  for (const file of vueFiles(ROOT)) {
    const src = readFileSync(file, 'utf8')
    const rel = file.slice(ROOT.length)
    for (const parent of emptyStateParents(src)) {
      // ① 父元素是组件，而那个组件的根是网格（如 <ClassGrid>）
      const via = sharedGridClasses(parent.tag)
      // ② 父元素自己的 class 里有一个在本文件里声明成 display: grid 的
      const grids = gridClasses(src)
      for (const c of parent.classes) if (grids.has(c)) via.push(c)
      if (via.length) hits.push(`${rel} 的 .${via.join('/.')}`)
    }
  }
  return hits
}

describe('空态当网格项时横跨整行', () => {
  const hits = emptyStateInGrid()

  it('确实存在这种用法（否则下面那条测试是空转）', () => {
    expect(hits.length).toBeGreaterThanOrEqual(10)
  })

  it('EmptyState 自己声明了 grid-column: 1 / -1', () => {
    const src = readFileSync(`${ROOT}components/feedback/EmptyState.vue`, 'utf8')
    const style = /<style[^>]*>([\s\S]*?)<\/style>/.exec(src)[1].replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = /\.empty-state\s*\{([^}]*)\}/.exec(style)
    expect(rule, '找不到 .empty-state 规则').not.toBeNull()
    // 没有这行，上面 hits 里那些空态就只会占一个卡片格子
    expect(rule[1]).toMatch(/grid-column:\s*1\s*\/\s*-1/)
  })
})
