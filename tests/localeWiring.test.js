import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

/**
 * Element Plus 的中文语言包**接上了没有**（缺陷清单第 5 条）。
 *
 * 这条缺陷的形状值得单独说明，因为它是最难发现的那一类：**界面上没有一个字报错**。
 * 原来 `main.js` 里写着 `app.config.globalProperties.$ELEMENT = { locale: zhCn }` ——
 * 那是 Element **1.x** 的约定，EP 2.x 全树已经没有 `$ELEMENT` 这个概念，
 * `hooks/use-locale` 只认 provide 进来的 locale，认不到就回落 `en_default`。
 * 于是"设了语言包"这件事在代码里看得见、在界面上从没发生过：删除确认弹窗是
 * OK / Cancel，下拉空态是 "No data"，日期面板是 October / Sun Mon Tue。
 * lint 绿、build 绿、单测全绿（本项目的 vitest 没有 DOM，页面上的字一个都测不到）。
 *
 * 所以这里钉的**不是行为**（行为由真实渲染层探针在打包产物上读过那几行字，
 * 探针不入库），而是**接线**：别让那句看起来在设语言包的死配置
 * 被写回来。它的诱惑力恰恰在于"删掉它之后界面上什么都不会变" —— 只有反过来
 * 才会变，而反过来的那次要等到有人打开一个删除确认弹窗才看得见。
 */

const ROOT = path.resolve(__dirname, '..')
const SRC = path.join(ROOT, 'src')

/** 全仓递归收文件（只看真正会被打进产物的那些源文件） */
function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    const st = fs.statSync(full)
    if (st.isDirectory()) walk(full, out)
    else if (/\.(js|mjs|cjs|vue)$/.test(name)) out.push(full)
  }
  return out
}

/**
 * 剥掉注释再扫。这不是洁癖：这个文件自己的注释里就写着 `$ELEMENT` 与
 * `app.use(ElementPlus)`（为了讲清"为什么不用它们"），不剥的话扫描会先抓到
 * 注释 —— 断言就变成了"注释里不许提这两个词"，而不是"代码里不许出现它们"。
 * 只处理整行注释与块注释；这两个词不会是字符串字面量，不必做成解析器。
 */
const stripComments = (t) => t
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^[ \t]*\/\/.*$/gm, '')

const FILES = walk(SRC).map((f) => ({
  rel: path.relative(ROOT, f).replace(/\\/g, '/'),
  text: fs.readFileSync(f, 'utf8')
}))

describe('EP 语言包：zhCn 真的交给了 Element Plus', () => {
  it('语言包取自 element-plus 自带的那一份，不是自己手写的', () => {
    const hit = FILES.filter((f) => /from\s+['"]element-plus\/es\/locale\/lang\/zh-cn['"]/.test(f.text))
    expect(hit.map((f) => f.rel)).toEqual(['src/renderer/src/app/bootstrap.js'])
  })

  it('它被**传给** EP（`locale: zhCn`），而不只是 import 进来放着', () => {
    const main = FILES.find((f) => f.rel === 'src/renderer/src/app/bootstrap.js')
    expect(main).toBeTruthy()
    expect(main.text).toMatch(/locale:\s*zhCn/)
  })

  it('交给 EP 的这一层必须是**根**（服务类组件挂在 body 上，只看根那一份）', () => {
    const main = FILES.find((f) => f.rel === 'src/renderer/src/app/bootstrap.js')
    // ElConfigProvider 包在 App 外面：树内组件靠 provide，ElMessage/ElMessageBox
    // 这类挂在 body 上的服务靠 EP 模块级那份全局 config（第一个挂载的 provider
    // 就是它）。包在某个视图里 = 换个页面又变回英文。
    expect(main.text).toMatch(/h\(ElConfigProvider,\s*\{\s*locale:\s*zhCn\s*\},\s*\{\s*default:\s*\(\)\s*=>\s*h\(RootComponent\)\s*\}\s*\)/)
    expect(main.text).toMatch(/createApp\(Root\)/)
  })

  it('`$ELEMENT` 这个 EP 1.x 的死约定全仓一处不留（注释里说它不算）', () => {
    const bad = FILES.filter((f) => /\$ELEMENT/.test(stripComments(f.text))).map((f) => f.rel)
    // 留着它的坏处不是"多一行没用的话"，而是它长得像"语言包已经设好了"，
    // 下一个人会据此判断"中文是好的"，从而放过真正的原因
    expect(bad).toEqual([])
  })

  it('没有退回 `app.use(ElementPlus)` 的整包注册（本项目是按需引入的）', () => {
    const all = FILES.map((f) => stripComments(f.text)).join('\n')
    expect(all).not.toMatch(/app\.use\(ElementPlus\b/)
  })
})
