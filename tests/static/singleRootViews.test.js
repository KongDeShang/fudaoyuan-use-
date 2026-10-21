import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * 路由视图必须是**单根**组件。
 *
 * 为什么值得一条测试：App.vue 的路由出口长这样 ——
 *
 *   <transition name="page-fade" mode="out-in">
 *     <keep-alive :include="KEEP_ALIVE_VIEWS"><component :is="Component" /></keep-alive>
 *   </transition>
 *
 * `<transition>` 只能驱动单根组件。某个视图模板里多了一个顶层节点（比如把
 * 一个弹窗组件挂在根 div 的**兄弟**位置），这个视图就成了多根组件：Vue 只
 * 画一句 warning（"Component inside <Transition> renders non-element root
 * node that cannot be animated"），**行为却是离开动画永不结束** ——
 * `mode="out-in"` 要等旧的走完才让新的进来，于是从那个页面切走之后，
 * 内容区永久只剩一个 `<!---->`：屏幕上就是"左边有侧边栏、右边一片空白"，
 * 连切回首页也一样。侧边栏在外壳里（router-view 之外），所以照常显示。
 *
 * 2026-10-06 实测：`views/Home.vue` 把 `<WorkSummaryPanel>` 挂在了 `.home-view`
 * 的兄弟位置 ⇒ 一打开应用（首页）、随便点一个栏目，整片内容区就空了。
 * 而这件事**没有任何测试会红**，只有在真机上点一下才看得见。
 */

const SRC = fileURLToPath(new URL('../../src/renderer/src/', import.meta.url))
const VOID = new Set(['br', 'img', 'input', 'hr', 'meta', 'link', 'source', 'area', 'col'])

/** 模板的顶层节点名列表（注释与空白不算） */
function topLevelNodes (src) {
  const tpl = /<template[^>]*>([\s\S]*)<\/template>/.exec(src)
  if (!tpl) return null
  const body = tpl[1].replace(/<!--[\s\S]*?-->/g, '')
  const stack = []
  const roots = []
  const tagRe = /<(\/?)([A-Za-z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g
  let t
  while ((t = tagRe.exec(body)) !== null) {
    const [, closing, name, , selfClose] = t
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i] === name) { stack.length = i; break }
      }
      continue
    }
    if (stack.length === 0) roots.push(name)
    if (selfClose || VOID.has(name)) continue
    stack.push(name)
  }
  return roots
}

/**
 * 所有**被注册成路由**的视图文件。
 * 从各 domain 的 `component: () => import('…/views/Xxx.vue')` 里取 —— 比
 * "扫 views/ 目录"更贴题：约束只对进 router-view 的组件成立。
 */
function routedViews () {
  const domainsDir = `${SRC}domains/`
  const files = []
  for (const entry of readdirSync(domainsDir)) {
    const dir = `${domainsDir}${entry}`
    if (!statSync(dir).isDirectory()) continue
    const domainFile = `${dir}/domain.js`
    let src
    try { src = readFileSync(domainFile, 'utf8') } catch { continue }
    for (const m of src.matchAll(/import\(['"]([^'"]*views\/[\w.-]+\.vue)['"]\)/g)) {
      files.push(`${entry}/${m[1]}`)
    }
  }
  return files
}

describe('路由视图必须单根（否则切页后内容区永久空白）', () => {
  const views = routedViews()

  it('确实扫到了路由视图（否则这条测试是空转）', () => {
    expect(views.length).toBeGreaterThanOrEqual(30)
  })

  it('每个路由视图模板只有一个顶层节点', () => {
    // 已知的假阳性形状：顶层写 `<div v-if>` + `<div v-else>`。运行期只有一个
    // 元素，Transition 其实能驱动，但静态数节点会数成 2。今天没有哪个视图这么写，
    // 真遇到了就把它改成 `<div>` 内嵌 v-if/v-else，而不是放宽这条断言 ——
    // 放宽之后真正致命的多根（渲染出**两个**并存元素）就一起被放过去了。
    const bad = []
    for (const rel of views) {
      // rel 形如 'home/../../views/Home.vue'，拼在 domains/ 后面正好由 `..` 走回 src/
      const roots = topLevelNodes(readFileSync(`${SRC}domains/${rel}`, 'utf8'))
      if (!roots) continue
      if (roots.length !== 1) bad.push(`${rel} → ${roots.length} 个顶层节点：${roots.join(', ')}`)
    }
    expect(bad).toEqual([])
  })

  it('外壳仍是用 mode="out-in" 的 Transition（这才是那条约束的原因）', () => {
    const app = readFileSync(`${SRC}App.vue`, 'utf8')
    expect(app).toMatch(/<transition name="page-fade" mode="out-in">/)
  })
})
