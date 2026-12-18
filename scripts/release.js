#!/usr/bin/env node
/**
 * 发布脚本（1.4）
 *
 *   npm run release                  → 门禁 + 构建 + 产物校验 + latest.yml + 说明
 *   npm run release -- --notes-only  → 只按现有产物重出 RELEASE_NOTES.md（不跑门禁、不构建、不校验）
 *
 * 流程（每步失败即中止）：
 *   1. 质量门禁：eslint . + tsc（typecheck）+ vitest run（全量）
 *   2. 构建 + 产物校验：`npm run electron:build:win`
 *      —— 校验（scripts/verify-package.mjs）串在那条脚本末尾，所以这里不再单独跑一遍
 *      （这一版之前的两包流程把校验跑了两遍：electron:build:win 里一遍、本脚本又一遍）。
 *      verify 会逐字节比对 asar，并核对这个包**将来还能不能自动更新**（app-update.yml）。
 *   3. 生成发布物：latest.yml（version / sha512 / size）+ SHA256SUMS.txt + RELEASE_NOTES.md
 *   4. 打 tag：vX.Y.Z（指向当前 HEAD；已存在且指向同一提交则跳过，指向别处则中止）
 *
 * ── 为什么这里只剩下一个包 ──────────────────────────────────────────────
 * 这里曾经构建两个包：一个把 469MB 的 0.5B 模型打进安装目录（约 672MB），
 * 一个不带（约 215MB）。删掉前者的完整理由写在 electron-builder.yml 的文件头，
 * 一句话是：那个模型只买到"叙述润色"，却要求第二条更新链 —— 两份包各要发一个
 * latest.yml，同名文件在同一个 Release 里互相覆盖，于是必须第二个仓库、
 * 第二次上传、第二轮产物校验。断网部署改走"安装包 + 手动放模型"，README 有说明。
 *
 * `--notes-only` 是为一个具体的事故加的：`release-changes.js` 是在**进程启动时**
 * require 进来的，所以「构建跑完了才想起去改本次变更列表」时，改了也进不了这一版的
 * 说明（2026-10-07 实测：包已经是新的，RELEASE_NOTES.md 里少了两条）。以前只能整个
 * 再跑一遍十五分钟，或者手工编辑一份**由脚本生成**的文件（下次生成又被覆盖）。
 *
 * 更新源（electron-updater 的 publish）：
 *   publish 段写在 electron-builder.yml 里（provider: github）→ 构建时生成
 *   resources/app-update.yml；latest.yml 由本脚本生成。两者配合完成在线更新。
 *   上传时**必须带上 .blockmap**（差分的另一半），且**旧版本的 Release 不能删**。
 */
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { changesFor, hasChanges } = require('./release-changes.js')
// 产物判定与 latest.yml 复核（第 5 期 · 补工程化缺口）：纯逻辑在那边，这里只管接
const { classifyArtifacts, verifyLatestYml, dirIo } = require('./release-artifacts.js')

const root = path.resolve(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const VERSION = pkg.version

/** 产物目录，与 electron-builder.yml 的 directories.output 一致 */
const OUT = 'release'

const argv = process.argv.slice(2)
const notesOnly = argv.includes('--notes-only')
// 方案 A：共享核心版本号 + 独立发布节奏。--counselor / --cadre 只发对应产品；都不带则两端都发。
const onlyCounselor = argv.includes('--counselor')
const onlyCadre = argv.includes('--cadre')
const releaseCounselor = !onlyCadre
const releaseCadre = !onlyCounselor

function run(cmd, args, opts = {}) {
  console.log(`\n> ${cmd} ${args.join(' ')}`)
  // Windows 下 npx / npm 是 .cmd 包装，必须 shell 执行才能找到；
  // 其它平台 shell:true 同样安全（spawnSync 会正确转义参数）。
  const r = spawnSync(cmd, args, { stdio: 'inherit', cwd: root, shell: process.platform === 'win32', ...opts })
  if (r.status !== 0) {
    console.error(`\n✗ ${cmd} 失败（exit ${r.status}）`)
    process.exit(r.status || 1)
  }
}

function sha512Base64(file) {
  return crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64')
}

/**
 * latest.yml：electron-updater 拉的就是它。
 *
 * sha512 用 **base64**（electron-updater 的约定），别写成 hex ——
 * 写成 hex 不会在构建期报错，只会在用户机器上表现为"校验失败"，那时已经太远了。
 * （SHA256SUMS.txt 那份是给人核对用的，用 hex，两者格式不同是有意的。）
 */
function latestYmlFor(files, dir) {
  const main = files.find(f => f.endsWith('-setup.exe')) || files[0]
  const stat = fs.statSync(path.join(dir, main))
  const size = stat.size
  const sha = sha512Base64(path.join(dir, main))
  return [
    'version: ' + VERSION,
    'files:',
    `  - url: ${main}`,
    `    sha512: ${sha}`,
    `    size: ${size}`,
    'path: ' + main,
    'sha512: ' + sha,
    'releaseDate: ' + new Date().toISOString()
  ].join('\n') + '\n'
}

// ── 1~2. 质量门禁 + 构建 + 产物校验 ─────────────────────────
if (notesOnly) {
  console.log('══ 只重出发布说明（--notes-only）：跳过门禁、构建与产物校验 ══')
} else {
  console.log('══ 1/3 质量门禁（eslint + typecheck + 全量单测 + 文档 + 静态策略 + 授权密钥配对）══')
  run('npx', ['eslint', '.'])
  // typecheck 只要一秒多（254/258 个 JS 文件挂了 @ts-check），覆盖面大、成本低，
  // 之前一直漏在门禁之外（P0-2）。
  run('npx', ['tsc', '-p', 'tsconfig.json'])
  run('npm', ['run', 'typecheck:strict'])
  run('npx', ['vitest', 'run'])
  // 2026-12-03（P1-7）：以下四条在 docs/operations/release-quality-gates.md §2 里
  // 列为硬门禁，但此前 release.js 没有调用——"文档说硬、脚本不跑"的假象在这里消除。
  run('npm', ['run', 'check:docs'])
  run('npm', ['run', 'check:static-policy'])
  // AI 辅导员评测硬门禁（只读路由/文案评测，不需要本地模型，exit 1 硬判）。
  run('npm', ['run', 'check:ai-counselor'])
  // 升级/同步两条自动化预检（真实覆盖安装与双机演练仍是人工项，见 runbook）。
  run('npm', ['run', 'precheck:upgrade'])
  run('npm', ['run', 'precheck:sync'])
  // E2E 硬门禁（B6-2）：本机可启动 Electron，发布前必须全量绿。
  // 自托管 CI runner 的沙箱无法启动 Electron，所以这条门禁放在**本地发布**这一环，
  // 不在 CI 里装死（CI 的 E2E 只作回归信号、continue-on-error）。
  run('npm', ['run', 'test:e2e'])
  // T-5：性能预算硬门禁——关键路径比基线慢 10% 以上直接中止发布
  // （bench:ux 与 bench:data 都自带基线文件与 exit 1 判据）。
  // 注意：基线含 Node 版本口径（.nvmrc=24.16.0 生成），跨大版本跑出的回归要先
  // 同版本重锁再判定，不能直接当代码退化（2026-12-03 审查 P1-7）。
  run('npm', ['run', 'bench:ux'])
  run('npm', ['run', 'bench:data'])
  // 放在构建**之前**：密钥不配对属于"包发出去就是废的"那类错
  // （用新私钥签的码在旧公钥的包里一律验签失败），没必要等四分钟构建完才发现。
  run('node', ['scripts/check-license-keys.js'])
  // S-2：生产依赖安全审计入发布清单。npmmirror 没有 audit 接口，必须走官方源；
  // 只查生产依赖（--omit=dev），dev 链上的已知例外见 docs/audits/dev-audit-exceptions.md。
  run('npm', ['audit', '--omit=dev', '--registry=https://registry.npmjs.org'])

  console.log('══ 2/3 构建三产物（统一包 + 辅导员更新包 + 班干部更新包）══')
  console.log('── 不含模型，模型在「本地模型」页下载 ──')
  // ADR-010 + 愿景 A3：三产物。
  //   release-unified/  统一包（教育工作台，首次安装选角色；5.3.1 起统一包装的机器用 latest-unified.yml 更新）
  //   release/          辅导员更新包（辅导员端自动更新链）
  //   release-cadre/    班干部更新包（班干部端自动更新链）
  run('npm', ['run', 'electron:build:unified'])
  // 统一包没有单独的 npm 构建包装脚本，必须在这里显式验包：
  // 包内主进程仍是辅导员入口，但 asar 必须同时包含当前 dist 与主进程文件。
  run('node', ['scripts/verify-package.mjs', 'release-unified', '--edition=counselor', '--config=electron-builder.yml'])
  if (releaseCounselor) run('npm', ['run', 'electron:build:win'])
  if (releaseCadre) run('npm', ['run', 'electron:build:cadre'])

  // 2026-12-03（P1-7）：打包产物冒烟（release-quality-gates.md §4 执行顺序里的
  // smoke / smoke:cadre）。--strict-package 保证验的是**装出来的包**——产物缺失
  // 直接失败退出，不会静默降级成开发模式冒烟（上一轮 app:edition 协议错配就是
  // 被 dev 模式冒烟掩盖的）。
  console.log('══ 2.5 打包产物冒烟（真实开窗 + 重启数据在）══')
  if (releaseCounselor) {
    run('node', ['scripts/smoke-electron.mjs', 'release', '--stage-temp', '--strict-package'])
  }
  if (releaseCadre) {
    run('npm', ['run', 'smoke:cadre'])
  }
}

// ── 3. latest.yml + 校验和 ─────────────────────────────
console.log(notesOnly ? '══ 按现有产物重出 RELEASE_NOTES.md ══' : '══ 3/3 生成 latest.yml / SHA256 / RELEASE_NOTES ══')
const outDir = path.join(root, OUT)
const exeAll = (fs.existsSync(outDir) ? fs.readdirSync(outDir) : [])
  .filter(f => f.endsWith('.exe') && !f.includes('uninstaller'))
/**
 * 只认**产物名里带当前版本号**的那些。
 *
 * 产物名是 `${productName}-${version}-setup.exe`（见 electron-builder.yml 的 artifactName）。
 * 之所以要按版本号筛一遍：**改了 version 却忘了重新构建**时，release/ 里躺着的是上一个
 * 版本的安装包 —— 而发布说明里那条上传命令用的是 `release/*.exe`，会把旧包一起传上去；
 * latest.yml 也会照旧包生成（版本号与内容对不上，客户端要么收不到更新、要么拉到错位的文件）。
 * 2026-02 从 2.0.0 升到 2.1.0 时就正好是这个状态，所以在脚本里拦住。
 */
// ⚠️ 这里原来判「是不是本版本的包」用的是 `名字.includes(版本号)` —— 子串匹配。
// 版本 2.2.0 时，一个叫 edu-workbench-12.2.0-setup.exe 的**旧包**里也含 2.2.0，
// 于是被当成当前产物：latest.yml 照着旧包生成，版本号与内容对不上，
// 而这件事只有在**用户那边**更新失败时才看得出来。改成整名精确匹配。
// 顺带修掉一个假警告：脚本自己生成的固定名副本里没有版本号，原来下一次跑就会被
// 报成「不属于本版本的安装包」。
const { current: exe, stable, foreign } = classifyArtifacts(exeAll, VERSION)

if (stable.length) {
  console.log(`（固定名副本 ${stable.join('、')} 不算外来产物 —— 它由本脚本生成，供落地页使用）`)
}

if (foreign.length) {
  console.warn(`⚠️ ${OUT}/ 里有不属于 v${VERSION} 的安装包：${foreign.join('、')}`)
  console.warn('   发布说明里的上传命令已按版本号点名；不要改成通配符，否则会混进旧版本。')
}

/**
 * 体积从产物**实算**，不写死。
 *
 * 写死一个"约 XXXMB"的后果是它每次加功能都会悄悄过期，而说明里的数字没人会去核对
 * （最初写的"约 215MB"，加了两个批次之后真实值已经是 248MB）。
 */
const exeBytes = exe.reduce((n, f) => n + fs.statSync(path.join(outDir, f)).size, 0)
const exeLine = exe.length
  ? `${exe.join(', ')}（约 ${Math.round(exeBytes / 1024 / 1024)}MB）`
  : '（未找到）'

if (!exe.length) {
  console.warn(`⚠️ ${OUT}/ 里没有 v${VERSION} 的安装包 —— 发布物不完整（latest.yml 不会生成）`)
  if (foreign.length) console.warn(`   先重新构建（npm run electron:build:win），或删掉那些旧产物。`)
} else {
  // --notes-only 也会重出 latest.yml / SHA256 / 固定名副本：这三样必须始终指向
  // 当前 release/ 里的安装包。此前只在完整发布时生成，手工构建后再补说明时，
  // SHA256SUMS 与落地页固定名副本会悄悄停在上一个版本。
  // ⚠️ 写完不复核等于没写：指的文件在不在、size/sha512 对不对、差分的另一半
  //（.blockmap）有没有生成 —— 这三样缺一样**自动更新就断了**，而且断在用户那边。
  // 复核不过直接中止：发一个坏 latest.yml 比不发更糟（客户端会拉到错位的文件）。
  const ymlText = latestYmlFor(exe, outDir)
  const check = verifyLatestYml({ text: ymlText, version: VERSION, io: dirIo(outDir) })
  if (!check.ok) {
    console.error('\n✗ latest.yml 复核没过 —— 自动更新会断在用户那边：')
    for (const p of check.problems) console.error('   · ' + p)
    process.exit(1)
  }
  fs.writeFileSync(path.join(outDir, 'latest.yml'), ymlText)
  fs.writeFileSync(path.join(outDir, 'SHA256SUMS.txt'), exe.map(f =>
    `${crypto.createHash('sha256').update(fs.readFileSync(path.join(outDir, f))).digest('hex')}  ${f}`).join('\n') + '\n')
  // ── 额外产出一份"固定名"安装包，供网页"始终下载最新" ─────────────────────
  // artifactName 里的 ${version} 是差分更新的锚点，不能去掉；于是这里再复制一份
  // 不带版本号的副本（仅 win），让推广页链接永远指向最新版：
  //   https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/edu-workbench-setup.exe
  // 版本化名用于自动更新（latest.yml 指向它）；固定名副本只服务落地页，互不干扰。
  const STABLE = 'edu-workbench-setup.exe'
  const src = path.join(outDir, exe[0])
  const dst = path.join(outDir, STABLE)
  if (src !== dst) { fs.copyFileSync(src, dst); console.log(`已生成固定名副本 ${STABLE}（供网页"始终下载最新"）`) }
  // 统一包固定名副本：落地页「下载统一安装包」直链。
  // 5.3.1 起统一包装的机器也走这份资产自动更新（latest-unified.yml），
  // 所以固定名副本必须从 release-unified 的最终构建逐字节复制，并配自己的 feed。
  const UNIFIED_STABLE = 'edu-workbench-unified-setup.exe'
  const unifiedSrc = path.join(root, 'release-unified', `edu-workbench-${VERSION}-setup.exe`)
  const unifiedDst = path.join(outDir, UNIFIED_STABLE)
  if (fs.existsSync(unifiedSrc) && unifiedSrc !== unifiedDst) {
    fs.copyFileSync(unifiedSrc, unifiedDst)
    console.log(`已生成统一包固定名副本 ${UNIFIED_STABLE}（落地页直链 + 统一包自动更新）`)
  }
  if (fs.existsSync(unifiedDst)) {
    const unifiedYml = latestYmlFor([UNIFIED_STABLE], outDir)
    // 统一包 feed 不要求差分产物：统一包 5.3.1 起才参与自动更新，没有历史 blockmap，
    // 老版本统一包机器走全量下载即可（blockmap 只影响差分，不影响能否更新）。
    const unifiedCheck = verifyLatestYml({ text: unifiedYml, version: VERSION, io: dirIo(outDir), expectBlockmap: false })
    if (!unifiedCheck.ok) {
      console.error('\n✗ latest-unified.yml 复核没过 —— 统一包机器的自动更新会断：')
      for (const prob of unifiedCheck.problems) console.error('   · ' + prob)
      process.exit(1)
    }
    fs.writeFileSync(path.join(outDir, 'latest-unified.yml'), unifiedYml)
    console.log('已生成 latest-unified.yml（统一包机器的自动更新 feed）')
  }
  console.log(`${OUT}/latest.yml 与 SHA256SUMS.txt 已生成`)
}

// ── 班委端独立更新包（release-cadre → fudaoyuan-cadre-releases）──────────
// 存量班委端安装靠这条更新源；统一包只解决"首次下载安装"，不合并两条更新链。
let cadreExeLine = '（未找到）'
{
  const cadreOut = 'release-cadre'
  const cadreDir = path.join(root, cadreOut)
  const cadreAll = (fs.existsSync(cadreDir) ? fs.readdirSync(cadreDir) : [])
    .filter(f => f.endsWith('.exe') && !f.includes('uninstaller'))
  const { current: cadreExe, stable: cadreStable, foreign: cadreForeign } =
    classifyArtifacts(cadreAll, VERSION, { stableName: 'class-cadre-workbench-setup.exe', exactPrefix: 'class-cadre-workbench' })
  if (cadreStable.length) console.log(`（班委端固定名副本 ${cadreStable.join('、')} 不算外来产物）`)
  if (cadreForeign.length) console.warn(`⚠️ ${cadreOut}/ 里有不属于 v${VERSION} 的安装包：${cadreForeign.join('、')}`)
  if (!cadreExe.length) {
    console.warn(`⚠️ ${cadreOut}/ 里没有 v${VERSION} 的班委端安装包 —— 班委端更新链缺发布物`)
  } else {
    const cadreBytes = cadreExe.reduce((n, f) => n + fs.statSync(path.join(cadreDir, f)).size, 0)
    cadreExeLine = `${cadreExe.join(', ')}（约 ${Math.round(cadreBytes / 1024 / 1024)}MB）`
    const cadreYml = latestYmlFor(cadreExe, cadreDir)
    const cadreCheck = verifyLatestYml({ text: cadreYml, version: VERSION, io: dirIo(cadreDir) })
    if (!cadreCheck.ok) {
      console.error('\n✗ 班委端 latest.yml 复核没过 —— 班委端自动更新会断：')
      for (const p of cadreCheck.problems) console.error('   · ' + p)
      process.exit(1)
    }
    fs.writeFileSync(path.join(cadreDir, 'latest.yml'), cadreYml)
    fs.writeFileSync(path.join(cadreDir, 'SHA256SUMS.txt'), cadreExe.map(f =>
      `${crypto.createHash('sha256').update(fs.readFileSync(path.join(cadreDir, f))).digest('hex')}  ${f}`).join('\n') + '\n')
    const cadreStableSrc = path.join(cadreDir, cadreExe[0])
    const cadreStableDst = path.join(cadreDir, 'class-cadre-workbench-setup.exe')
    if (cadreStableSrc !== cadreStableDst) {
      fs.copyFileSync(cadreStableSrc, cadreStableDst)
      console.log('已生成班委端固定名副本 class-cadre-workbench-setup.exe')
    }
    console.log(`${cadreOut}/latest.yml 与 SHA256SUMS.txt 已生成`)
  }
}

// 「本次变更」按版本号从 scripts/release-changes.js 取 —— 写死的列表会随着
// 版本号升上去而悄悄过期（2026-10-06 实测：包已是 2.0.0，说明里还是 1.1–1.4 的功能）。
if (!hasChanges(VERSION)) {
  console.warn(`⚠️ scripts/release-changes.js 里没有 ${VERSION} 的「本次变更」——` +
    '发布说明会写成"待填写"，别就这么发出去。')
}

/**
 * 「构建时间」说的是**这些包是什么时候构建出来的**，不是这份说明什么时候生成。
 *
 * 正常发布时两者本来就隔几分钟，写当前时间够用；`--notes-only` 时必须用产物
 * 本身的 mtime —— 重出一次说明就把它改成现在，等于把一份半小时前构建的包
 * 说成刚出炉。
 */
function buildTimeLabel () {
  if (notesOnly) {
    const stamps = exe.map(f => fs.statSync(path.join(outDir, f)).mtimeMs)
    if (stamps.length) return new Date(Math.max(...stamps)).toLocaleString('zh-CN')
  }
  return new Date().toLocaleString('zh-CN')
}

/**
 * 从 builder 配置里读「这个包该发到哪个 GitHub 仓库」。
 *
 * 不在这里再抄一份 owner/repo：那会变成第二份真相，而它的错法很隐蔽 ——
 * 发布说明里写着 A 仓、真正生成 app-update.yml 的是 B 仓，用户拉的还是 B。
 */
function publishRepoOf(cfgFile) {
  try {
    const yaml = require('js-yaml')
    const cfg = yaml.load(fs.readFileSync(path.join(root, cfgFile), 'utf8')) || {}
    const p = cfg.publish || {}
    if (p.owner && p.repo) return `${p.owner}/${p.repo}`
    // generic 源（国内加速镜像）：owner/repo 不在 publish 段里，从 url 的镜像前缀解析，
    // url 形如 https://gh-proxy.com/https://github.com/<owner>/<repo>/releases/latest/download/
    if (typeof p.url === 'string') {
      const m = p.url.match(/github\.com\/([^/]+)\/([^/]+)\/releases/)
      if (m) return `${m[1]}/${m[2]}`
    }
    return null
  } catch (_) {
    return null
  }
}

const repo = publishRepoOf('electron-builder.yml')
const cadreRepo = publishRepoOf('electron-builder.cadre.yml')

// A-3：班内同步的验收口径——真机签字前一律「预览」，签字后改成「已真机验收」并注明日期/场景。
// 验收执行见 docs/operations/cadre-collab-two-machine-checklist.md（场景 1–25）。
const SYNC_ACCEPTANCE = '预览（尚未真机签字；验收清单见 docs/operations/cadre-collab-two-machine-checklist.md）'

const notes = [
  `# 辅导员工作平台 v${VERSION} 发布说明`,
  '',
  `- 版本：${VERSION}`,
  `- 构建时间：${buildTimeLabel()}`,
  '',
  '## 班内同步验收状态',
  `- ${SYNC_ACCEPTANCE}`,
  '',
  '## 安装包',
  `- 不含模型：${exeLine}`,
  '- 模型在「本地模型」页下载到用户目录；断网机器可把 .gguf 拷到',
  '  `%APPDATA%\\edu-workbench\\models\\<档位>\\` 手动安装（目录名是 package.json 的 name）。',
  '',
  '## 统一包（首次安装）',
  `- 统一包：\`release-unified/edu-workbench-${VERSION}-setup.exe\`（品牌「教育工作台」，安装时选角色）。`,
  '- 首次安装用统一包；统一包装的机器**继续用统一包更新**（latest-unified.yml → edu-workbench-unified-setup.exe，安装器保留已选角色），独立包装的机器走各自产品更新包。',
  '',
  '## 本次变更',
  ...changesFor(VERSION).map((line) => `- ${line}`),
  '',
  '## 更新源（GitHub Releases）',
  `把版本化安装包、blockmap、latest.yml、两个固定名安装包和 SHA256SUMS 六项资产一起上传到 ${repo || '（electron-builder.yml 里没读到 publish.repo）'} 的 Release：`,
  '',
  '```',
  `gh release create v${VERSION} --repo ${repo || '<owner>/<repo>'} --notes-file RELEASE_NOTES.md \\`,
  `  ${OUT}/edu-workbench-${VERSION}-setup.exe ${OUT}/latest.yml ${OUT}/edu-workbench-${VERSION}-setup.exe.blockmap \\`,
  `  ${OUT}/edu-workbench-setup.exe ${OUT}/edu-workbench-unified-setup.exe ${OUT}/latest-unified.yml ${OUT}/SHA256SUMS.txt`,
  '```',
  '',
  '- 缺最新版本的 latest.yml → 客户端查不到更新（状态变成 no-source）；',
  `- 缺 .blockmap → 差分下载静默退化成全量下载（约 ${exe.length ? Math.round(exeBytes / 1024 / 1024) : '完整包'}MB，用户白下）；`,
  '- 缺固定名安装包 → 落地页“始终下载最新”链接 404；',
  '- 缺 SHA256SUMS.txt → 用户无法在下载前核对安装包；',
  '- **不要删除旧版本的 Release** —— 旧 blockmap 是差分下载的另一半。',
  '',
  '## 班委端更新源（独立，不合并）',
  `把班委端安装包同样上传到 ${cadreRepo || '（electron-builder.cadre.yml 里没读到 publish.repo）'} 的 Release（存量班委端安装靠它更新）：`,
  '',
  '```',
  `gh release create v${VERSION}-cadre --repo ${cadreRepo || '<owner>/<repo>'} --title "班干部工作平台 v${VERSION}" \\`,
  `  release-cadre/class-cadre-workbench-${VERSION}-setup.exe release-cadre/latest.yml \\`,
  `  release-cadre/class-cadre-workbench-${VERSION}-setup.exe.blockmap release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt`,
  '```',
  '',
  '## 网页下载链接',
  `- 推广页「下载统一安装包」固定指向 \`releases/latest/download/edu-workbench-unified-setup.exe\`（本脚本生成的统一包固定名副本）—— 永远是最新版。`,
  `- 辅导员更新包固定名副本 \`edu-workbench-setup.exe\` 仍保留，供存量辅导员的下载入口使用。`,
  `- 自动更新仍走版本化安装包（\`latest.yml\` 指向），两者互不干扰。`
].join('\n')
fs.writeFileSync(path.join(root, 'RELEASE_NOTES.md'), notes + '\n')
console.log('RELEASE_NOTES.md 已生成')

const cadreNotes = [
  `# 班干部工作平台 v${VERSION} 发布说明`,
  '',
  `- 版本：${VERSION}`,
  `- 构建时间：${buildTimeLabel()}`,
  `- 安装包：${cadreExeLine}`,
  '',
  '## 本次变更',
  ...changesFor(VERSION).map((line) => `- ${line}`),
  '',
  '## 更新方式',
  `- 统一安装包选「班干部工作平台」安装的机器，继续通过 latest-unified.yml 更新，并保留已选角色。`,
  `- 独立班干部安装包通过 ${cadreRepo || '（electron-builder.cadre.yml 里没读到 publish.repo）'} 的 latest.yml 更新。`,
  '- 更新与覆盖安装保留本机班级、成员、业务数据、授权和本地模型。',
  '',
  '## 上传命令',
  '```',
  `gh release create v${VERSION}-cadre --repo ${cadreRepo || '<owner>/<repo>'} --title "班干部工作平台 v${VERSION}" \\`,
  `  release-cadre/class-cadre-workbench-${VERSION}-setup.exe release-cadre/latest.yml \\`,
  `  release-cadre/class-cadre-workbench-${VERSION}-setup.exe.blockmap \\`,
  '  release-cadre/class-cadre-workbench-setup.exe release-cadre/SHA256SUMS.txt',
  '```'
].join('\n')
fs.writeFileSync(path.join(root, 'RELEASE_NOTES_CADRE.md'), cadreNotes + '\n')
console.log('RELEASE_NOTES_CADRE.md 已生成')

// 5.3.1：发布资产一致性门禁（固定名副本哈希比对 + 三份 feed 检查）。不过就中止。
run('node', ['scripts/check-release-assets.mjs'])

// ── 4. 打 tag（P0-1）────────────────────────────────────────
/**
 * 发布必须留下一个可回指的 tag：336 个提交里，版本此前只活在 commit 信息里，
 * 想找回"v2.4.1 到底是哪一刻"只能靠翻日志。tag 是自动更新的锚点，
 * 也是出问题时的回退坐标 —— 发错版本恰是本项目历史高发事故。
 *
 * `--notes-only` 不参与：它只是按现有产物重出说明，不是一次发布。
 * 已存在同名 tag 时：指向当前 HEAD → 跳过（幂等重跑）；指向别处 → **中止**
 * （意味着这次的包与 tag 指向的代码不是同一份，不能静默续跑）。
 */
if (!notesOnly && process.env.RELEASE_SKIP_TAG !== '1') {
  const tag = `v${VERSION}`
  const git = (args2) => spawnSync('git', args2, { cwd: root, encoding: 'utf8' })
  const head = git(['rev-parse', 'HEAD']).stdout.trim()
  const dirty = git(['status', '--porcelain']).stdout.trim()
  if (dirty) console.warn('⚠️ 工作区有未提交改动，tag 打在 HEAD 上 —— 确认发布内容已全部提交。')

  const existing = git(['rev-list', '-n', '1', tag])
  if (existing.status === 0) {
    const at = existing.stdout.trim()
    if (at === head) {
      console.log(`tag ${tag} 已存在且指向当前提交，跳过`)
    } else {
      console.error(`\n✗ tag ${tag} 已存在但指向 ${at.slice(0, 7)}，与当前 HEAD（${head.slice(0, 7)}）不一致。`)
      console.error('   不能静默续跑：它意味着这次的包与 tag 指向的代码不是同一份。')
      process.exit(1)
    }
  } else {
    const mk = git(['tag', '-a', tag, '-m', `release ${tag}`])
    if (mk.status !== 0) {
      console.error(`\n✗ 打 tag 失败：\n${mk.stderr || ''}`)
      process.exit(1)
    }
    console.log(`已打 tag ${tag}（指向 ${head.slice(0, 7)}）`)
  }

  // 推送 tag：失败**不中止**（常见于无网络 / 未配凭据；产物已在本地，手动补推即可）。
  // 只推这一个 tag，不动 master —— 分支的推送时机由发布人自己掌握。
  const remotes = git(['remote']).stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  if (remotes.includes('origin')) {
    const push = git(['push', 'origin', tag])
    if (push.status === 0) console.log('已推送 tag 到 origin')
    else console.log(`⚠️ tag 推送失败（不影响本地产物，可稍后手动 push）：${String(push.stderr || '').trim().split('\n').pop()}`)
  } else {
    console.log('⚠️ 未配置 origin 远端，tag 只存在本地')
  }
}

console.log(notesOnly ? '══ 完成（只重出了发布说明）══' : '══ 完成 ══')
console.log('发布物：')
console.log(`  - release-unified/（统一安装包，首次安装选角色）`)
if (releaseCounselor) console.log(`  - ${OUT}/（辅导员更新包${notesOnly ? '' : ' + latest.yml + SHA256SUMS.txt'}）`)
if (releaseCadre) console.log(`  - release-cadre/（班干部更新包${notesOnly ? '' : ' + latest.yml + SHA256SUMS.txt'}）`)
console.log('  - RELEASE_NOTES.md / RELEASE_NOTES_CADRE.md')
