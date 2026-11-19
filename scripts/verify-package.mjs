/**
 * 安装包内容校验：把安装目录下 `win-unpacked/resources/app.asar` 里的文件
 * 与工作副本逐字节比对，并核对这个包将来还能不能自我更新。
 *
 * 为什么要这一步：`electron-builder` 打包成功不代表包里是新代码 ——
 * `files` 写错一条 glob、或者 `vite build` 的产物没刷进去，出来的仍是旧包，
 * 而安装界面一切正常。2026-10-03 那次重打包就是因为"release 目录落后于 HEAD"
 * 才补做的（见问题清单 §0h）。之后再改代码，这两件事又会悄悄分家，所以用脚本钉住。
 *
 * 用法：node scripts/verify-package.mjs [目录…] [--edition=cadre] [--config=…]
 *   目录省略时默认验 release；默认产品是 counselor。
 *
 * 注意（踩过的坑）：
 *   · 不要用 `npx asar` —— 那条路会**静默失败**（不报错也不输出），
 *     直接 require 本地 `@electron/asar` 才是稳的；
 *   · `listPackage()` 回的是**反斜杠**开头的路径（`\dist\index.html`），
 *     而 `extractFile()` 各种写法都认不出来；按目录整包解出来再比，
 *     比在路径格式上试错靠谱。本文件第一版就因为"取不到就跳过"
 *     得出过 0/0 的假绿灯。
 */
import { createRequire } from 'node:module'
import { readFileSync, existsSync, readdirSync, statSync, mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve, relative, sep } from 'node:path'
import { tmpdir } from 'node:os'
// 授权公钥配对（第 5 项检查）用：走的是与客户端完全相同的那条签名/验签路径
import { createPrivateKey, sign, verify } from 'node:crypto'
// 第 7 项检查：把 electron-builder.yml 的 publish 与包里的 app-update.yml 对照。
// js-yaml 是 devDependency —— 本脚本只在打包/校验时跑，不进发行包。
import { load as yamlLoad } from 'js-yaml'

const require = createRequire(import.meta.url)

// @electron/asar 不是本项目的直接依赖，它是随 electron-builder 进来的（后者要用它封包）。
// 能直接 require 到，但"能"不等于"保证"：哪天 electron-builder 换掉或改名这个依赖，
// 这里会以 MODULE_NOT_FOUND 挂掉 —— 那是**响亮的失败**而不是假的绿灯，所以可以接受，
// 只要把补救办法写清楚，别让人对着栈信息猜。
let asar
try {
  asar = require('@electron/asar')
} catch {
  console.error('找不到 @electron/asar —— 它是随 electron-builder 安装的。请先 `npm install`，')
  console.error('若仍缺失，改为显式安装：`npm i -D @electron/asar`。')
  process.exit(2)
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const argv = process.argv.slice(2)
const optionValue = (name) => {
  const prefix = `${name}=`
  const hit = argv.find(arg => arg.startsWith(prefix))
  return hit ? hit.slice(prefix.length) : ''
}
const editionName = optionValue('--edition') || 'counselor'
const editions = JSON.parse(readFileSync(join(root, 'src/shared/product-editions.json'), 'utf8'))
const edition = editions[editionName]
if (!edition) {
  console.error(`未知产品 edition：${editionName}`)
  process.exit(2)
}
const configName = optionValue('--config') || (editionName === 'cadre' ? 'electron-builder.cadre.yml' : 'electron-builder.yml')
const dirs = argv.filter(a => !a.startsWith('--'))
if (!dirs.length) dirs.push('release')

/**
 * 目录下所有文件，路径**相对仓库根**（正斜杠）。
 *
 * 一定要相对 root 而不是相对入参：一边 walk(dist) 得到 `assets/x.js`、
 * 一边 walk(解包目录) 得到 `dist/assets/x.js`，前缀一对不上就会把全部
 * 文件报成"本地有而包里没有"。
 */
function walk(dir, base = dir) {
  const out = []
  const rec = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name)
      if (statSync(p).isDirectory()) rec(p)
      else out.push(relative(base, p).split(sep).join('/'))
    }
  }
  rec(dir)
  return out
}

let failed = 0

/**
 * 遍历时要跳过的目录名。
 *
 * ⚠️ 这几项**必须跳过**，否则这个门禁会变成"狼来了"：
 * 跑一次测试就会在 `src/renderer/node_modules/.vite/vitest/` 下写一个 results.json，
 * 它比 dist 新 —— 于是**源码一个字没动**，检查也会报「渲染层源码比 dist 新」。
 * 一个需要人肉忽略的门禁等于没有门禁（这条是跑完测试再验证时当场发现的）。
 */
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.vite', '.cache'])

/**
 * 遍历时要跳过的**文件**：工具生成的东西，不进 bundle，也就与「dist 是不是当前源码的产物」无关。
 *
 * ⚠️ 同样是「必须有，否则变狼来了」：
 * unplugin-auto-import / unplugin-vue-components 会在 `src/renderer/` 根下生成
 * `auto-imports.d.ts` 与 `components.d.ts`，而它们是在**开发服务器或测试跑起来时**写的 ——
 * 于是 `npm run verify`（构建在最后一步）之后只要再跑一次冒烟，这两个文件就比 dist 新，
 * 检查又会报「渲染层源码比 dist 新」。
 *
 * 判据按**类型**给（`.d.ts` 一概不看）而不是按文件名：这样以后再加生成器也不会再踩一次。
 * 这个检查真正关心的是「打进 bundle 的东西有没有变」，而 `.d.ts` 一个字节都不会进 bundle。
 */
function isGeneratedFile(name) {
  return name.endsWith('.d.ts')
}

function newestMtime(dir) {
  let newest = 0
  const rec = (d) => {
    for (const name of readdirSync(d)) {
      // 点开头的（.vite/.cache/.DS_Store…）一律不看：它们是工具产物，不是渲染层源码
      if (SKIP_DIRS.has(name) || name.startsWith('.')) continue
      const p = join(d, name)
      const st = statSync(p)
      if (st.isDirectory()) rec(p)
      else if (!isGeneratedFile(name) && st.mtimeMs > newest) newest = st.mtimeMs
    }
  }
  if (existsSync(dir)) rec(dir)
  return newest
}

for (const dir of dirs) {
  const asarPath = join(root, dir, 'win-unpacked', 'resources', 'app.asar')
  if (!existsSync(asarPath)) {
    console.log(`\n## ${dir} —— 跳过：找不到 ${asarPath}`)
    continue
  }
  console.log(`\n## ${dir}`)

  const unpack = mkdtempSync(join(tmpdir(), 'verify-pkg-'))
  try {
    asar.extractAll(asarPath, unpack)
    const inPack = walk(unpack)

    // 1) 渲染层 dist/：包里每个文件都要与本地 dist 逐字节相同。
    //    文件名带内容哈希，所以"在"与"同"本来就是一件事 —— 两条都查，
    //    是为了在别人改了哈希策略时不至于一起失效。
    const distFiles = inPack.filter(p => p.startsWith('dist/'))
    const diff = []
    let same = 0
    for (const p of distFiles) {
      const local = join(root, p)
      if (!existsSync(local)) { diff.push(`${p}（本地没有）`); continue }
      if (readFileSync(join(unpack, p)).equals(readFileSync(local))) same++
      else diff.push(`${p}（内容不同）`)
    }
    // 反向也查一遍：本地 dist 有而包里没有的（改完代码忘了重新打包）
    // G-8：隐藏 sourcemap（dist/assets/*.map）刻意不进安装包，只由 CI 存档，
    // 所以反向比对时把它们排除，避免「本地有 .map、包里没有」被误报成漏打包。
    const localDist = walk(join(root, "dist"), root).filter((/** @type {string} */ p) => !p.endsWith('.map'))
    const missing = localDist.filter(p => !distFiles.includes(p))
    if (!distFiles.length) { console.log('  ✗ 渲染层 dist/：包里一个文件都没有'); failed++ }
    else report(`渲染层 dist/：${same}/${distFiles.length} 个文件逐字节相同`, diff)
    if (missing.length) { console.log(`  ✗ 本地 dist 有而包里没有：${missing.length} 个（例）${missing.slice(0, 3).join('、')}`); failed++ }

    // 2) 主进程与预加载：原样打包，逐字节比。
    for (const src of ['src/main', 'src/preload']) {
      const files = inPack.filter(p => p.startsWith(`${src}/`))
      const bad = []
      let ok = 0
      for (const p of files) {
        const local = join(root, p)
        if (!existsSync(local)) { bad.push(`${p}（本地没有）`); continue }
        if (readFileSync(join(unpack, p)).equals(readFileSync(local))) ok++
        else bad.push(`${p}（内容不同）`)
      }
      const localFiles = walk(join(root, src), root)
      const gone = localFiles.filter(p => !files.includes(p))
      if (!files.length) { console.log(`  ✗ ${src}：包里一个文件都没有`); failed++ }
      else report(`${src}：${ok}/${files.length} 个文件逐字节相同`, bad)
      if (gone.length) { console.log(`  ✗ ${src} 有而包里没有：${gone.join('、')}`); failed++ }
    }

    // 3) 演示数据生成器 v2.5.1 起改为按需加载：demo 相关 chunk **必须留在包里**，
    //    等用户点「生成演示数据」时才加载。因此「包里不该有 demo 文件」这条旧检查
    //    已过时（它会把按需 chunk 误报为可疑）。首屏是否误引入 demo 由
    //    scripts/check-bundle.mjs 与 tests/demoLazyLoading.test.js 双重守护。

    // 3a) OCR 只能保留一份：Vite 打到 dist/ 里的按需 API chunk，加 resources/ocr 下的
    //     worker/core/语言包。tesseract.js 若仍是 production dependency，electron-builder
    //     会再把 node_modules 塞进 asar（或 asar.unpacked），和 extraResources 形成重复。
    //     这类重复安装包不报错，只会让包体无缘无故变大，所以在真产物上钉住。
    const bannedOcrExact = new Set(['node_modules/tesseract.js', 'node_modules/tesseract.js-core'])
    const bannedOcrPrefixes = [
      'node_modules/tesseract.js/',
      'node_modules/tesseract.js-core/',
      'node_modules/@tesseract.js-data/'
    ]
    const asarUnpackedDir = join(root, dir, 'win-unpacked', 'resources', 'app.asar.unpacked')
    const asarUnpackedFiles = existsSync(asarUnpackedDir) ? walk(asarUnpackedDir, asarUnpackedDir) : []
    const leakedOcrPackages = [...new Set([...inPack, ...asarUnpackedFiles])]
      .filter(p => bannedOcrExact.has(p) || bannedOcrPrefixes.some(prefix => p.startsWith(prefix)))
    report('asar / asar.unpacked 中没有重复打包 tesseract.js node_modules', leakedOcrPackages)

    const packedPkgForOcr = JSON.parse(readFileSync(join(unpack, 'package.json'), 'utf-8'))
    const packedOcrDeps = Object.keys(packedPkgForOcr.dependencies || {})
      .filter(name => name === 'tesseract.js' || name.startsWith('@tesseract.js-data/'))
    report('包内 package.json 不把 OCR 库声明为生产依赖', packedOcrDeps)

    const ocrResourceDir = join(root, dir, 'win-unpacked', 'resources', 'ocr')
    const ocrResourceFiles = existsSync(ocrResourceDir) ? walk(ocrResourceDir, ocrResourceDir) : []
    const missingOcrResources = [
      'worker.min.js',
      'chi_sim.traineddata.gz',
      'eng.traineddata.gz',
      'core/package.json'
    ].filter(p => !ocrResourceFiles.includes(p))
    if (!ocrResourceFiles.some(p => p.endsWith('.wasm'))) missingOcrResources.push('core/*.wasm')
    if (!ocrResourceFiles.some(p => p.endsWith('.wasm.js'))) missingOcrResources.push('core/*.wasm.js')
    report('resources/ocr 离线 worker、中英语言包与 WASM core 齐全', missingOcrResources)
    // 3b) embedding 检索模型（P3-2-4）：B2-1 spike 已通过，bge GGUF 必须随包。
    //     检索是否真的走 embedding 由评测开关决定，但模型本体此刻就该在包里。
    const embDir = join(root, dir, 'win-unpacked', 'resources', 'embeddings')
    const embFiles = existsSync(embDir) ? readdirSync(embDir).filter(f => f.endsWith('.gguf')) : []
    report('resources/embeddings 随包一个 bge GGUF', embFiles.length ? [] : ['缺少 resources/embeddings/*.gguf'])
    const lifeGuide = join(root, dir, 'win-unpacked', 'resources', 'library', 'shared', '高性价比人生指南.html')
    report(
      '双端资料库只读固定资产随包',
      existsSync(lifeGuide) && statSync(lifeGuide).size > 1024
        ? []
        : ['缺少 resources/library/shared/高性价比人生指南.html']
    )
    // 4) 向导里的数据目录必须来自构建期的 APP_FILENAME，并与当前产品配置一致。
    //
    //    electron-builder 会把 package.json 的 name 传给 NSIS 的 APP_FILENAME；
    //    主进程则从 product-editions.json 的 userDataName 设置 userData。两者不一致
    //    时，向导会把一个不存在的目录指给用户，而卸载清数据也可能命中错误位置。
    //    注释行（行首 ;）不算 —— 只有真会被 makensis 编进去的行才算数。
    const nsh = readFileSync(join(root, 'build', 'installer.nsh'), 'utf-8')
      .split(/\r?\n/).filter(l => !/^\s*;/.test(l)).join('\n')
    //    ⚠️ tests/builderConfigs.test.js 里那条判据是它的孪生兄弟。
    const named = [...nsh.matchAll(/\$APPDATA\\(?:\$\{APP_FILENAME\}|[^\s$"\\]+)/g)].map(m => m[0])
    const knownRoleDirs = new Set([
      '$APPDATA\\${APP_FILENAME}',
      '$APPDATA\\class-cadre-workbench',
      '$APPDATA\\辅导员工作平台',
      '$APPDATA\\班干部工作平台',
      '$APPDATA\\教育工作台'
    ])
    const packed = JSON.parse(readFileSync(join(unpack, 'package.json'), 'utf-8'))
    const appName = packed.name
    if (!named.length) {
      console.log('  ✗ 向导里没找到 $APPDATA 后面的目录名 —— 判据失效，不能当成通过'); failed++
    } else if (named.some(n => !knownRoleDirs.has(n))) {
      console.log(`  ✗ 向导写死了数据目录：${[...new Set(named)].join('、')}`)
      console.log('      必须使用 APP_FILENAME，或统一包明确列出的两个角色目录。')
      failed++
    } else if (appName !== edition.userDataName) {
      console.log(`  ✗ 包内 app 名与产品配置不一致：包里是 ${appName}，配置要求 ${edition.userDataName}`)
      failed++
    } else if (packed.main !== edition.mainEntry) {
      console.log(`  ✗ 包内主进程入口与产品配置不一致：包里是 ${packed.main}，配置要求 ${edition.mainEntry}`)
      failed++
    } else {
      console.log(`  ✓ 向导数据目录使用 APP_FILENAME；包内 app 名与主进程入口符合 ${editionName}`)
    }

    // 5) 授权公钥：**包里内置的那份**必须与本机私钥配对。
    //
    //    验签是离线的：公钥在包里、私钥在卖方手上。轮换密钥时如果**先构建、后轮换**，
    //    包里留下的是旧公钥，而之后用新私钥签发的激活码在用户那里**一律验签失败** ——
    //    构建、安装、启动、界面全都正常，只有输了码才发现。
    //    这一条在打包后验，正好盖住"包里的公钥与当前密钥不一致"这半件事；
    //    工作区里那一对的配对由 scripts/check-license-keys.js 验（两道合起来才盖全）。
    //
    //    没有私钥时**跳过而不是失败**：构建不需要私钥（它在 .gitignore 里，
    //    干净 clone 上就没有），那种"验不了"不该拦住打包。
    const pubInPack = join(unpack, 'src', 'main', 'license-public.pem')
    const privLocal = join(root, 'scripts', 'license-keys', 'private.pem')
    if (!existsSync(pubInPack)) {
      console.log('  ✗ 包里没有 src/main/license-public.pem —— 主进程无法验签，任何激活码都激活不了')
      failed++
    } else if (!existsSync(privLocal)) {
      console.log('  - 授权公钥：本地没有私钥，无法比对配对（构建不需要私钥，跳过）')
    } else {
      let paired = false
      try {
        const priv = createPrivateKey(readFileSync(privLocal, 'utf8'))
        // 走的是与客户端**完全相同**的那条路径（license.js 用的是 crypto.verify('RSA-SHA256')）
        const sig = sign('RSA-SHA256', Buffer.from('license-pairing-self-check', 'utf8'), priv)
        paired = verify('RSA-SHA256', Buffer.from('license-pairing-self-check', 'utf8'), readFileSync(pubInPack, 'utf8'), sig)
      } catch (_) {
        paired = false
      }
      if (paired) {
        console.log('  ✓ 包里的授权公钥与本机私钥配对（本机签发的码在这个包里能验过）')
      } else {
        console.log('  ✗ 包里内置的授权公钥与本机私钥**不配对**')
        console.log('      这个包装上去之后，用本机私钥签发的激活码会一律提示"无效"，而安装启动全都正常。')
        console.log('      多半是"先构建、后轮换密钥"—— 重新构建一次即可（包里的旧公钥换不掉）。')
        failed++
      }
    }
  } finally {
    rmSync(unpack, { recursive: true, force: true })
  }

  // 6) 向导文字改过之后，包必须是**改完再打的**。
  //
  //    build/ 不在这份脚本比对的范围内（它比的是 dist/、src/main、src/preload，
  //    而 installer.nsh 不随包进 asar），所以"改了向导文字没重打包"这里本来一声不吭
  //    —— 交付的安装包仍会把旧话讲给用户听。判据用 mtime：electron-builder 每次
  //    都会重写 setup.exe，所以 setup.exe 比 installer.nsh 旧就一定是漏打了。
  //    （git checkout 把 mtime 刷新的情况会误报一次，代价是重打一遍包 —— 宁可误报。）
  const setup = (existsSync(join(root, dir)) ? readdirSync(join(root, dir)) : [])
    .filter(f => /setup\.exe$/i.test(f) && !/uninstaller/i.test(f))
  if (!setup.length) {
    console.log(`  - 向导文字新旧：${dir} 下没有 setup.exe（只验了 win-unpacked？跳过）`)
  } else {
    const nshTime = statSync(join(root, 'build', 'installer.nsh')).mtimeMs
    const exeTime = Math.max(...setup.map(f => statSync(join(root, dir, f)).mtimeMs))
    if (nshTime > exeTime) {
      console.log(`  ✗ 向导文字（build/installer.nsh）比安装包还新 —— 包是改文字之前打的，要重新打包`)
      console.log(`      nsh ${new Date(nshTime).toISOString()} > ${setup.join('、')} ${new Date(exeTime).toISOString()}`)
      failed++
    } else {
      console.log(`  ✓ 向导文字早于安装包（${setup.join('、')} 是改完之后打的）`)
    }
  }

  // 7) 渲染层源码改过之后，dist 必须是**改完再 build 的**。
  //
  //    第 1 项比的是「包内 dist ↔ 本地 dist」—— 两边可以完全一致却**都是旧的**。
  //    「改了 .vue 忘了 vite build」正是这种假绿灯：自检全过，包里跑的是旧界面，
  //    而安装、启动、页面全都正常，只有对着某个刚改的功能才发现它没变。
  //    判据用 mtime：src/renderer 下只要有文件比 dist/index.html 新，这份 dist
  //    就不是当前源码的产物（vite build 每次都会重写 dist/index.html）。
  //    git checkout 刷新 mtime 只会误报一次，代价是重 build 一遍 —— 宁可误报。
  const distIndex = join(root, 'dist', edition.rendererEntry)
  if (!existsSync(distIndex)) {
    console.log(`  ✗ 找不到 dist/${edition.rendererEntry} —— 还没构建当前产品`)
    failed++
  } else {
    const distTime = statSync(distIndex).mtimeMs
    const srcTime = newestMtime(join(root, 'src', 'renderer'))
    if (srcTime > distTime) {
      console.log('  ✗ 渲染层源码比 dist 新 —— dist 是改代码之前构建的，要重新构建当前产品')
      console.log(`      源码最新 ${new Date(srcTime).toISOString()} > dist/${edition.rendererEntry} ${new Date(distTime).toISOString()}`)
      failed++
    } else {
      console.log(`  ✓ 渲染层源码早于 dist（dist/${edition.rendererEntry} 是改完之后构建的）`)
    }
  }
  // 8) 更新源：resources/app-update.yml 必须在，而且指向配置里那个仓库。
  //
  //    这份文件由 electron-builder 从 publish 段生成，不在 asar 里（就在 resources/ 下）。
  //    它缺失说明 publish 又被注释掉了 —— 那样的包**装上去也永远更新不了**：客户端把状态
  //    置成 no-source，界面显示"没有内置更新地址"，用户从此收不到任何新版本，而全程没有报错。
  //    上面几项比的都是"包里的代码对不对"，这一项比的是"这个包将来还能不能更新" ——
  //    是另一类失败，必须单独拦。
  //
  //    和配置比对而不是只看存在：repo 写错同样拉不到元数据，而那种包连
  //    "没有内置更新地址"都不会说，只会一直报 error。
  const updPath = join(root, dir, 'win-unpacked', 'resources', 'app-update.yml')
  const cfgPath = join(root, configName)
  if (!existsSync(updPath)) {
    console.log('  ✗ 缺 resources/app-update.yml —— 这个包没有内置更新地址，装上去永远不会自动更新')
    console.log(`      检查 ${configName} 的 publish 段是否还在`)
    failed++
  } else {
    const want = (yamlLoad(readFileSync(cfgPath, 'utf-8')) || {}).publish || {}
    const got = yamlLoad(readFileSync(updPath, 'utf-8')) || {}
    const bad = []
    if (got.provider !== want.provider) bad.push(`provider 包里是 ${got.provider}、配置里是 ${want.provider}`)
    if (want.provider === 'generic') {
      if (got.url !== want.url) bad.push(`url 包里是 ${got.url}、配置里是 ${want.url}`)
    } else {
      if (got.owner !== want.owner) bad.push(`owner 包里是 ${got.owner}、配置里是 ${want.owner}`)
      if (got.repo !== want.repo) bad.push(`repo 包里是 ${got.repo}、配置里是 ${want.repo}`)
    }
    if (bad.length) {
      console.log(`  ✗ 更新源与 ${configName} 的 publish 不一致：${bad.join('；')}`)
      failed++
    } else {
      const src = got.provider === 'generic'
        ? `${got.provider} ${got.url}`
        : `${got.provider} ${got.owner}/${got.repo}`
      console.log(`  ✓ 更新源 = ${src}（与 ${configName} 一致）`)
    }
  }
}

function report(title, bad) {
  if (bad.length) {
    console.log(`  ✗ ${title}`)
    bad.slice(0, 20).forEach(b => console.log(`      ${b}`))
    if (bad.length > 20) console.log(`      …另有 ${bad.length - 20} 条`)
    failed++
  } else {
    console.log(`  ✓ ${title}`)
  }
}

console.log(failed ? `\n校验未通过：${failed} 项` : '\n校验通过')
process.exit(failed ? 1 : 0)
