/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 一键导出诊断包（批次四 · 4C）。
 *
 * ── 与已有的 `app:diagnostics`（一个 txt）是什么关系 ──────────────
 * 那个是**一句话版本**：环境 + 目录占用 + 崩溃报告尾部，给人扫一眼。
 * 这个诊断包是**一整个压缩包**：把上面那份报告，加上机器信息、脱敏后的
 * 操作日志、界面报错、数据条数、模型信息、设置摘要，分成几个文件装进去 ——
 * 因为排查一个"某台机器上才复现"的问题，需要的是这几样东西同时在场。
 * 两者并存，不互相替代：txt 适合贴在聊天窗口里，zip 适合整个发过来。
 *
 * ── 隐私：这份包会离开这台机器 ──────────────────────────────────
 * 所以"导出什么"是按**白名单**定的，不是按黑名单排除的：
 *   · 操作日志：字段名 / 动作 / 时间 / 模块留着，**值全部脱敏**（见 desensitize.js）
 *   · 数据：只有**条数**，没有任何一条记录
 *   · 设置：按键逐个判断，授权/密钥类整个不导出；字符串值过一遍兜底扫描；
 *     数组与对象只记"有几项"，不导出内容（`settings.classes` 这类列表
 *     本身不算隐私，但"知道配了 6 个班"和"知道配了哪 6 个班"对排查的
 *     帮助差不多，而后者是没必要多给的东西）
 *   · 界面报错：消息与栈过一遍兜底扫描
 * README.txt 里把这几句对着用户再写一遍 —— 用户在点"确定导出"之前有权
 * 知道自己的文件里到底装了什么。
 */
const { makeZip } = require('./zip')
const { desensitizeLogs, maskText } = require('./desensitize')
const { buildDiagnosticsReport } = require('./diagnostics')

/** 包内格式版本。以后加减文件时改它，好让读的人知道该怎么解析 */
const PACKAGE_SCHEMA_VERSION = 1

/** 包里最多装多少条操作日志 —— 报告是用来查问题的，不是用来搬家的 */
const MAX_LOGS_IN_PACKAGE = 500

const APP_NAME = '辅导员工作平台'

/** 设置项里出现这些词就**整个不导出**（连值带键都不写） */
const SECRET_KEY_RE = /(license|secret|token|password|passwd|credential|key$|授权|激活|密钥|密码|口令|注册码)/i

const pad2 = (/** @type {any} */ n) => String(n).padStart(2, '0')

/** 文件名里的时间戳：20261004_120000（本地时间，用户看文件名就知道什么时候导的） */
/** @param {any} now */
function stampFor(now) {
  return `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_`
    + `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`
}

/** 诊断包文件名：诊断包_辅导员工作平台_v1.1.0_20261004_120000.zip */
/** @param {{version?:string, now?:Date}} [o] */
function packageFileName({ version, now = new Date() } = {}) {
  const v = String(version || '0.0.0').replace(/^v/i, '')
  return `诊断包_${APP_NAME}_v${v}_${stampFor(now)}.zip`
}

/**
 * 带意见反馈的诊断包，名字换成「反馈包」。
 *
 * 内容其实一样（反馈包 = 诊断包 + 反馈.txt + 截图/），但**文件名必须不同**：
 * 用户手里会同时有这两种包，都叫"诊断包"的话，发给技术支持时他自己都分不清
 * 哪个带了截图。
 */
/** @param {{version?:string, now?:Date}} [o] */
function feedbackPackageFileName({ version, now = new Date() } = {}) {
  const v = String(version || '0.0.0').replace(/^v/i, '')
  return `反馈包_${APP_NAME}_v${v}_${stampFor(now)}.zip`
}

/* ────────────────────────────── 设置摘要 ────────────────────────────── */

/**
 * 单个设置项 → 可以导出的形式。
 *
 * 字符串过**兜底扫描**（把混在路径/备注里的手机号、长数字打掉）；数组与对象
 * 只给"有几项"。设置里最危险的两处是 `backupDir`（含 Windows 用户名）和
 * 将来可能出现的授权字段 —— 前者留着（排查备份失败全靠它），后者由
 * `SECRET_KEY_RE` 整个挡在门外。
 * @param {any} value
 */
function safeSettingValue(value) {
  if (value == null) return value
  if (Array.isArray(value)) return `[数组 ${value.length} 项]`
  if (typeof value === 'object') return `[对象 ${Object.keys(value).length} 键]`
  if (typeof value === 'string') return maskText(value)
  return value
}

/**
 * 设置摘要：`{ 配置项: {...}, 未导出: [...] }`。
 *
 * 「未导出」那一份**要写出来**而不是悄悄跳过：用户看到摘要里少了授权相关的
 * 几项，应该能读到一句"这几项按设计不导出"，而不是以为导出漏了。
 * @param {any} settings
 */
function summarizeSettings(settings) {
  const src = settings && typeof settings === 'object' ? settings : {}
  /** @type {Record<string, any>} */
  const out = {}
  const skipped = []
  for (const [k, v] of Object.entries(src)) {
    if (SECRET_KEY_RE.test(k)) {
      skipped.push(k)
      continue
    }
    out[k] = safeSettingValue(v)
  }
  return { 导出时间: null, 配置项: out, 按设计未导出: skipped }
}

/* ────────────────────────────── README ────────────────────────────── */

/**
 * @param {{version?:string, tierLabel?:string, now?:Date, counts?:Record<string, any>,
 *   withFeedback?:boolean, screenshotCount?:number}} o
 */
function buildReadme({ version, tierLabel, now = new Date(), counts, withFeedback = false, screenshotCount = 0 }) {
  const L = []
  L.push(`${APP_NAME} · 诊断包`)
  L.push('')
  L.push(`应用版本：${version || '-'}${tierLabel ? `（${tierLabel}）` : ''}`)
  L.push(`导出时间：${now.toISOString()}`)
  L.push(`包内格式版本：${PACKAGE_SCHEMA_VERSION}`)
  L.push('')
  L.push('════ 这份包里有什么 ════')
  if (withFeedback) {
    L.push('  反馈.txt            用户填写的反馈内容（类型 / 描述 / 联系方式 / 环境）')
    if (screenshotCount > 0) L.push(`  截图/               随反馈附上的 ${screenshotCount} 张截图`)
  }
  L.push('  诊断报告.txt        给人看的总览：运行环境、目录占用、崩溃与界面报错')
  L.push('  app-info.json       应用信息（版本、档位、是否打包、各运行时版本）')
  L.push('  system-info.json    机器信息（系统、CPU、内存、数据目录占用）')
  L.push('  operation-logs.json 最近的操作日志（字段名保留、字段值已脱敏）')
  L.push('  error-logs.json     界面运行期错误（消息与调用栈）')
  L.push('  data-stats.json     各模块的**条数**统计')
  L.push('  model-info.json     本地模型文件清单与当前档位')
  L.push('  settings-summary.json 配置摘要（授权类配置按设计不导出）')
  L.push('')
  L.push('════ 这份包里没有什么 ════')
  L.push('  ✗ 学生姓名、学号、身份证号、电话、成绩、处分等具体数据')
  L.push('  ✗ 谈话记录、心理记录、家庭情况等记录正文')
  L.push('  ✗ 政策文件内容')
  L.push('  ✗ 授权码 / 密钥 / 口令')
  L.push('')
  L.push('操作日志里学生的姓名、学号、电话、身份证号都做过打码（如「张*三」'
    + '「2024****01」），日志里的字段值同样处理。')
  L.push('数据统计只含条数（例如「学生 512 人」），不含任何一条记录的内容。')
  if (withFeedback) {
    L.push('')
    L.push('反馈.txt 由使用者手写，应用没有改动它 —— 里面写没写学生信息，取决于填写的人。')
  }
  L.push('')
  L.push(withFeedback
    ? '截图是随反馈一起附上的（在 截图/ 目录），应用没有自动截图。'
    : '本版本未自动采集界面截图（没有 screenshots 目录），不是导出失败。')
  L.push('')
  L.push('════ 怎么用 ════')
  L.push('把整个 zip 原样发给开发者即可，不需要解压、不需要挑文件。')
  if (counts && Object.keys(counts).length) {
    L.push('')
    L.push('════ 这次导出时的数据规模 ════')
    for (const [k, v] of Object.entries(counts)) L.push(`  ${k}: ${v}`)
  }
  L.push('')
  return L.join('\n')
}

/* ────────────────────────────── 组装 ────────────────────────────── */

/**
 * 拼出包内所有文件。
 *
 * 全是**纯数据进、纯数据出**：不读磁盘、不看时钟（`now` 由调用方给）。
 * 这样单测能对着同一个输入断言输出，也让"包里到底装了什么"是读一遍
 * 这个函数就能回答的问题。
 *
 * 选项写成**一条内联形状**，字段全可选（签名是 `= {}`），几处"xxInfo"是**数据袋**：
 * 它们的内容由各自的采集方决定，写 `{object}` 会让 `appInfo.activated` 这类取值全报错。
 *
 * @param {{now?:Date, version?:string, appInfo?:Record<string, any>,
 *   systemInfo?:Record<string, any>, mainInfo?:Record<string, any>,
 *   rendererInfo?:Record<string, any>, logs?:any[], settings?:object,
 *   modelInfo?:object, feedback?:Record<string, any>|null}} [p]
 *   version 是应用版本；appInfo 是应用侧信息（档位、运行时版本…）；
 *   systemInfo 是机器侧信息（系统、CPU、内存）；mainInfo 交给 buildDiagnosticsReport；
 *   rendererInfo 是界面侧信息（当前页、存储状态、报错）；
 *   logs 是操作日志（**未脱敏的原件**，在这里脱敏）；settings 是原始设置对象；
 *   modelInfo 是模型清单。
 * @returns {Array<{name:string, data:string}>}
 */
function buildPackageEntries({
  now = new Date(),
  version = '',
  appInfo = {},
  systemInfo = {},
  mainInfo = {},
  rendererInfo = {},
  logs = [],
  settings = {},
  modelInfo = {},
  feedback = null
} = {}) {
  const counts = (rendererInfo && rendererInfo.counts) || {}
  const tierLabel = appInfo.tierLabel || ''

  // 用户在反馈对话框里**取消勾选**了「附带诊断信息」：那就只打反馈本身。
  // 这不是"少写几个文件"的小事 —— 勾选框是给用户的一个承诺，
  // 承诺"不勾就不带系统信息"，却照样把日志与报错装进去，就是骗他。
  if (feedback && typeof feedback === 'object' && feedback.includeDiagnostics === false) {
    return feedbackEntries(feedback)
  }

  const settingsSummary = /** @type {any} */ (summarizeSettings(settings))
  settingsSummary.导出时间 = now.toISOString()

  // 报错清单**脱敏后才交出去**：`buildDiagnosticsReport` 会把它原样写进 txt，
  // 于是同一条报错会以两种形式出现在包里 —— JSON 那份打码了，txt 那份没有。
  // 第一版就是这么漏的（用例里的「读取学号 2024010001 失败」在 txt 里是明文），
  // 所以这里改成"先洗后给"，两条路径共用同一个 scrubErrors。
  const safeErrors = scrubErrors(rendererInfo && rendererInfo.errors)
  const reportText = buildDiagnosticsReport({
    now,
    mainInfo,
    rendererInfo: { ...(rendererInfo || {}), version, errors: safeErrors }
  })

  const fbScreenshots = feedback && Array.isArray(feedback.screenshots) ? feedback.screenshots : []
  return [
    ...feedbackEntries(feedback),
    { name: 'README.txt', data: buildReadme({
      version,
      tierLabel,
      now,
      counts,
      withFeedback: !!(feedback && typeof feedback === 'object'),
      screenshotCount: fbScreenshots.length
    }) },
    { name: '诊断报告.txt', data: reportText },
    {
      name: 'app-info.json',
      data: json({
        应用版本: version,
        档位: tierLabel || '（未知）',
        已激活: appInfo.activated === true,
        打包版本: appInfo.isPackaged === true,
        Electron: appInfo.electron || '',
        Node: appInfo.node || '',
        Chrome: appInfo.chrome || '',
        平台: `${appInfo.platform || ''} ${appInfo.arch || ''}`.trim(),
        语言: appInfo.locale || '',
        界面版本: (rendererInfo && rendererInfo.version) || '',
        包内格式版本: PACKAGE_SCHEMA_VERSION,
        导出时间: now.toISOString()
      })
    },
    { name: 'system-info.json', data: json(systemInfo) },
    { name: 'operation-logs.json', data: json({
      说明: '字段值已脱敏；只保留字段名、动作、时间、模块。',
      总条数: Array.isArray(logs) ? logs.length : 0,
      本次导出: desensitizeLogs(Array.isArray(logs) ? logs.slice(0, MAX_LOGS_IN_PACKAGE) : [])
    }) },
    { name: 'error-logs.json', data: json(safeErrors) },
    { name: 'data-stats.json', data: json({ 说明: '只有条数，不含任何记录内容。', 条数: counts }) },
    { name: 'model-info.json', data: json(modelInfo) },
    { name: 'settings-summary.json', data: json(settingsSummary) }
  ]
}

/** 界面报错：消息与栈里可能夹着数字（学号、条数），过一遍兜底扫描
 * @param {any} errors
 */
function scrubErrors(errors) {
  if (!Array.isArray(errors)) return []
  return errors.map((e) => {
    if (!e || typeof e !== 'object') return { message: maskText(String(e)) }
    return {
      time: e.time || '',
      source: e.source || '',
      where: maskText(String(e.where || '')),
      message: maskText(String(e.message || '')),
      stack: maskText(String(e.stack || ''))
    }
  })
}

/**
 * 反馈附带的条目：`反馈.txt` + `截图/01.png`、`截图/02.png`…
 *
 * 反馈正文（`text`）**原样收下、不打码**：那是用户为了说明问题自己敲的字，
 * 在这里替他改字（"我点了保存没反应"被改动一个字都算篡改证词）。所以
 * 反馈文本里的隐私由**用户自己**把关 —— 表单上有一行提示，反馈.txt 里
 * 也把"哪几段是应用填的、哪几段是人写的"分开写明了（见 renderer 的
 * utils/feedback.js）。这里不做假设。
 *
 * 截图按 `data:image/...;base64,` 解码。解码不了的**不写一个坏文件进去**，
 * 而是在 反馈.txt 末尾加一行说明 —— 用户回看时能知道少了一张，
 * 而不是打开一个打不开的 png。
 * @param {any} feedback
 */
function feedbackEntries(feedback) {
  if (!feedback || typeof feedback !== 'object') return []
  const shots = /** @type {any[]} */ (Array.isArray(feedback.screenshots) ? feedback.screenshots : [])
  /** @type {any[]} */
  const out = []
  /** @type {any[]} */
  const failed = []
  shots.forEach((dataUrl, i) => {
    const parsed = decodeDataUrl(dataUrl)
    if (!parsed) {
      failed.push(i + 1)
      return
    }
    out.push({ name: `截图/${String(i + 1).padStart(2, '0')}.${parsed.ext}`, data: parsed.buffer })
  })

  let text = String(feedback.text == null ? '' : feedback.text)
  if (failed.length) {
    text += `\n\n（以下截图未能写入本包，可能是文件已损坏：第 ${failed.join('、')} 张。）`
  }
  const header = ['──── 以下为用户填写的反馈内容 ────', '']
  return [{ name: '反馈.txt', data: header.join('\n') + text + '\n' }, ...out]
}

/** `data:image/png;base64,xxxx` → { ext, buffer }；不是图片就是 null
 * @param {any} dataUrl
 */
function decodeDataUrl(dataUrl) {
  const m = /^data:image\/([a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(String(dataUrl || ''))
  if (!m) return null
  const raw = m[1].toLowerCase()
  const ext = raw === 'jpeg' ? 'jpg' : raw.replace(/[^a-z0-9]/g, '')
  if (!ext) return null
  try {
    const buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64')
    return buffer.length ? { ext, buffer } : null
  } catch (_) {
    return null
  }
}

/** @param {any} value */
function json(value) {
  try {
    return JSON.stringify(value, null, 2)
  } catch (_) {
    return '{}'
  }
}

/**
 * 打成一整个诊断包。
 *
 * `withFeedback` 是**实现一直在返回、类型原先漏了**的（带了反馈内容 → 文件名与 README 都要变）。
 *
 * @param {Record<string, any>} [opts] 与 buildPackageEntries 收的是同一袋（多了 now/version/feedback）
 * @returns {{ fileName:string, entries:any[], buffer:Buffer, withFeedback:boolean }}
 */
function buildDiagnosticPackage(opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date()
  const entries = buildPackageEntries({ ...opts, now })
  const buffer = makeZip(entries, { now })
  const withFeedback = !!(opts.feedback && typeof opts.feedback === 'object')
  const fileName = withFeedback
    ? feedbackPackageFileName({ version: opts.version, now })
    : packageFileName({ version: opts.version, now })
  return { fileName, entries, buffer, withFeedback }
}

module.exports = {
  PACKAGE_SCHEMA_VERSION,
  MAX_LOGS_IN_PACKAGE,
  packageFileName,
  feedbackPackageFileName,
  stampFor,
  safeSettingValue,
  summarizeSettings,
  buildReadme,
  buildPackageEntries,
  buildDiagnosticPackage,
  // 导出给 `app:diagnostics`（txt 那条路）用：**同一个 sink、必须同一份清洗**。
  // txt 与 zip 都调 buildDiagnosticsReport，而那个函数是"只排版"的 ——
  // 脱敏只能由调用方在交给它之前做，于是谁忘了谁就漏（审计 S3 正是如此）。
  scrubErrors
}
