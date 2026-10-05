import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import yaml from 'js-yaml'

/**
 * 两份打包配置必须"只差三处"。
 *
 * electron-builder.yml（离线，带 470MB 模型）与 electron-builder.online.yml（在线）
 * 是**刻意的两份独立配置**，不能 extends（extraResources 合并走数组拼接，"少写"
 * 等于"没删"，详见文件顶部注释）。代价就是内容大量重复，而"改一处忘了另一处"
 * 造成的偏差往往不是构建报错，而是**悄悄生效的差异**：在线包莫名带上了模型、
 * 或者离线包少了某条 node_modules 剪枝。
 *
 * 所以把这条约定变成测试：解析两份 YAML，逐键比对，只允许 directories.output、
 * extraResources、win.artifactName 三处不同。将来有人往其中一份里加了新键，
 * 这条测试会失败并直接告诉他"另一份也得加"。
 */

const ROOT = path.resolve(__dirname, '..')
const load = (f) => yaml.load(fs.readFileSync(path.join(ROOT, f), 'utf-8'))

/** 拍平成 "a.b.c" → 值，便于逐键比对（并给出指得出位置的差异） */
function flatten(obj, prefix = '') {
  const out = {}
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, flatten(v, key))
    else out[key] = v
  }
  return out
}

const ALLOWED_DIFFS = new Set(['directories.output', 'extraResources', 'win.artifactName'])

describe('离线包 / 在线包两份配置', () => {
  it('差异**只有**约定的三处（output / extraResources / artifactName）', () => {
    const a = flatten(load('electron-builder.yml'))
    const b = flatten(load('electron-builder.online.yml'))
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    const diffs = [...keys].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    expect(diffs.sort()).toEqual([...ALLOWED_DIFFS].sort())
  })

  it('在线包确实不带模型（extraResources 的缺失就是它的全部含义）', () => {
    expect(load('electron-builder.online.yml').extraResources).toBeUndefined()
    const off = load('electron-builder.yml').extraResources
    expect(JSON.stringify(off)).toContain('models')
  })

  it('两份都不打包 devDependencies 之外的意外内容，且引擎随包（在线包也要有 node-llama-cpp）', () => {
    for (const f of ['electron-builder.yml', 'electron-builder.online.yml']) {
      const cfg = load(f)
      expect(cfg.asar, f).toBe(true)
      // 原生二进制必须解出来，否则 require 不到 .node
      expect(JSON.stringify(cfg.asarUnpack), f).toContain('node-llama-cpp')
      // 平台不对的预编译二进制要剪掉（体积与杀软扫描）
      expect(JSON.stringify(cfg.files), f).toContain('!node_modules/@node-llama-cpp/win-arm64/**')
      // win-x64-vulkan 不能剪：它就是本机实际走的推理后端
      expect(JSON.stringify(cfg.files), f).not.toContain('win-x64-vulkan')
    }
  })

  it('保险丝两份都关掉那三条"本机可被利用"的开关', () => {
    for (const f of ['electron-builder.yml', 'electron-builder.online.yml']) {
      const fuses = load(f).electronFuses
      expect(fuses, f).toMatchObject({
        runAsNode: false,
        enableNodeOptionsEnvironmentVariable: false,
        enableNodeCliInspectArguments: false
      })
    }
  })

  it('appId / productName 相同 —— 它们是二选一的两个形态，不是两个能并存的软件', () => {
    const a = load('electron-builder.yml')
    const b = load('electron-builder.online.yml')
    expect(a.appId).toBe(b.appId)
    expect(a.productName).toBe(b.productName)
  })
})

/**
 * 批次五 · 7a：卸载不许删数据。
 *
 * 「卸载重装丢数据」是用户最在意的那类故障，而它的开关就一个键：
 * NSIS 的 `deleteAppDataOnUninstall`。它的默认值是 false —— 也就是说
 * 这一节测的**不是"值是 false"**（不写也是 false），而是"它被显式写下来了"。
 * 默认值不会被任何人注意到，也就随时可能被某个升级、某个模板改动翻过去；
 * 而写进配置、再有这条测试钉住，翻它就得先改一个叫这个名字的测试。
 */
describe('卸载不删用户数据（批次五 · 7a）', () => {
  const CONFIGS = ['electron-builder.yml', 'electron-builder.online.yml']

  it('两份配置都**显式**关掉了"卸载时删除应用数据"', () => {
    for (const f of CONFIGS) {
      const nsis = load(f).nsis || {}
      expect(Object.prototype.hasOwnProperty.call(nsis, 'deleteAppDataOnUninstall'), `${f} 没有写这个键`).toBe(true)
      expect(nsis.deleteAppDataOnUninstall, f).toBe(false)
    }
  })

  it('装完直接启动：首次启动该做的事（建库、检测旧数据）在安装向导结束时就发生', () => {
    for (const f of CONFIGS) expect(load(f).nsis.runAfterFinish, f).toBe(true)
  })

  it('装到用户目录（perMachine:false）且允许改路径 —— 数据与程序都不进 Program Files', () => {
    for (const f of CONFIGS) {
      const nsis = load(f).nsis
      expect(nsis.oneClick, f).toBe(false)
      expect(nsis.perMachine, f).toBe(false)
      expect(nsis.allowToChangeInstallationDirectory, f).toBe(true)
    }
  })
})

/**
 * 批次六 · 8d：安装向导里的那几句话。
 *
 * 8d 交付的是"向导说什么"，而这件事**既没有界面可点、也没有函数可测** —— 它是
 * 几行 NSIS 宏，只有真正打一次包才看得见。所以这一节退而求其次，把三件
 * "看不见但会静默坏掉"的事钉住：
 *
 *   ① BOM。NSIS 3 靠 BOM 判定源码编码；没有 BOM 就按系统 ANSI 代码页读。实测
 *      （makensis 3.0.4.1，本机 GBK）：顶层脚本里出现 UTF-8 的中文字节会被它
 *      报 "Bad text encoding" 拒绝编译，但**被 !include 进来的文件不在这道检查
 *      的保护范围内** —— 那个位置会一路编下去，只在用户机器上显示成乱码。
 *      build/installer.nsh 走的就是 include 这条路，所以这三字节是承重的。
 *
 *   ② customFinishPage 这个坑。assistedInstaller.nsh 里它是个 if/else：
 *      一旦定义了它，electron-builder 自带的「运行 教育工作台」勾选框
 *      （StartApp + MUI_FINISHPAGE_RUN，即上面钉过的 runAfterFinish: true）
 *      就整段被跳过。在完成页上补一句话，代价是装完不再自动启动 —— 而
 *      这件事没有任何报错，只是行为变了。
 *
 *   ③ 向导语言与文案的一致性。那两页文字是写死的中文；若 installerLanguages
 *      不包含 zh_CN，英文 Windows 上会出现"中文首页 + 英文其它页"的混搭。
 *
 *   ④ 那两页里指给用户看的**数据目录**，必须等于 Electron 的 app.getName()。
 *      这一条是补的，因为这里刚刚真的漏过一次（详见下面那条用例）。
 *
 * 注：这些测试**不能**代替一次真正的打包 —— 宏能不能被 !ifmacrodef 认出来、
 * MUI 会不会拒绝页面顺序，只有 makensis 说了算（本轮已用 makensis 单独验过一次）。
 */
describe('安装/卸载向导的文字（批次六 · 8d）', () => {
  const CONFIGS = ['electron-builder.yml', 'electron-builder.online.yml']
  const NSH = path.join(ROOT, 'build', 'installer.nsh')
  const raw = () => fs.readFileSync(NSH)
  const src = () => raw().toString('utf-8')
  /** 取某个宏的宏体；没这个宏就返回 null（而不是空串 —— 空串会让断言悄悄变成恒真） */
  const macroBody = (name) => {
    const m = new RegExp(`!macro\\s+${name}\\b([\\s\\S]*?)!macroend`).exec(src())
    return m ? m[1] : null
  }

  it('两份配置指向同一份向导文字，而且那个文件真的在', () => {
    for (const f of CONFIGS) expect(load(f).nsis.include, f).toBe('installer.nsh')
    expect(fs.existsSync(NSH)).toBe(true)
  })

  it('文件是 UTF-8 with BOM —— 少了这三字节，中文会按 ANSI 读', () => {
    const b = raw()
    expect([b[0], b[1], b[2]]).toEqual([0xef, 0xbb, 0xbf])
    // 顺带确认它确实是 UTF-8：BOM 摘掉之后解不出错，且看得出是中文
    expect(b.slice(3).toString('utf-8')).toContain('教育工作台')
  })

  it('两个宏都在，且**没有** customFinishPage（那会让装完不再自动启动）', () => {
    expect(macroBody('customWelcomePage')).not.toBeNull()
    expect(macroBody('customUnWelcomePage')).not.toBeNull()
    expect(macroBody('customFinishPage')).toBeNull()
    // 这两个宏各自要把对应的 MUI 页面插进去，否则定义了就只是死代码
    expect(macroBody('customWelcomePage')).toContain('!insertmacro MUI_PAGE_WELCOME')
    expect(macroBody('customUnWelcomePage')).toContain('!insertmacro MUI_UNPAGE_WELCOME')
  })

  it('两页都说清了"数据在哪、卸载重装不会动它"', () => {
    const inst = macroBody('customWelcomePage')
    const unin = macroBody('customUnWelcomePage')
    // 数据位置用 $APPDATA 这个**运行时**变量写，落到哪台机器上都是他那份真实路径
    expect(inst).toContain('$APPDATA')
    expect(unin).toContain('$APPDATA')
    // 安装首页：说清"不在安装目录里"，并给出真正的清数据入口
    expect(inst).toContain('卸载')
    expect(inst).toContain('不在安装目录')
    expect(inst).toContain('恢复出厂')
    // 卸载首页：那是用户真正按"卸载"的那一刻，必须明说数据留着
    expect(unin).toContain('数据')
    expect(unin).toContain('恢复出厂')
  })

  /**
   * 向导里的数据目录必须等于 Electron 的 `app.getName()`。
   *
   * 这条是**补**的 —— 上面那条只断言了"写了 $APPDATA"，没断言后面跟的是哪个名字，
   * 于是这里真的漏过一次：早先两页写的是 `$APPDATA\教育工作台`（照着 exe 名字写的），
   * 而打包出来的 `app.asar/package.json` 是 `{"name":"edu-workbench"}`、**没有**
   * productName —— `app.getName()` 读的正是这个文件。所以用户的数据实际在
   * `%APPDATA%\edu-workbench\`（本机实测：backups/、reports/、llm-verify.json、
   * IndexedDB/ 都在那儿；`%APPDATA%\教育工作台\` 从来没被创建过）。
   * 向导把一个**不存在的文件夹**指给用户看：他打开找不到，轻则以为卸载已经删掉了
   * 数据，重则自己把别的东西当数据清了。全程没有任何报错。
   *
   * 判据必须是 **package.json**，不是两份 yml：yml 里的 `productName: 教育工作台`
   * 只管安装包与 exe 起名，不参与 getName。反过来说 —— 哪天有人给 package.json
   * 补上 productName 想"统一成中文名"，这条会失败，而**那正是必须失败的时刻**：
   * 老用户的数据不会跟着搬，那是一次数据迁移。
   *
   * 注：宏体之外的注释里也会出现 `$APPDATA`（比如 build/installer.nsh 顶部的说明），
   * 所以只扫宏体。
   */
  it('向导里的数据目录 = Electron 的 app.getName()（要改 app 名得先搬数据）', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'))
    // 与 Electron 取 app.getName() 同一条规则：productName 优先，其次 name
    const appName = pkg.productName || pkg.name
    const body = (macroBody('customWelcomePage') || '') + (macroBody('customUnWelcomePage') || '')
    const found = body.match(/\$APPDATA\\[^\s$"]+/g) || []
    // 两个宏各指一次；一处都没匹配到说明这条断言恒真，先让它失败
    expect(found.length, '两页里都没找到 $APPDATA 后面的目录名').toBeGreaterThanOrEqual(2)
    for (const dir of found) {
      expect(dir, `向导写的目录不是 app.getName()（=${appName}）`).toBe(`$APPDATA\\${appName}`)
    }
  })

  it('文案是中文，向导语言就必须含 zh_CN（否则会出现中英混搭）', () => {
    const hasCJK = /[一-龥]/.test(src())
    const langs = load('electron-builder.yml').nsis.installerLanguages
    expect(hasCJK).toBe(true)
    expect(langs).toEqual(['zh_CN'])
    for (const f of CONFIGS) expect(load(f).nsis.installerLanguages, f).toEqual(['zh_CN'])
  })
})
