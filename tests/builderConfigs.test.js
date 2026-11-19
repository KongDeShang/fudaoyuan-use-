import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { load as yamlLoad } from 'js-yaml'

/**
 * 打包配置的不变量。
 *
 * 这里原本测的是"离线包与在线包两份配置只差三处"（外加后来那处 publish.repo）。
 * 两份包已合成一份（理由见 electron-builder.yml 文件头），那条"逐键比对两份 YAML"
 * 的测试也就没有对象了 —— 删掉它，留下的是**单份配置里那些"错了不报错、
 * 只是静默坏掉"的约定**：
 *
 *   · publish 写错或留成占位 → 客户端只会一直 error，界面上和"没有新版本"一模一样；
 *   · extraResources 里补上 models → 安装包凭空多几百 MB，换来一点点能力；
 *   · 卸载不删数据、装到用户目录、引擎随包、保险丝关掉那三条。
 */

const ROOT = path.resolve(__dirname, '..')
const CONFIG = 'electron-builder.yml'
const load = (f = CONFIG) => yamlLoad(fs.readFileSync(path.join(ROOT, f), 'utf-8'))

describe('打包配置', () => {
  /**
   * 更新源。
   *
   * 这条防的是"静默坏掉"：更新源 url 写错或留成占位，客户端拉不到元数据，状态只会变成
   * error —— 而界面上这和"没有新版本"一模一样，用户永远停在旧版，没人会发现。
   * provider 是 generic：url 走国内加速镜像，代理到 GitHub Releases 的 latest/download/。
   * scripts/release.js 从 url 里的 github.com/<owner>/<repo> 解析发布仓，
   * scripts/verify-package.mjs 按 publish 段与包里的 app-update.yml 对照。
   */
  it('更新源：generic 走国内加速镜像，URL 写全且不是占位值', () => {
    const p = load().publish
    expect(p, '没有 publish 配置 —— 那样打出来的包永远收不到更新').toBeTruthy()
    expect(p.provider).toBe('generic')
    const url = String(p.url || '')
    expect(url, 'generic 源必须有 url').not.toBe('')
    expect(url).not.toMatch(/your-|example|placeholder|xxx|todo|change-?me/i)
    // 镜像前缀里必须带着真实发布仓，防止镜像串到别的仓库、或拿占位 repo 拼 url
    expect(url).toContain('github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/')
  })

  it('extraResources 只有 OCR + embedding —— **不随包带生成模型**', () => {
    const on = load().extraResources || []
    expect(JSON.stringify(on), 'extraResources 里出现了 models').not.toContain('models')
    // OCR 语言包（约 32MB）是功能不是模型，必须带
    expect(JSON.stringify(on)).toContain('resources/ocr')
    // bge-small embedding（约 25MB）随包：B2-1 spike 已通过，语义检索的常备能力
    expect(JSON.stringify(on)).toContain('resources/embeddings')
  })

  /**
   * 产物名必须带 ${version}，且不再含"包形态"字样。
   *
   * ${version} 不是装饰：electron-updater 找**上一个版本**的 blockmap 的办法是把
   * 安装包 URL 里的版本号替换成旧版本号（Provider.js 的 getBlockMapFiles）。
   * 产物名里没有版本号，差分就会静默退化成全量下载。
   */
  it('只带中文语言包（G-5：默认 55 个 locale 对本产品全是死重量）', () => {
    expect(load().electronLanguages).toEqual(['zh-CN'])
  })

  it('产物名带 ${version}，且不含"包形态"字样（只有一个形态）', () => {
    const name = load().win.artifactName
    expect(name).toContain('${version}')
    expect(name).not.toMatch(/online|offline|离线|在线/)
  })

  it('引擎随包（node-llama-cpp），且剪掉平台不对的预编译二进制', () => {
    const cfg = load()
    expect(cfg.asar).toBe(true)
    // 原生二进制必须解出来，否则 require 不到 .node
    expect(JSON.stringify(cfg.asarUnpack)).toContain('node-llama-cpp')
    // 平台不对的预编译二进制要剪掉（体积与杀软扫描）
    expect(JSON.stringify(cfg.files)).toContain('!node_modules/@node-llama-cpp/win-arm64/**')
    // win-x64-vulkan 不能剪：它就是本机实际走的推理后端
    expect(JSON.stringify(cfg.files)).not.toContain('win-x64-vulkan')
  })

  it('保险丝关掉那三条"本机可被利用"的开关', () => {
    const fuses = load().electronFuses
    expect(fuses).toMatchObject({
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false
    })
  })

  it('appId / productName：它们是安装器身份，改动等于换一个软件', () => {
    const cfg = load()
    expect(cfg.appId).toBe('com.edu.workbench')
    expect(cfg.productName).toBe('辅导员工作平台')
  })

  it('双端资料库的只读固定资产进入 extraResources', () => {
    const extra = load().extraResources || []
    const guide = extra.find(item => String(item.from || '').replace(/\\/g, '/').endsWith('resources/library/shared'))
    expect(guide).toBeTruthy()
    expect(String(guide.to || '').replace(/\\/g, '/')).toContain('library/shared')
    expect(guide.filter).toContain('*.html')
    expect(fs.existsSync(path.join(ROOT, 'resources', 'library', 'shared', '高性价比人生指南.html'))).toBe(true)
  })

  it('C-1：班委安装器身份与快捷方式名固定为「班干部工作平台」，不出现「辅导员」', () => {
    const cadre = load('electron-builder.cadre.yml')
    expect(cadre.appId).toBe('com.edu.workbench.cadre')
    expect(cadre.productName).toBe('班干部工作平台')
    expect(cadre.nsis.shortcutName).toBe('班干部工作平台')
    expect(cadre.productName).not.toContain('辅导员')
    expect(cadre.nsis.shortcutName).not.toContain('辅导员')
    expect(cadre.win.artifactName).toContain('class-cadre-workbench')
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
  it('**显式**关掉了"卸载时删除应用数据"', () => {
    const nsis = load().nsis || {}
    expect(Object.prototype.hasOwnProperty.call(nsis, 'deleteAppDataOnUninstall'), '配置里没有写这个键').toBe(true)
    expect(nsis.deleteAppDataOnUninstall).toBe(false)
  })

  it('装完直接启动：首次启动该做的事（建库、检测旧数据）在安装向导结束时就发生', () => {
    expect(load().nsis.runAfterFinish).toBe(true)
  })

  it('装到用户目录（perMachine:false）且允许改路径 —— 数据与程序都不进 Program Files', () => {
    const nsis = load().nsis
    expect(nsis.oneClick).toBe(false)
    expect(nsis.perMachine).toBe(false)
    expect(nsis.allowToChangeInstallationDirectory).toBe(true)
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
 *      一旦定义了它，electron-builder 自带的「运行 辅导员工作平台」勾选框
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
  const NSH = path.join(ROOT, 'build', 'installer.nsh')
  const raw = () => fs.readFileSync(NSH)
  const src = () => raw().toString('utf-8')
  /** 取某个宏的宏体；没这个宏就返回 null（而不是空串 —— 空串会让断言悄悄变成恒真） */
  const macroBody = (name) => {
    const m = new RegExp(`!macro\\s+${name}\\b([\\s\\S]*?)!macroend`).exec(src())
    return m ? m[1] : null
  }

  it('配置指向那份向导文字，而且那个文件真的在', () => {
    expect(load().nsis.include).toBe('installer.nsh')
    expect(fs.existsSync(NSH)).toBe(true)
  })

  it('文件是 UTF-8 with BOM —— 少了这三字节，中文会按 ANSI 读', () => {
    const b = raw()
    expect([b[0], b[1], b[2]]).toEqual([0xef, 0xbb, 0xbf])
    // 顺带确认它确实是 UTF-8：BOM 摘掉之后解不出错，且看得出是中文
    expect(b.slice(3).toString('utf-8')).toContain('安装 ${PRODUCT_NAME}')
  })

  it('两个宏都在，且**没有** customFinishPage（那会让装完不再自动启动）', () => {
    expect(macroBody('customWelcomePage')).not.toBeNull()
    expect(macroBody('customUnWelcomePage')).not.toBeNull()
    expect(macroBody('customFinishPage')).toBeNull()
    // 安装页用的还是 MUI 的欢迎页；卸载那边不是了（见下一条），所以这里不再断言它
    expect(macroBody('customWelcomePage')).toContain('!insertmacro MUI_PAGE_WELCOME')
  })

  /**
   * 卸载确认页是**手写**的，而且那几件承重的事都得在。
   *
   * 为什么手写：electron-builder 的卸载向导里根本没有确认页 —— 模板全文只有
   * MUI_UNPAGE_WELCOME → PAGE_INSTALL_MODE → MUI_UNPAGE_INSTFILES → MUI_UNPAGE_FINISH，
   * 而 MUI2 自己也没有 `MUI_UNPAGE_CONFIRM` 这个宏（Contrib/Modern UI 2/Pages.nsh
   * 里 grep 不到）。所以「数据会留着 + 要不要连数据一起删」只能靠 `UninstPage custom`
   * 自己写一页。原来这一页是 `!insertmacro MUI_UNPAGE_WELCOME`，只有一行问候语。
   *
   * 这里钉的四条**全是"错了不报错、只是静默坏掉"的**（用临时探针在打包后的 exe 上
   * 实机验过：能编译、装上、跑卸载程序、拍图、按样式点按钮读勾选框状态；探针不入库）：
   */
  it('卸载确认页是手写的，四件承重的事都在', () => {
    const unin = macroBody('customUnWelcomePage')
    const del = macroBody('customUnInstall')

    // 替掉了 MUI 的卸载欢迎页
    expect(unin).not.toContain('!insertmacro MUI_UNPAGE_WELCOME')
    expect(unin).toContain('UninstPage custom un.eduPurgePageCreate un.eduPurgePageLeave')

    // ① 页面前面要有 MUI_UNPAGE_INIT：它负责设 `un.` 前缀与 MUI_INTERFACE。
    //    少了它这一页照样编译、照样弹出来，只是标题文字与控件配色不对 —— 一个不报错的坏法。
    const initAt = unin.indexOf('!insertmacro MUI_UNPAGE_INIT')
    expect(initAt, '少了 MUI_UNPAGE_INIT').toBeGreaterThan(-1)
    expect(initAt, 'MUI_UNPAGE_INIT 必须在 UninstPage 之前').toBeLessThan(unin.indexOf('UninstPage custom'))

    // ② 变量**不能**叫 isDeleteAppData：electron-builder 在 uninstaller.nsh 的卸载 section
    //    里 `Var /GLOBAL isDeleteAppData`，跟这里在同一个 uninstaller 编译单元里，重名是编译错误。
    //    （这条好在是"报错"而不是"静默"，但改个名字的价值就在于别把编译错误留在那儿等人踩。）
    expect(unin).toContain('Var /GLOBAL eduPurgeUserData')
    expect(unin).not.toMatch(/Var\s+\/GLOBAL\s+isDeleteAppData/i)

    // ③ 默认勾选。用户主动卸载时不能在磁盘上留下模型、缓存或授权残留；
    //    二次确认仍默认“否”，避免一路回车误删。
    const createFn = unin.split('Function un.eduPurgePageLeave')[0]
    expect(createFn, '创建页面时没有把勾选框置成勾选').toContain('${NSD_SetState} $eduPurgeCheck ${BST_CHECKED}')

    // ④ 二次确认的默认按钮是「否」（MB_DEFBUTTON2）：勾了之后一路回车，落点是"不删"。
    expect(unin).toContain('MB_DEFBUTTON2')

    // 真正动手删的地方：只在"勾了框 + 二次确认里点了是"之后才进得去
    expect(del, '没有 customUnInstall 就没人真的删').not.toBeNull()
    expect(del).toContain('${If} $eduPurgeUserData == "1"')
    // 删完要回头看一眼。**"显示删过了、其实还在硬盘上"是这里最坏的结果**：用户以为
    // 数据没了，可能把机器转手、把备份也删了，而档案还摊在原地。
    expect(del).toContain('${FileExists}')
  })

  it('两页都说清了数据位置、模型与卸载删除范围', () => {
    const inst = macroBody('customWelcomePage')
    const unin = macroBody('customUnWelcomePage')
    // 数据位置用 $APPDATA 这个**运行时**变量写，落到哪台机器上都是他那份真实路径
    expect(inst).toContain('$APPDATA')
    expect(unin).toContain('$APPDATA')
    // 安装首页：说清"不在安装目录里"，覆盖更新不动数据，主动卸载默认清理
    expect(inst).toContain('卸载')
    expect(inst).toContain('不在安装目录')
    expect(inst).toContain('本地模型')
    // 卸载首页：那是用户真正按“卸载”的那一刻，必须明说全部清理范围
    expect(unin).toContain('数据')
    expect(unin).toContain('本地模型')
    expect(unin).toContain('授权')
  })

  /**
   * 向导里的数据目录必须等于 Electron 的 `app.getName()`。
   *
   * 这条是**补**的 —— 上面那条只断言了"写了 $APPDATA"，没断言后面跟的是哪个名字，
   * 于是这里真的漏过一次：早先两页写的是 `$APPDATA\辅导员工作平台`（照着 exe 名字写的），
   * 而打包出来的 `app.asar/package.json` 是 `{"name":"edu-workbench"}`、**没有**
   * productName —— `app.getName()` 读的正是这个文件。所以用户的数据实际在
   * `%APPDATA%\edu-workbench\`（本机实测：backups/、reports/、llm-verify.json、
   * IndexedDB/ 都在那儿；`%APPDATA%\辅导员工作平台\` 从来没被创建过）。
   * 向导把一个**不存在的文件夹**指给用户看：他打开找不到，轻则以为卸载已经删掉了
   * 数据，重则自己把别的东西当数据清了。全程没有任何报错。
   *
   * 判据必须是 **package.json**，不是 builder 配置：配置里的 `productName: 辅导员工作平台`
   * 只管安装包与 exe 起名，不参与 getName。反过来说 —— 哪天有人给 package.json
   * 补上 productName 想"统一成中文名"，这条会失败，而**那正是必须失败的时刻**：
   * 老用户的数据不会跟着搬，那是一次数据迁移。
   *
   * 注：宏体之外的注释里也会出现 `$APPDATA`（比如 build/installer.nsh 顶部的说明），
   * 所以只扫宏体。
   */
  it('向导里的数据目录来自打包时的 APP_FILENAME（辅导员端仍是 edu-workbench）', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'))
    const appName = pkg.name
    const body = ['customWelcomePage', 'customUnWelcomePage', 'customUnInstall']
      .map((n) => macroBody(n) || '').join('')
    const paths = body.match(/\$APPDATA\\(?:\$\{APP_FILENAME\}|[^\s$"\\]+)/g) || []
    expect(paths.length).toBeGreaterThanOrEqual(2)
    expect(paths).toContain('$APPDATA\\${APP_FILENAME}')
    // 统一包下还必须显式清理班委端独立 userData；不能只按 APP_FILENAME 删除。
    expect(paths).toContain('$APPDATA\\class-cadre-workbench')
    expect(macroBody('customUnInstall')).toContain('RMDir /r "$APPDATA\\${APP_FILENAME}"')
    // 基础配置没有 extraMetadata.name，所以 APP_FILENAME 必然是 package.json 的 name。
    expect(load().extraMetadata?.name).toBeUndefined()
    expect(appName).toBe('edu-workbench')
  })

  it('文案是中文，向导语言就必须含 zh_CN（否则会出现中英混搭）', () => {
    const hasCJK = /[一-龥]/.test(src())
    expect(hasCJK).toBe(true)
    expect(load().nsis.installerLanguages).toEqual(['zh_CN'])
  })
})
