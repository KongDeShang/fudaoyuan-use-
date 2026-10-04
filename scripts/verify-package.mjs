/**
 * 安装包内容校验：把两个安装目录下 `win-unpacked/resources/app.asar` 里的文件
 * 与工作副本逐字节比对。
 *
 * 为什么要这一步：`electron-builder` 打包成功不代表包里是新代码 ——
 * `files` 写错一条 glob、或者 `vite build` 的产物没刷进去，出来的仍是旧包，
 * 而安装界面一切正常。2026-10-03 那次重打包就是因为"两个 release 目录都
 * 落后于 HEAD"才补做的（见问题清单 §0h）。之后再改代码，这两件事又会悄悄
 * 分家，所以用脚本钉住。
 *
 * 用法：node scripts/verify-package.mjs [目录…] [--models|--no-models]
 *   目录省略时默认验 release-online 与 release。
 *   `--models` / `--no-models` 明确说明"该目录**应不应该**带随包模型"。
 *   不传时按目录名猜（只有 release 算离线包）—— 把包构建到别的目录时
 *   一定要传，否则离线包会被判成"不该有模型"而误报失败。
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
const modelsFlag = argv.includes('--models') ? true
  : argv.includes('--no-models') ? false
    : null
const dirs = argv.filter(a => !a.startsWith('--'))
if (!dirs.length) dirs.push('release-online', 'release')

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
    const localDist = walk(join(root, "dist"), root)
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

    // 3) 演示数据不该出现在发行包里（它只在测试与"生成示例数据"里用）
    const leaked = inPack.filter(p => /^dist\/.*demo/i.test(p))
    if (leaked.length) console.log(`  ! 可疑：${leaked.join('、')}`)
  } finally {
    rmSync(unpack, { recursive: true, force: true })
  }

  // 4) 模型目录：离线包必须带、在线包必须不带
  const modelsDir = join(root, dir, 'win-unpacked', 'resources', 'models')
  const hasModels = existsSync(modelsDir)
  const expectModels = modelsFlag !== null ? modelsFlag : dir === 'release'
  const basis = modelsFlag !== null ? '由 --models/--no-models 指定' : '按目录名推断'
  const modelNote = `随包 models/ ${hasModels ? '在' : '不在'}（该${expectModels ? '在' : '不在'}，${basis}）`
  if (hasModels !== expectModels) { console.log(`  ✗ ${modelNote}`); failed++ }
  else console.log(`  ✓ ${modelNote}`)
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
