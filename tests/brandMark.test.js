import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { getMenus } from '../src/renderer/src/domains/registry.js'

// 域注册是 side-effect import。这里只引 home —— 本文件要证的是「删掉 logo 之后
// 回首页的路还在」，那就得让 registry 里真的有 home 这个域，否则 getMenus() 是空的，
// 断言会"因为没数据"而红（那种红看不出对错）。main.js 是否也引了它，单独断言。
import '../src/renderer/src/domains/home/domain'

/**
 * 左上角那块程序名 logo（审查：用户反馈"没必要存在"）。
 *
 * 删它的**风险不在删**，在两个副作用：
 *   ① 那块 logo 挂过 `role="link"` + `router.push('/home')`，删掉可能断掉回首页的路；
 *   ② 它身上那句「离线运行 · 数据在本机」是隐私承诺，不能连它一起删没了。
 * 所以这里守三件事：logo 真没了、首页还到得了、那句话有了新家。
 *
 * 另外钉住**没被顺手改掉的东西**：程序名本身（package.json 的 name 决定数据目录
 * %APPDATA%\edu-workbench，装了老版本的人升级后要能找到自己的数据）。
 */

const read = (p) => readFileSync(new URL(`../src/renderer/src/${p}`, import.meta.url), 'utf8')
const readRoot = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

const sidebar = read('components/layout/AppSidebar.vue')
// 版权头是代码注释、不是界面内容。剥离头部的 `/* … */` 再断言界面文本，
// 否则「辅导员工作平台」出现在版权头里会被误判为侧边栏 UI 里的程序名。
const sidebarUi = sidebar.replace(/^\/\*[\s\S]*?\*\//, '').trim()
const layout = read('styles/layout.css')
const main = read('main.js')

describe('侧边栏左上角不再有程序名与图标', () => {
  it('logo 块的模板与 class 一起没了', () => {
    expect(sidebar).not.toContain('logo-mark')
    expect(sidebar).not.toContain('logo-text')
    expect(sidebar).not.toContain('logo-sub')
    // 程序名与那句隐私承诺都不该再出现在侧边栏里（对界面内容断言，不含版权头注释）
    expect(sidebarUi).not.toContain('辅导员工作平台')
    expect(sidebarUi).not.toContain('离线运行')
  })

  it('它的样式也删干净了，没留下死规则', () => {
    // 只认"行首的选择器"，不认注释里提到的选择器名：
    // 注释里写 `.logo-mark` 是为了说明删了什么，那不是死规则。
    expect(layout).not.toMatch(/^\s*\.logo\b/m)
    expect(layout).not.toMatch(/^\s*\.logo-mark\b/m)
    expect(layout).not.toMatch(/^\s*\.logo-text\b/m)
  })

  it('第一块是使用者信息，点它进设置', () => {
    // 取「使用者信息」那一块（到折叠态的 mini 变体为止）
    const brief = sidebar.slice(
      sidebar.indexOf('user-brief__main'),
      sidebar.indexOf('user-brief--mini')
    )
    expect(brief).toContain('user-brief__name')
    expect(brief).toContain('user-brief__meta')
    expect(brief).toContain('user-brief__classes')
    // 能点，且键盘够得着（a11y.test.js 只查"有没有 v-activate"，这里查"接线对不对"）
    expect(brief).toContain('role="link"')
    expect(brief).toContain('v-activate')
    // Phase 1 起导航点击收进 go(path)：它既跳转、又在窄屏下关闭抽屉（行为等价）。
    expect(brief).toMatch(/@click="go\('\/settings'\)"/)
    expect(sidebar).toContain('router.push(path)')
  })
})

describe('删掉 logo 之后，回首页的路还在', () => {
  it('侧边栏第一组「工作台」里有「工作台」', () => {
    const item = getMenus().flatMap(g => g.items).find(i => i.path === '/home')
    expect(item).toBeTruthy()
    expect(item.label).toBe('工作台')
  })

  it('这个域在 main.js 里真的注册了（否则真实应用里侧边栏没有它）', () => {
    expect(main).toContain("'./domains/home/domain'")
  })
})

describe('那句话有了新家', () => {
  it('「离线运行 · 数据在本机」搬进了「关于本程序 → 详细信息」', () => {
    const details = read('components/settings/SettingsDetailsPanel.vue')
    expect(details).toContain('离线运行 · 数据在本机')
    expect(details).toContain('详细信息')
    // 设置页确实把它挂进「关于本程序」卡（不是漂流到别的栏）
    const aboutPane = read('components/settings/SettingsAboutPane.vue')
    const card = aboutPane.slice(
      aboutPane.indexOf('id="sec-update"'),
      aboutPane.indexOf('</el-card>', aboutPane.indexOf('id="sec-update"'))
    )
    expect(card).toContain('<SettingsDetailsPanel')
  })
})

describe('程序身份没被顺手改掉', () => {
  it('package.json 的 name 仍是 edu-workbench（它决定数据目录）', () => {
    const pkg = JSON.parse(readRoot('package.json'))
    expect(pkg.name).toBe('edu-workbench')
  })

  it('发行配置的 productName 仍是「辅导员工作平台」', () => {
    expect(readRoot('electron-builder.yml')).toMatch(/^productName: 辅导员工作平台$/m)
  })

  it('图标还在（这次只删界面上的显示，不动品牌资产）', () => {
    expect(existsSync(new URL('../build/icon.ico', import.meta.url))).toBe(true)
  })
})
