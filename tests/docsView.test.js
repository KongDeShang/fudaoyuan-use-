import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { MAX_BYTES, ALLOWED_EXT } from '../src/main/docsIpc.js'

/**
 * 资料库界面的接线（views/Docs.vue）。
 *
 * 背景：docs 这套 IPC 在主进程侧一直是完整的、加固过的，但渲染层**四个包装函数
 * 一个调用方都没有** —— 功能全在，界面上却是死的。这个文件钉住"接回来了"，
 * 以及两处"以后会悄悄分家"的一致性：
 *
 *   ① 前端预检的体积上限必须等于主进程的 MAX_BYTES。抄错一个数不会有任何报错，
 *      只会表现为"界面说没问题、后台说太大"（或者反过来，先把 2GB 读进内存）。
 *   ② 界面**不得**再写一份扩展名白名单。两份白名单一定会分家，而分家的方向恰好
 *      是界面允许、主进程拒绝 —— 用户看到的是"选得中、存不进"。
 *
 * 这里读源码而不是挂载组件：vitest 跑在 node 环境（没有 DOM），而且这两条本来
 * 就是"源码里有没有出现某个数/某个列表"的问题，挂载组件反而测不到重点。
 */

const ROOT = path.resolve(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

/**
 * 去掉注释后再断言。
 *
 * 注释里**引用**主进程那句话（"主进程抛的是『不支持的文件类型：.exe』"）是好事，
 * 说明写的人知道那句话长什么样；不许出现的是**代码**里另编一句。不剥注释的话，
 * 上面这条检查会因为一句正确的注释而失败 —— 一条把好注释也判红的规则，
 * 最后只会被改松到什么都拦不住。
 */
const stripComments = (src) =>
  src.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const VIEW = 'src/renderer/src/views/Docs.vue'
const EBRIDGE = 'src/renderer/src/utils/ebridge.js'

describe('资料库真的有入口了', () => {
  it('用户文件与随包只读资料通道在界面上都有调用方', () => {
    const src = read(VIEW)
    for (const fn of ['addDocFile', 'openDocFile', 'deleteDocFile', 'readAllDocs', 'openBundledDoc']) {
      expect(src, `${fn} 在界面上没人调用`).toContain(fn)
    }
  })

  it('注册了域与路由（/docs 指着这一页）', () => {
    const domain = read('src/renderer/src/domains/docs/domain.js')
    expect(domain).toContain("id: 'docs'")
    expect(domain).toContain("path: '/docs'")
    expect(domain).toContain('views/Docs.vue')
    // 域是靠 side-effect import 生效的 —— 少这一行，页面存在但菜单里没有
    expect(read('src/renderer/src/registerDomains.js')).toContain("import './domains/docs/domain'")
  })
})

describe('前后端的两处一致性', () => {
  it('前端预检的上限与主进程 MAX_BYTES 是同一个数', () => {
    const src = read(VIEW)
    const m = src.match(/const\s+MAX_MB\s*=\s*(\d+)/)
    expect(m, 'Docs.vue 里找不到 MAX_MB').toBeTruthy()
    expect(Number(m[1]) * 1024 * 1024).toBe(MAX_BYTES)
  })

  it('界面不另抄一份扩展名白名单（抄了必然分家）', () => {
    const src = read(VIEW)
    // 不许出现 accept=".pdf,.doc,…" 这种手抄清单：白名单只有主进程那一份
    const accept = src.match(/accept\s*=\s*["'][^"']*["']/)
    expect(accept, `界面自己写了 accept 白名单：${accept && accept[0]}`).toBeNull()
    // 也不许把 ALLOWED_EXT 的形状抄进渲染层
    for (const ext of ALLOWED_EXT) {
      expect(src.includes(`'${ext}'`) || src.includes(`"${ext}"`), `界面里出现了扩展名清单项 ${ext}`).toBe(false)
    }
  })

  it('拒绝原因照主进程那句原样显示（只剥 Electron 的 invoke 外壳）', () => {
    const src = read(VIEW)
    const code = stripComments(src)
    expect(code).toContain('readableIpcError')
    // 代码里不许再编一份拒绝话术（注释里引用主进程那句不算）
    expect(code).not.toMatch(/不支持的文件类型/)
    expect(code).not.toMatch(/文件过大（上限/)   // 这是主进程的句子，界面只做预检
  })
})

describe('ebridge 的文档包装仍在（界面依赖它们的降级语义）', () => {
  it('四个函数都在，且非 Electron 环境不抛异常', () => {
    const src = read(EBRIDGE)
    for (const fn of ['addDocFile', 'openDocFile', 'deleteDocFile', 'readAllDocs', 'openBundledDoc']) {
      expect(src).toContain(`export async function ${fn}`)
    }
    // 浏览器里必须返回降级值（false / []），而不是让调用方的 catch 去猜
    expect(src).toContain("非 Electron 环境")
  })
})

describe('双端资料库只读固定资产', () => {
  const guide = read('resources/library/shared/高性价比人生指南.html')

  it('文件存在、标题正确且不加载外部字体', () => {
    expect(guide).toContain('<title>高性价比人生指南')
    expect(guide.length).toBeGreaterThan(1024 * 1024)
    expect(guide).not.toContain('fonts.googleapis.com')
    expect(guide).not.toContain('fonts.gstatic.com')
    expect(guide).toContain("connect-src 'none'")
  })

  it('资料库不再显示“随程序安装”或删除入口', () => {
    expect(read(VIEW)).not.toContain('随程序安装')
    expect(read(VIEW)).toContain('v-if="!f.readonly"')
  })
})
