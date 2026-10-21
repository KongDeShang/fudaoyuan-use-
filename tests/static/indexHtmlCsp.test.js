import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * `index.html` 里不许有内联脚本、不许有 on* 内联事件处理器。
 *
 * 为什么：正式包走 CSP_PROD，`script-src 'self' 'wasm-unsafe-eval'` —— **没有**
 * 'unsafe-inline'，于是 `<script>…</script>` 这种内联块和内联事件处理器
 * （`onclick="…"`）都会被整段拦掉，控制台只留一句
 * `Executing inline script violates the following Content-Security-Policy directive`。
 * 而 dev 的 CSP_DEV **带** 'unsafe-inline'，所以这类代码在开发机上一切正常，
 * 只有打成包才失效 —— 2026-10-06 就是这么发现的：冷启动的"加载较慢？点此重试"
 * 兜底提示在正式包里从来没出现过（它原本是内联在 index.html 里的）。
 *
 * 顺带钉住第二处：那段脚本用 `getElementById('splash-bar')` 当"闪屏还在"的判据，
 * 可页面上从来没有这个 id（进度条只有 class）—— 条件恒假，兜底提示在 dev 里也
 * 不出现。下面的"boot 脚本查的 id 必须真的存在"就是冲着这类笔误来的。
 */

const SRC = fileURLToPath(new URL('../../src/renderer/', import.meta.url))
const MAIN = fileURLToPath(new URL('../../src/main/index.js', import.meta.url))

/** 剥掉 HTML 注释与 JS 注释：解释性文字里正引用着被禁的写法，不剥就恒真 */
function stripComments (src) {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

const html = readFileSync(`${SRC}index.html`, 'utf8')
const htmlCode = stripComments(html)
/** index.html 里出现过的所有 id 属性 */
const idsInHtml = new Set([...htmlCode.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]))

describe('index.html 与正式包的 CSP 兼容', () => {
  it('CSP_PROD 确实禁内联脚本（这条约束是真的，下面几条才有意义）', () => {
    const main = readFileSync(MAIN, 'utf8')
    const prod = /const CSP_PROD = \[([\s\S]*?)\]\.join/.exec(main)
    expect(prod, 'CSP_PROD 没找到，扫描口径要跟着改').not.toBeNull()
    const scriptSrc = /"(script-src[^"]*)"/.exec(prod[1])
    expect(scriptSrc, 'CSP_PROD 里没有 script-src').not.toBeNull()
    expect(scriptSrc[1]).toContain("'self'")
    expect(scriptSrc[1]).not.toContain('unsafe-inline')
  })

  it('没有内联 <script>（全部带 src）', () => {
    const tags = [...htmlCode.matchAll(/<script\b([^>]*)>/g)].map(m => m[1])
    expect(tags.length).toBeGreaterThan(0) // 至少还有入口脚本，否则等于空跑
    const inline = tags.filter(a => !/\bsrc=/.test(a))
    expect(inline, `index.html 里有 ${inline.length} 个内联 script 块，正式包会被 CSP 拦掉`).toEqual([])
  })

  it('没有 on* 内联事件处理器', () => {
    const offenders = []
    for (const [tag] of htmlCode.matchAll(/<[a-zA-Z][^>]*>/g)) {
      const m = /\son[a-z]+\s*=/.exec(tag)
      if (m) offenders.push(m[0].trim())
    }
    expect(offenders, `内联事件处理器在正式包里不生效：${offenders.join(', ')}`).toEqual([])
  })

  it('启动兜底脚本是同源外链，且文件真的在 public/ 里', () => {
    expect(htmlCode).toMatch(/<script src="\/splash-hint\.js"><\/script>/)
    expect(existsSync(`${SRC}public/splash-hint.js`)).toBe(true)
  })

  it('boot 脚本查的 id 必须在 index.html 里存在（笔误过一次的地方）', () => {
    const boot = stripComments(readFileSync(`${SRC}public/splash-hint.js`, 'utf8'))
    const queried = [...boot.matchAll(/getElementById\('([^']+)'\)/g)].map(m => m[1])
    expect(queried.length).toBeGreaterThan(0)
    const missing = queried.filter(id => !idsInHtml.has(id))
    expect(missing, `这些 id 页面上不存在，判据会恒假：${missing.join(', ')}`).toEqual([])
  })

  it('重试入口挂的是 addEventListener（内联 onclick 会被拦）', () => {
    const boot = readFileSync(`${SRC}public/splash-hint.js`, 'utf8')
    expect(boot).toMatch(/addEventListener\('click'/)
    expect(boot).toContain("getElementById('splash-retry')")
  })
})
