/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 自动更新（批次五 · 7d）。
 *
 * ## 这个文件最要紧的一件事：**没有更新源时，必须说出来**
 *
 * 本项目是**离线交付**的：用户拿到的是安装包，学校那边没有服务器。所以
 * "能不能更新"完全取决于这个安装包**打包时**有没有写进更新地址
 * （electron-builder 的 `publish` → 安装目录下 `resources/app-update.yml`）。
 *
 * 没有那个文件时，最糟的做法是"检查更新"按钮点了没反应、或者永远显示
 * "已是最新版本" —— 用户会以为自己在最新版上，而实际上这条通道根本不存在。
 * 所以这里把它做成一个**明确的状态**（`no-source`），界面上照实说
 * "这个安装包没有内置更新地址"，并给出"要更新就重新装一份新包"的办法。
 *
 * ## 依赖全部注入
 *
 * `updater`（electron-updater 的 autoUpdater）、`fs`、`path`、`resourcesPath`
 * 都是参数。理由与 appIpc / backupIpc 相同：tests/autoUpdater.test.js 要能
 * 用一个假 updater 把**真实的**状态机、三档策略、失败路径跑一遍 ——
 * 真去连一个更新服务器是做不到的，而"断网时不崩、不假报成功"正是这里
 * 最需要验的东西。
 *
 * ## 状态机（status）
 *
 *   disabled    策略是 off，主动不检查
 *   idle        还没查过
 *   no-source   安装包没有内置更新地址（见上）—— 不是错误，是事实
 *   checking    正在查
 *   up-to-date  查过了，没有新版本
 *   available   有新版本，等用户决定（notify 档）
 *   downloading 正在下载（percent 在 progress 里）
 *   downloaded  下好了，等重启安装
 *   error       出错了（断网、更新源 404、签名不对……），错误信息照原样带着
 *
 * `error` 与 `no-source` 分开：前者可能只是这次网络不好，重试有用；
 * 后者重试一万次也一样，得换安装包。界面上的话术与按钮完全不同。
 */
const { routeMatches } = require('./updateRoute')

/** 把 "5.3.1" / "5.3.1.0" 拆成数字三元组；解析不出返回 null。 */
/** @param {any} raw */
function parseVersion(raw) {
  const m = String(raw == null ? '' : raw).trim().match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/)
  if (!m) return null
  return [Number(m[1]), Number(m[2] || 0), Number(m[3] || 0)]
}

/** -1 = a 更旧，1 = a 更新，0 = 相同/无法比较（不按更旧处理）。 */
/** @param {any} a
 *  @param {any} b */
function compareVersions(a, b) {
  const A = parseVersion(a)
  const B = parseVersion(b)
  if (!A || !B) return 0
  for (let i = 0; i < 3; i++) {
    if (A[i] !== B[i]) return A[i] < B[i] ? -1 : 1
  }
  return 0
}

const defaultFs = require('fs')
const defaultPath = require('path')
// 更新前备份目录的读取（2026-12-03 P1-6：install 读回校验用）。与 writeCrashReport
// 一样是纯 fs 逻辑，注入 fs 只在测试里需要——这里直接用模块级实现 + 调用方注入的 fs。
const { listPreUpdateBackups } = require('./preUpdateBackup')
// 自建更新源（第 6 期 · 修正 6）：默认什么都不做，只有部署的人显式写下地址才生效
const { readUpdateSourceOverride } = require('./updateSource')

/** 三档策略。默认 auto：装了新版本就自动下好，只在安装那一刻需要用户点一下 */
const STRATEGIES = ['auto', 'notify', 'off']
const DEFAULT_STRATEGY = 'auto'

/** 更新历史只留最近 5 条（计划里写死的要求，也是"看一眼最近装过什么"够用的量） */
const HISTORY_MAX = 5

/** 启动后多久检查（计划要求可配延迟；固定 10 秒够错开启动时的模型预热与数据装载） */
const STARTUP_DELAY_MS = 10000
/** 自动检查节流窗口：应用反复启动也最多每日一次 */
const AUTO_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000

/** 偏好文件（策略 + 跳过版本 + 历史）。放在 userData 下，与 model-pref.json 同类：机器偏好，不是业务数据 */
const PREF_FILE = 'update-pref.json'

/**
 * 找出这个安装包**自带**的更新源。
 *
 * 只看 electron-builder 生成的那个文件在不在 —— 不猜、不读环境变量、不内置
 * 任何默认地址（写死一个别人的服务器，等于把全校的安装包指向一个不受控的地址）。
 */
/** @param {any} o */
function detectSource({ fs = defaultFs, path = defaultPath, resourcesPath, isPackaged }) {
  if (!isPackaged) {
    return { ok: false, reason: 'dev', detail: '开发模式（未打包）不检查更新' }
  }
  if (!resourcesPath) {
    return { ok: false, reason: 'no-source', detail: '拿不到程序资源目录，无法确认更新地址' }
  }
  const file = path.join(resourcesPath, 'app-update.yml')
  let exists = false
  try {
    exists = fs.existsSync(file)
  } catch (_) {
    // 读不到就按"没有"处理 —— 与"文件不存在"同一个结论，不猜、不退回内置地址
  }
  if (!exists) {
    return {
      ok: false,
      reason: 'no-source',
      // 这句话是**读给辅导员听**的（设置页那一栏与更新弹窗都原样显示它）。
      // 批次九之前它写的是「resources/app-update.yml 不存在…请让打包方在
      // electron-builder 配置里写明 publish 更新源后重新打包」—— 那是说给打包方的话，
      // 而站在这个界面前面的人既不知道 yml 是什么，也不是打包的人。
      // 机制名（app-update.yml / publish）在下面代码与本文件其它注释里照旧，
      // UI 上说人话、代码里说准话。
      detail:
        '这个安装包没有内置更新地址，暂时不能自动更新。' +
        '要换新版本，请联系给你安装包的人。'
    }
  }
  return { ok: true, file }
}

/**
 * 更新说明归一成纯文本。
 *
 * electron-updater 的 `releaseNotes` 有三种形状：字符串、`[{version, note}]` 数组、
 * 或者一段 HTML（electron-builder 默认把 GitHub Release 正文整个搬过来）。
 * 一律 `String(...)` 的话，数组会变成 "[object Object]"，HTML 会在对话框里
 * 显示成一片 `<h3>` 尖括号 —— 两者都是"看起来有内容、实际是垃圾"。
 *
 * 这里只做两件不撒谎的事：把数组拼起来、把标签去掉。去不干净也不假装，
 * 界面上那一段本来就是等宽显示 + 可滚动，用户能看出它是什么。
 */
/** @param {any} raw */
function toPlainNotes(raw) {
  if (raw == null) return ''
  if (Array.isArray(raw)) {
    return raw
      .map((r) => (typeof r === 'string' ? r : (r && (r.note || r.releaseNotes)) || ''))
      .filter(Boolean)
      .join('\n')
  }
  return String(raw).replace(/<[^>]*>/g, '').trim()
}

/**
 * @param {any} file
 * @param {any} fs
 */
function readPref(file, fs) {
  try {
    const raw = fs.readFileSync(file, 'utf8')
    const v = JSON.parse(raw)
    return v && typeof v === 'object' ? v : {}
  } catch (_) {
    return {}
  }
}

/**
 * @param {any} file
 * @param {any} pref
 * @param {any} fs
 */
function writePref(file, pref, fs) {
  try {
    fs.writeFileSync(file, JSON.stringify(pref, null, 2), 'utf8')
    return true
  } catch (_) {
    return false
  }
}

/**
 * 建一个更新控制器。
 *
 * 依赖写成**一条内联形状**。几处说明：
 *
 * - `updater` 给 `Record<string, any>`：它要么是 electron-updater 的 autoUpdater、
 *   要么是测试里的**假件** —— 把 API 逐个列出来会让每个假件都缺方法。
 * - `preUpdateBackup` 要写清四个方法名：写成 `Function` 会说那个对象「缺 apply/call/bind」。
 * - `netGuard` 只需 `refuseIfOff`（联网闸门）。
 *
 * ⚠️ `netGuard` 那条说明**不以「开头**：带方括号的参数名之后紧跟全角左括号会报
 * TS1127（本期第四次遇到这条规则）。
 *
 * @param {{updater?:Record<string, any>|null, currentVersion?:string, userDataDir?:string,
 *   emit?:Function, isPackaged?:boolean,
 *   preUpdateBackup?:{mark:(version:string) => void, ready:() => boolean, state:() => any,
 *     reset:() => void}|null,
 *   resourcesPath?:string|null, setTimeout?:Function, clearTimeout?:Function, now?:Function,
 *   log?:Function, fs?:typeof import('fs'), path?:typeof import('path'),
 *   netGuard?:{refuseIfOff:(kind:string) => any}|null, env?:Record<string, any>,
   editionRoute?:{kind:'cadre'|'counselor'|'unified', url:string, channel?:string, expectedFile?:string, cacheDirName?:string}|null}} [o]
 *   updater 是 electron-updater 的 autoUpdater（或测试里的假件）；currentVersion 是 app.getVersion()；
 *   userDataDir 是偏好文件落点；emit 是状态变化回调（主进程拿它 webContents.send 给界面）；
 *   preUpdateBackup 是更新前备份的守卫（批次六 · 8a，没有备份过就不放行安装）；
 *   setTimeout/clearTimeout/now/log/fs/path 都是可注入的替身（测试用）——
 *   fs/path 的类型写成 `typeof import(…)`：它们会被原样传给同样收这个类型的底层调用，
 *   写成 `Record<string, any>` 反而在传递处报「缺 Stats / normalize…」；
 *   netGuard 是联网开关（批次八 · 8B），不传就是不管，单测与探针不受影响；
 *   env 是环境变量（只读 EDU_UPDATE_URL，第 6 期 · 修正 6）—— **默认空对象**，
 *   不传就拿不到宿主环境里那个变量（刻意如此）；index.js 会显式传 process.env。
 */
function createUpdateController({
  updater = null,
  currentVersion = '0.0.0',
  userDataDir,
  emit = () => {},
  isPackaged = false,
  resourcesPath = null,
  preUpdateBackup = null,
  netGuard = null,
  editionRoute = null,
  fs = defaultFs,
  path = defaultPath,
  /** 环境变量（只有 EDU_UPDATE_URL 会被读；**默认空对象**，测试与探针不受宿主环境干扰） */
  env = {},
  setTimeout: schedule = setTimeout,
  clearTimeout: unschedule = clearTimeout,
  now = () => new Date(),
  log = () => {}
} = {}) {
  const prefFile = userDataDir ? path.join(userDataDir, PREF_FILE) : null
  const pref = prefFile ? readPref(prefFile, fs) : {}

  let strategy = STRATEGIES.includes(pref.strategy) ? pref.strategy : DEFAULT_STRATEGY
  let skipVersion = typeof pref.skipVersion === 'string' ? pref.skipVersion : ''
  let history = Array.isArray(pref.history) ? pref.history.slice(0, HISTORY_MAX) : []
  let lastAutoCheckAt = typeof pref.lastAutoCheckAt === 'string' ? pref.lastAutoCheckAt : ''
  /** @type {any} */
  let timer = null

  /**
   * 自建更新源（第 6 期）。
   *
   * 优先级：环境变量 / userData 下的配置文件（见 updateSource.js）> 安装包内置的
   * app-update.yml。**没配就完全走原来那条**，一个字都不变 ——
   * 这条纪律来自 detectSource 的注释：不内置任何默认地址。
   */
  const override = readUpdateSourceOverride({ fs, path, userDataDir, env })
  const builtinSource = detectSource({ fs, path, resourcesPath, isPackaged })

  // 5.3.1：按「安装形态 × 角色」路由更新源。统一包（edition.json 存在）走
  // latest-unified feed；独立班委/辅导员走各自仓库。自建源优先，不参与路由校验。
  const editionRouteOk = !override.ok && !!editionRoute && typeof editionRoute === 'object' && !!editionRoute.url
  const editionRouteMismatch = editionRouteOk
    ? !routeMatches(editionRoute, { url: editionRoute.url, channel: editionRoute.channel || 'latest' })
    : false

  /** @type {any} */
  const source = override.ok
    ? { ok: true, file: builtinSource.file, url: override.url, origin: override.origin, warning: override.warning || '', channel: null, routeKind: null }
    : (builtinSource.ok && editionRouteOk)
      ? (editionRouteMismatch
        ? { ok: false, reason: 'route-mismatch', detail: '这台机器的更新源与产品角色不匹配，自动更新已停止。请用与当前产品一致的安装包更新。' }
        : { ok: true, file: builtinSource.file, url: editionRoute.url, origin: 'edition', warning: '', channel: editionRoute.channel || null, routeKind: editionRoute.kind || null })
      : builtinSource

  /**
   * 配了自建源但**写错**时，不能悄悄退回内置源（审计 L6）。
   *
   * `resolveUpdateSource` 把两种情况分得很清：`origin:'none'`（压根没配）与
   * `origin:'env'|'file'` 且带 `error`（配了但写错）。而这里原先只看 `override.ok` ——
   * 于是写错的 `EDU_UPDATE_URL` / 坏掉的 `update-source.json` 都**静默**回退到内置源，
   * `state.source.error` 一个字都没有；部署的人看到的现象是"怎么还是旧地址"，
   * 而真因（环境变量写错了）无处可查 —— 与 updateSource.js 那句"宁可报错"正相反。
   *
   * 仍然照旧用内置源（有更新总比没有强），但把这件事**带出去**：结构化字段给界面，
   * 日志给排障。
   */
  const ignoredOverride = (!override.ok && override.error)
    ? { origin: override.origin, error: override.error }
    : null
  if (ignoredOverride) log('[更新] 自建更新源被忽略，改用安装包内置源：', ignoredOverride.error)

  // 配了自建源就告诉 electron-updater 换地址。放在建控制器时做一次：
  // setFeedURL 对进程内后续的 check/download 都生效，不必每次检查重设。
  if (override.ok && updater && typeof updater.setFeedURL === 'function') {
    try {
      updater.setFeedURL({ provider: 'generic', url: override.url })
    } catch (e) {
      log('[更新] 设置自建更新源失败（仍按内置源走）：', (e && e.message) || e)
    }
  }

  // 5.3.1：没配自建源时，按「安装形态 × 角色」路由设置 feed 与频道。
  // 统一包 → latest-unified 频道（同一仓库里的 latest-unified.yml，指向统一包固定名资产）；
  // 班委独立包 → 班委仓库 latest.yml；辅导员独立包 → 辅导员仓库 latest.yml。
  if (!override.ok && editionRouteOk && !editionRouteMismatch && updater && typeof updater.setFeedURL === 'function') {
    try {
      updater.setFeedURL({ provider: 'generic', url: editionRoute.url })
      try {
        updater.channel = editionRoute.channel || 'latest'
      } catch (_) {
        // 假件/旧版 electron-updater 没有 channel 属性：不影响 URL 路由本身
      }
    } catch (e) {
      log('[更新] 设置按形态路由的更新源失败：', (e && e.message) || e)
    }
  }

  const state = /** @type {any} */ ({
    status: 'idle',
    strategy,
    currentVersion,
    available: null,   // { version, notes, releaseDate }
    progress: null,    // { percent, transferred, total, bytesPerSecond }
    error: '',
    // error 事件发生在哪个阶段（check / download / install）——渲染层文案按它区分
    // "检查更新失败"与"下载失败"（2026-12-03 P1-6）
    errorPhase: '',
    checkedAt: '',
    lastAutoCheckAt,
    // 更新源这件事照实说：能更新就是 app-update.yml 的路径，不能就是原因。
    // 配了自建源时额外带上 url 与「这个地址是谁给的」，以及 http 的加密提醒 ——
    // 用户有权知道这份包是从哪台服务器上更新下来的。
    // `ignoredOverride`：配了自建源但写错、于是被忽略时，把原因一并带出去（审计 L6）
    source: source.ok
      ? {
          ok: true,
          file: source.file || null,
          origin: override.ok ? override.origin : (source.origin === 'edition' ? 'edition' : 'builtin'),
          url: source.url || '',
          channel: source.channel || null,
          routeKind: source.routeKind || null,
          warning: override.ok ? (override.warning || '') : (source.warning || ''),
          ignoredOverride
        }
      : { ok: false, reason: source.reason, detail: source.detail, ignoredOverride },
    skipVersion
  })

  // 没有更新源 / 策略是 off —— 两种都停在"不可能有更新"的状态上，
  // 但话说得不一样：一个是"没配"（source.reason / detail 里写着是开发模式还是
  // 安装包缺 app-update.yml），一个是"你让我别查"。
  if (!source.ok) state.status = 'no-source'
  if (strategy === 'off') state.status = 'disabled'

  function snapshot() {
    // 送出去的必须是**结构化克隆得了**的普通对象（IPC 的硬要求，本项目在
    // 诊断包那次已经踩过一回）。这里全是最底层值 + 数组，见 tests 的 structuredClone 用例。
    return {
      ...state,
      available: state.available ? { ...state.available } : null,
      progress: state.progress ? { ...state.progress } : null,
      source: { ...state.source },
      history: history.map((/** @type {any} */ h) => ({ ...h }))
    }
  }

  function publish() {
    try {
      emit(snapshot())
    } catch (e) {
      log('[更新] 状态推送失败：', e)
    }
  }

  function persistPref() {
    if (!prefFile) return
    writePref(prefFile, { strategy, skipVersion, history, lastAutoCheckAt }, fs)
  }

  /**
   * @param {any} action
   * @param {any} [version]
   */
  function remember(action, version) {
    // version 只在**这次动作真的关于某个版本**时才带上。以前统一回落成
    // currentVersion，于是"策略改为 notify"这类条目后面也挂着一个 v1.0.0，
    // 历史列表看着像是升过一次级。
    const entry = /** @type {Record<string, any>} */ ({ at: now().toISOString(), action })
    if (version) entry.version = version
    history = [entry, ...history].slice(0, HISTORY_MAX)
    persistPref()
  }

  // ── updater 事件接线 ───────────────────────────────────────────────
  // 用 on 而不是 once：同一个进程里可能查多次。
  let wired = false
  function wire() {
    if (wired || !updater || typeof updater.on !== 'function') return
    wired = true
    updater.autoDownload = strategy === 'auto'
    // ⚠️ **false，且不要改回 true**（批次六 · 8a）。
    //
    // 它的含义是"下载好了、用户正常退出应用时就顺手装上"。看起来很美，但装之前
    // 必须留一份更新前备份，而**这份备份只能由渲染层做** —— 数据（学生档案、
    // 谈话记录、设置）在渲染层的 IndexedDB / localStorage 里，主进程拿不到；
    // 退出流程里也没有一个"等渲染层把备份写完"的可靠时机（进程随时可能被系统
    // 结束、被任务管理器杀掉）。开着它就等于承认"会有一部分安装是没有备份的"，
    // 而用户看到的界面却写着"更新前会自动留一份备份" —— 那是界面在撒谎。
    //
    // 关掉它的代价只有一条：auto 档下载完不会自己装上，要用户在弹窗里点一次
    // 「重启安装」（就是那一步里我们把备份做掉，然后 quitAndInstall）。
    // 拿"少点一次按钮"换"每一次安装都有备份"，是这个功能该做的取舍。
    updater.autoInstallOnAppQuit = false

    updater.on('checking-for-update', () => {
      state.status = 'checking'
      state.error = ''
      publish()
    })
    updater.on('update-available', (/** @type {any} */ info) => {
      const version = String((info && info.version) || '')
      // 5.3.1：防降级 —— 更新源给了一个比当前更旧的版本，一律拒绝（不下、不装）。
      if (compareVersions(version, currentVersion) < 0) {
        state.status = 'error'
        state.error = `更新源返回的版本 ${version} 比当前版本 ${currentVersion} 更旧，已拒绝更新`
        state.available = null
        state.progress = null
        if (updater) updater.autoDownload = false
        remember('拒绝降级更新', version)
        publish()
        return
      }
      state.available = {
        version,
        notes: toPlainNotes(info && info.releaseNotes),
        releaseDate: String((info && info.releaseDate) || '')
      }
      state.checkedAt = now().toISOString()
      // 用户点过"跳过这个版本"：照样如实告诉界面有新版本（不能假装没这回事），
      // 只是不自动下载 —— 界面据此把提示压成一行，等用户自己动手。
      //
      // ⚠️ **必须把 autoDownload 关掉**，光 `return` 是不够的：
      // electron-updater 的次序是"同步 emit update-available → 再看 autoDownload
      // 决定要不要 downloadUpdate()"，所以在监听器里改这个字段**是生效的**；
      // 不改它就等于"跳过"只跳过了状态文案，2.5–5GB 的包照下不误，
      // 而且下完还会把状态推到 downloaded（界面显示"已下载，可重启安装"）——
      // 与用户刚刚明示的意愿正好相反。
      // 下一次 check() 开头会按策略复位（新版本该自动下还是自动下）。
      if (skipVersion && version === skipVersion) {
        if (updater) updater.autoDownload = false
        state.status = 'available'
        remember('跳过', version)
        publish()
        return
      }
      if (strategy === 'auto') {
        state.status = 'downloading'
        state.progress = { percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 }
        remember('发现新版本，开始下载', version)
      } else {
        state.status = 'available'
        remember('发现新版本', version)
      }
      publish()
    })
    updater.on('update-not-available', () => {
      state.status = 'up-to-date'
      state.available = null
      state.checkedAt = now().toISOString()
      remember('检查：已是最新')
      publish()
    })
    updater.on('download-progress', (/** @type {any} */ p) => {
      const percent = Number(p && p.percent) || 0
      state.status = 'downloading'
      state.progress = {
        percent: Math.max(0, Math.min(100, percent)),
        transferred: Number((p && p.transferred) || 0),
        total: Number((p && p.total) || 0),
        bytesPerSecond: Number((p && p.bytesPerSecond) || 0)
      }
      publish()
    })
    updater.on('update-downloaded', (/** @type {any} */ info) => {
      state.status = 'downloaded'
      state.progress = state.progress ? { ...state.progress, percent: 100 } : null
      const version = String((info && info.version) || (state.available && state.available.version) || '')
      remember('下载完成，等待安装', version)
      publish()
    })
    updater.on('error', (/** @type {any} */ err) => {
      // errorPhase（2026-12-03 P1-6）：error 事件在任何阶段都可能来（检查 / 下载 /
      // 安装），此前渲染层一律显示"检查更新失败"——下载中途断网的用户会反复点
      // "检查更新"而不是重试下载。按 error 事件**到达前**的 status 判定阶段。
      const previous = state.status
      state.errorPhase = previous === 'downloading'
        ? 'download'
        : (previous === 'installing' || previous === 'downloaded' ? 'install' : 'check')
      state.status = 'error'
      // 原样带着（去掉可能很长/带堆栈的部分）：断网是 ECONNRESET、源上没有
      // 对应平台的包是 404，用户拿这句去问人或者自己判断都够用。
      state.error = String((err && err.message) || err || '未知错误')
      state.progress = null
      // 失败必须可观测（2026-12-03 P1-6）：此前 log 默认空函数、error 分支也不进
      // history —— 用户反馈"更新没反应"时，update-pref.json 与诊断日志里都查无此事。
      log('[更新] 出错（阶段：' + state.errorPhase + '）：', state.error)
      remember('更新失败', state.available && state.available.version)
      publish()
    })
  }

  /** @param {any} next */
  function setStrategy(next) {
    if (!STRATEGIES.includes(next)) return { ok: false, error: `不认识的更新策略：${next}` }
    strategy = next
    state.strategy = next
    if (updater) updater.autoDownload = next === 'auto'
    if (next === 'off') {
      cancelTimer()
      state.status = 'disabled'
      state.progress = null
    } else if (state.status === 'disabled') {
      // 从"关"改回"开"：状态回到 idle，让用户按一次检查（不自动替他查，
      // 免得他一改设置就弹出一个网络请求）。
      //
      // 没有更新源时不能留 'disabled' —— 那是"你让我别查"，而用户刚刚说的
      // 恰恰相反（改回了自动/询问）。这时正确的状态是 no-source：同一个事实，
      // 但话说得对，界面才不会显示"自动更新已关闭"。
      state.status = source.ok ? 'idle' : 'no-source'
    }
    remember(`策略改为 ${next}`)
    publish()
    return { ok: true, state: snapshot() }
  }

  /** @param {any} version */
  function setSkipVersion(version) {
    skipVersion = String(version || '')
    state.skipVersion = skipVersion
    // 取消跳过 = 恢复"自动档就该自动下载"。不在这里恢复的话，用户取消了跳过、
    // 却要等到**下一次检查**才会重新自动下载（而那可能是几天后）。
    if (updater) updater.autoDownload = strategy === 'auto'
    remember(skipVersion ? `跳过版本 ${skipVersion}` : '取消跳过版本', skipVersion)
    publish()
    return { ok: true, state: snapshot() }
  }

  /**
   * 检查更新。
   *
   * @param {{manual?:boolean}} [o] manual=true 表示用户点的。区别在**失败怎么办**：
   *   用户点的必须当场告诉他为什么（否则"点了没反应"）；
   *   启动时自动查的失败了只更新状态、不弹任何东西（断网是常态，不该一开机就报错）。
   *   （原先写成 `@param {boolean} manual` —— 位置参数式，而签名是解构，于是报
   */
  async function check({ manual = false } = {}) {
    if (strategy === 'off') {
      return { ok: false, reason: 'disabled', error: '自动更新已关闭（可在设置里打开）', state: snapshot() }
    }
    if (!source.ok) {
      // 开发模式：不报错，安静地不动
      if (source.reason === 'dev') return { ok: false, reason: 'dev', error: source.detail, state: snapshot() }
      // 路由不匹配是明确的错误（错包/错仓库），不是"没配更新源"
      if (source.reason === 'route-mismatch') {
        state.status = 'error'
        state.error = source.detail
        publish()
        return { ok: false, reason: 'route-mismatch', error: source.detail, state: snapshot() }
      }
      state.status = 'no-source'
      publish()
      return { ok: false, reason: 'no-source', error: source.detail, state: snapshot() }
    }
    const attemptedAt = now().toISOString()
    state.checkedAt = attemptedAt
    if (!manual) {
      lastAutoCheckAt = attemptedAt
      state.lastAutoCheckAt = lastAutoCheckAt
      persistPref()
    }
    // 「连接外部网络」关着就不发请求（批次八 · 8B）。
    // 位置在 source.ok **之后**：一个根本没配更新地址的包该报 no-source，
    // 报 net-off 会让人以为"打开开关就有更新了"。
    if (netGuard) {
      const refusal = netGuard.refuseIfOff('update')
      if (refusal) return { ...refusal, state: snapshot() }
    }
    if (!updater || typeof updater.checkForUpdates !== 'function') {
      state.status = 'error'
      state.error = '更新组件不可用（electron-updater 未随包提供）'
      publish()
      return { ok: false, reason: 'no-updater', error: state.error, state: snapshot() }
    }

    wire()
    /**
     * 每次检查前把 `autoDownload` 复位到当前策略。
     *
     * ⚠️ 这一行不是多余的：`update-available` 的"跳过这个版本"分支会把它**关掉**
     * （见下面那个分支的说明）。如果不在每次检查前复位，用户跳过 1.2.0 之后，
     * 后来真的发布了 1.3.0 也**永远不会再自动下载** —— 一个功能被一次跳过
     * 永久关停，而界面上看不出任何原因。
     * 复位放在 `checkForUpdates()` **之前**：electron-updater 是先同步 emit
     * `update-available`、再判断 `autoDownload`，所以监听器里改这个字段是生效的。
     */
    if (updater) updater.autoDownload = strategy === 'auto'
    try {
      await updater.checkForUpdates()
      return { ok: true, state: snapshot() }
    } catch (e) {
      const message = String((e && e.message) || e)
      state.status = 'error'
      state.error = message
      publish()
      if (manual) return { ok: false, reason: 'error', error: message, state: snapshot() }
      // 自动检查：只记日志。用户什么也没点，不该被一个弹窗打扰
      log('[更新] 启动检查失败（已忽略）：', message)
      return { ok: false, reason: 'error', error: message, state: snapshot() }
    }
  }

  async function download() {
    if (state.status === 'no-source' || !source.ok) {
      return { ok: false, reason: source.ok ? 'no-source' : source.reason, error: state.source.detail, state: snapshot() }
    }
    // 与 check() 同一道闸门、同一个位置理由（批次八 · 8B）
    if (netGuard) {
      const refusal = netGuard.refuseIfOff('update')
      if (refusal) return { ...refusal, state: snapshot() }
    }
    if (!updater || typeof updater.downloadUpdate !== 'function') {
      return { ok: false, reason: 'no-updater', error: '更新组件不可用', state: snapshot() }
    }
    wire()
    try {
      state.status = 'downloading'
      state.progress = state.progress || { percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 }
      publish()
      await updater.downloadUpdate()
      return { ok: true, state: snapshot() }
    } catch (e) {
      const message = String((e && e.message) || e)
      state.status = 'error'
      state.error = message
      publish()
      return { ok: false, reason: 'error', error: message, state: snapshot() }
    }
  }

  /**
   * 重启并安装。
   *
   * `quitAndInstall` 会**立刻**退出应用，所以这里不做任何"之后再刷新界面"的动作，
   * 也不 catch 之后报成功 —— 走到这一句要么进程没了，要么抛出（那就如实报错）。
   *
   * ## 没备份过就不给装（批次六 · 8a）
   *
   * 装之前要有更新前备份，这是这个功能的承诺。渲染层那条路会先把备份做掉
   * （写盘成功 → preUpdateBackup.mark），这里再**独立**确认一次：靠界面的
   * 自觉是不够的 —— 只要将来多出一个直接调 update:install 的入口
   * （设置页的重启按钮、某个快捷方式），承诺就破了，而且破了没有任何痕迹
   * （装是装成了，只是没有备份）。判断放在主进程，谁调都绕不过去。
   */
  function install() {
    if (state.status !== 'downloaded') {
      return { ok: false, error: '更新还没有下载完成，不能安装', state: snapshot() }
    }
    // 5.3.1：安装前再次校验（防错包 + 防降级）。主进程这一层谁调都绕不过去。
    if (source.origin === 'edition' && editionRoute && !routeMatches(editionRoute, { url: source.url, channel: source.channel || 'latest' })) {
      state.status = 'error'
      state.error = '更新源与当前产品不匹配，已取消安装'
      publish()
      return { ok: false, reason: 'route-mismatch', error: state.error, state: snapshot() }
    }
    const installingVersion = String((state.available && state.available.version) || '')
    if (installingVersion && compareVersions(installingVersion, currentVersion) < 0) {
      state.status = 'error'
      state.error = `拒绝安装更旧的版本 ${installingVersion}（当前 ${currentVersion}）`
      publish()
      return { ok: false, reason: 'downgrade', error: state.error, state: snapshot() }
    }
    if (preUpdateBackup && !preUpdateBackup.ready()) {
      return {
        ok: false,
        reason: 'no-backup',
        error: '更新前备份还没有成功，已取消安装。请先重试一次，或先用「导出全部数据」手动留一份',
        state: snapshot()
      }
    }
    // 备份读回校验（2026-12-03 P1-6）：ready() 只说明"这次运行里写过备份"（内存
    // 标记），不说明**那份文件现在还读得出来**。装下去之后如果新版起不来，回滚
    // 就全指望这份文件 —— 读不出来就别装，宁可不更新。
    if (preUpdateBackup && preUpdateBackup.ready()) {
      const latest = listPreUpdateBackups(userDataDir, { fs }).slice(0, 1)[0]
      if (!latest) {
        return {
          ok: false,
          reason: 'backup-unreadable',
          error: '更新前备份读不出来（备份目录为空），已取消安装。请先用「导出全部数据」手动留一份',
          state: snapshot()
        }
      }
      try {
        // latest.path 就是备份文件的完整路径（listPreUpdateBackups 的产物），直接读
        JSON.parse(fs.readFileSync(latest.path, 'utf8'))
      } catch (_) {
        return {
          ok: false,
          reason: 'backup-unreadable',
          error: `更新前备份「${latest.name}」无法解析，已取消安装。请先用「导出全部数据」手动留一份`,
          state: snapshot()
        }
      }
    }
    try {
      (/** @type {any} */ (updater)).quitAndInstall(false, true)
      return { ok: true, state: snapshot() }
    } catch (e) {
      const message = String((e && e.message) || e)
      state.status = 'error'
      state.error = message
      publish()
      return { ok: false, error: message, state: snapshot() }
    }
  }

  /**
   * 下一次自动检查的等待时间。
   *
   * - 从未检查过：启动延迟 10 秒，错开模型预热与数据装载；
   * - 24 小时内检查过：等到窗口结束；
   * - 超时：再等 10 秒。
   */
  function nextAutoDelayMs() {
    const last = Date.parse(lastAutoCheckAt)
    if (!Number.isFinite(last)) return STARTUP_DELAY_MS
    const remaining = AUTO_CHECK_INTERVAL_MS - Math.max(0, now().getTime() - last)
    return Math.max(STARTUP_DELAY_MS, remaining)
  }

  /** 安排下一次自动检查；到点后再判一次策略（用户可能已关闭）。 */
  function scheduleNextAutoCheck() {
    cancelTimer()
    if (strategy === 'off' || !source.ok) return
    timer = schedule(() => {
      timer = null
      if (strategy === 'off') return
      Promise.resolve(check({ manual: false }))
        .catch(() => {})
        .finally(() => {
          if (strategy !== 'off' && source.ok) scheduleNextAutoCheck()
        })
    }, nextAutoDelayMs())
    if (timer && typeof timer.unref === 'function') timer.unref()
  }

  function start() {
    scheduleNextAutoCheck()
  }

  function cancelTimer() {
    if (timer) {
      unschedule(timer)
      timer = null
    }
  }

  function dispose() {
    cancelTimer()
    if (updater && typeof updater.removeAllListeners === 'function') updater.removeAllListeners()
    wired = false
  }

  // 构建时就把 updater 接上（而不是等到第一次 check）。
  //
  // 事件是**随时可能来**的：electron-updater 自己也会在做别的事时抛 error
  // （下载中途断网是典型），一个"还没接线所以先丢掉"的事件会让界面永远停在
  // 上一次的状态上 —— 这正是本项目最怕的那种静默。check() / download() 里
  // 仍各留一次 wire() 调用，它们此时是空操作（wired 已置位），
  // 但能保证 dispose() 之后再走一遍这两条路时接线会重新挂上。
  wire()

  return {
    getState: snapshot,
    getStrategy: () => strategy,
    check,
    download,
    install,
    setStrategy,
    setSkipVersion,
    start,
    dispose
  }
}

module.exports = {
  createUpdateController,
  detectSource,
  toPlainNotes,
  compareVersions,
  STRATEGIES,
  DEFAULT_STRATEGY,
  HISTORY_MAX,
  STARTUP_DELAY_MS,
  AUTO_CHECK_INTERVAL_MS,
  PREF_FILE
}
