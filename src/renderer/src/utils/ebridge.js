/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * Electron 桥接层
 * 封装所有 Electron IPC 调用，浏览器环境下优雅降级
 */
import { APP_VERSION } from './version'

/**
 * 是否运行在 Electron 桌面端
 */
export function isElectron() {
  return !!window.electronAPI?.isElectron
}

// ===== 应用操作 =====

/**
 * 获取应用版本
 */
export async function getAppVersion() {
  if (!window.electronAPI?.app?.version) return APP_VERSION
  return await window.electronAPI.app.version()
}

/**
 * 本次主进程的启动 id（只用于判断要不要播开机动画）。
 * 浏览器预览没有主进程，返回空串 —— 不播动画，也不写“已播”标记。
 */
export async function getBootInfo() {
  if (!window.electronAPI?.app?.bootInfo) return { id: '' }
  try {
    const info = await window.electronAPI.app.bootInfo()
    return { id: String(info?.id || '') }
  } catch (_) {
    return { id: '' }
  }
}

/**
 * 获取用户数据路径
 */
export async function getUserDataPath() {
  if (!window.electronAPI?.app?.userDataPath) return null
  return await window.electronAPI.app.userDataPath()
}

/**
 * 数据目录占用（批次五 · 7b）。
 *
 * 返回 { ok, userDataDir, totalBytes, entries:[{name,dir,bytes}] }。
 * 浏览器环境没有这条通道，返回 ok:false —— 调用方要**如实说"只有桌面端能看"**，
 * 而不是显示一个 0 B 让人以为数据是空的。
 */
export async function getStorageInfo() {
  if (!window.electronAPI?.app?.storageInfo) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.app.storageInfo()
}

/** 数据明细中的安全分项清理；白名单与路径拼接都在主进程。 */
/** @param {any} category */
export async function cleanupStorageCategory(category) {
  if (!window.electronAPI?.app?.cleanupStorageCategory) {
    return { ok: false, error: '网页预览模式不支持清理本机数据' }
  }
  return await window.electronAPI.app.cleanupStorageCategory(category)
}

/**
 * 打开外部路径
 */
/** @param {any} p */
export async function openPath(p) {
  if (!window.electronAPI?.app?.openPath) {
    window.open(p, '_blank')
    return
  }
  return await window.electronAPI.app.openPath(p)
}

/**
 * 恢复出厂（Electron 级别清除）
 *
 * 主进程返回 { ok, failed }：删不掉的文件会列出来（以前是空 catch 静默跳过，
 * 用户以为清干净了）。调用方要把 failed 如实告诉用户，不能一律报"已恢复"。
 */
export async function factoryResetElectron() {
  if (!window.electronAPI?.app?.factoryReset) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.app.factoryReset()
}

/** 恢复出厂后若还有被占用的文件，由主进程在界面确认后退出并执行退出后补删。 */
export async function quitAfterFactoryReset() {
  if (!window.electronAPI?.app?.quitAfterFactoryReset) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.app.quitAfterFactoryReset()
}

/**
 * 恢复出厂"会清什么 / 会留什么"（审计 L2）。拿不到就回空数组 ——
 * 界面据此退回到不含清单的那句老文案，而不是自己编一份出来。
 * @returns {Promise<{clears: string[], keeps: string[], stats: object|null}>}
 */
export async function factoryResetInfo() {
  if (!window.electronAPI?.app?.factoryResetInfo) return { clears: [], keeps: [], stats: null }
  const r = await window.electronAPI.app.factoryResetInfo()
  return {
    clears: Array.isArray(r && r.clears) ? r.clears : [],
    keeps: Array.isArray(r && r.keeps) ? r.keeps : [],
    stats: r && r.stats && typeof r.stats === 'object' ? r.stats : null
  }
}

/**
 * 导出诊断信息。
 *
 * rendererInfo 是界面侧那一小半（当前页、集合条数、运行期错误），
 * 环境/目录占用/崩溃报告由主进程补。返回 { ok, path, dir }。
 * 浏览器环境没有这条通道，返回 ok:false 让调用方如实提示。
 */
/** @param {any} rendererInfo */
export async function exportDiagnostics(rendererInfo) {
  if (!window.electronAPI?.app?.diagnostics) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.app.diagnostics(rendererInfo)
}

/**
 * 一键导出诊断包（zip）。
 *
 * payload 里带的是**只有渲染层知道**的那几样：操作日志、设置、当前页、
 * 界面报错、档位名。授权码 / 密钥不在里面，也不该在里面 —— 主进程那侧
 * 还会按 key 名再拦一道（diagnosticPackage.js 的 SECRET_KEY_RE）。
 * 脱敏**一律在主进程做**，调用方不需要（也不应该）先洗一遍。
 */
/** @param {any} payload */
export async function exportDiagnosticPackage(payload) {
  if (!window.electronAPI?.app?.exportDiagnosticPackage) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.app.exportDiagnosticPackage(payload)
}

/** 诊断包预览：导出前拿「包里有什么 / 没有什么」的清单（复用主进程 buildReadme）。 */
/** @param {any} payload */
export async function diagnosticPackagePreview(payload) {
  if (!window.electronAPI?.app?.diagnosticPackagePreview) return { ok: false, readme: '' }
  return await window.electronAPI.app.diagnosticPackagePreview(payload)
}

// ===== 班级花名册档案包 =====

/**
 * 保存班级花名册 ZIP。
 *
 * 渲染层只传已经组装好的纯条目；ZIP 容器、用户保存位置和原子写都在主进程。
 * 浏览器预览没有这条通道，必须明确告知，而不是让按钮点了没反应。
 */
/** @param {any} payload */
export async function saveClassArchive(payload) {
  if (!window.electronAPI?.classArchive?.save) {
    return { ok: false, error: '班级档案包只能在桌面版导出' }
  }
  return await window.electronAPI.classArchive.save(payload)
}

/** 保存 `.ewclass` 班级交接包（桌面版专用，主进程校验与原子写） */
/** @param {any} payload */
export async function saveClassPackage(payload) {
  if (!window.electronAPI?.classPackage?.save) {
    return { ok: false, error: '班级交接包只能在桌面版导出' }
  }
  return await window.electronAPI.classPackage.save(payload)
}

/** 选择并打开一个 `.ewclass` 班级交接包（主进程先校验哈希再返回数据） */
export async function openClassPackage() {
  if (!window.electronAPI?.classPackage?.open) {
    return { ok: false, canceled: true, error: '班级交接包只能在桌面版导入' }
  }
  return await window.electronAPI.classPackage.open()
}

// ===== 备份操作 =====

/**
 * 导出备份（Electron 原生文件对话框）
 */
/**
 * @param {any} payload
 * @param {any} options
 */
export async function exportBackupNative(payload, options) {
  if (!window.electronAPI?.backup?.export) return { ok: false, canceled: true, error: '非 Electron 环境' }
  return await window.electronAPI.backup.export(payload, options)
}

/**
 * 导入备份（Electron 原生文件对话框）
 */
export async function importBackupNative() {
  if (!window.electronAPI?.backup?.import) return { ok: false, canceled: true, error: '非 Electron 环境' }
  return await window.electronAPI.backup.import()
}

/**
 * @param {any} payload
 * @param {any} options
 */
export async function exportBackupArchiveNative(payload, options) {
  if (!window.electronAPI?.backup?.exportArchive) return { ok: false, canceled: true, error: '非 Electron 环境' }
  return await window.electronAPI.backup.exportArchive(payload, options)
}

/**
 * @param {any} payload
 * @param {any} options
 */
export async function autoExportBackupArchiveNative(payload, options) {
  if (!window.electronAPI?.backup?.autoExportArchive) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.backup.autoExportArchive(payload, options)
}

export async function importBackupArchiveNative() {
  if (!window.electronAPI?.backup?.importArchive) return { ok: false, canceled: true, error: '非 Electron 环境' }
  return await window.electronAPI.backup.importArchive()
}

/** @param {any} stagingId */
export async function commitBackupArchiveNative(stagingId) {
  if (!window.electronAPI?.backup?.commitArchive) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.backup.commitArchive({ stagingId })
}

/** @param {any} stagingId */
export async function discardBackupArchiveNative(stagingId) {
  if (!window.electronAPI?.backup?.discardArchive) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.backup.discardArchive({ stagingId })
}

/**
 * 自动备份（静默）：写入备份目录，无对话框。
 *
 * options.dir 是用户在设置页选的目录；空 = 默认 userData/backups。
 * 返回的 { ok:false, error } 必须一路传上去（F5）—— 以前这里吞掉失败，
 * 于是"自动备份早就停了"这件事在界面上没有任何痕迹。
 */
/**
 * @param {any} payload
 * @param {any} options
 */
export async function autoExportBackupNative(payload, options) {
  if (!window.electronAPI?.backup?.autoExport) return { ok: false, canceled: true, error: '非 Electron 环境' }
  return await window.electronAPI.backup.autoExport(payload, options)
}

/**
 * 选一个备份目录（原生目录选择框）。主进程选完会当场试写一次再确认可用。
 */
export async function chooseBackupDirNative() {
  if (!window.electronAPI?.backup?.chooseDir) return { ok: false, canceled: true, error: '非 Electron 环境' }
  return await window.electronAPI.backup.chooseDir()
}

/**
 * 更新前备份（批次六 · 8a）。
 *
 * 只传 payload —— 目录、文件名、保留几份全在主进程定（main/preUpdateBackup.js），
 * 渲染层连一个路径参数都递不进去。写成功是安装放行的前提，所以返回值里的
 * `ok:false, error` 必须一路传到用户眼前（它决定这次更新装不装）。
 */
/** @param {any} payload */
export async function preUpdateWriteNative(payload) {
  if (!window.electronAPI?.backup?.preUpdateWrite) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.backup.preUpdateWrite(payload)
}

/**
 * 列出可回滚的更新前备份。
 * 返回 { ok, dir, items, keepMax, pruneAfterDays, currentVersion } ——
 * keepMax / pruneAfterDays 由主进程给，设置页的文案直接用它们，不再各写一份数字。
 */
export async function listPreUpdateNative() {
  if (!window.electronAPI?.backup?.listPreUpdate) return { ok: false, items: [], error: '非 Electron 环境' }
  return await window.electronAPI.backup.listPreUpdate()
}

/**
 * 读某一份更新前备份的内容。参数是**文件名**（只能来自 listPreUpdate 的结果），
 * 不是路径 —— 主进程按命名规则卡着，任何带分隔符的名字都会被拒。
 */
/** @param {any} name */
export async function readPreUpdateNative(name) {
  if (!window.electronAPI?.backup?.readPreUpdate) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.backup.readPreUpdate(name)
}

/**
 * 扫一遍"这台机器上还有哪些能恢复的数据"（批次六 · 8b）。
 * 返回 `{ ok, dirs, items, total }`：每一项带 token、文件信息与内容概况；
 * 读不出来的那一项也在 items 里，带 error —— "文件坏了"必须与"没有文件"分开说。
 */
export async function scanRecoverableNative() {
  if (!window.electronAPI?.backup?.scanRecoverable) {
    return { ok: false, dirs: [], items: [], total: 0, error: '非 Electron 环境' }
  }
  return await window.electronAPI.backup.scanRecoverable()
}

/**
 * 按 token 把某一份恢复来源读回来。
 *
 * 只传 token，不传路径：token 是上一次扫描发出来的，主进程那边记着它对应哪个
 * 文件；作废的、伪造的一律拒绝。与 8a 的 readPreUpdate 同一条规矩。
 */
/** @param {any} token */
export async function readRecoverableNative(token) {
  if (!window.electronAPI?.backup?.readRecoverable) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.backup.readRecoverable(token)
}

// ===== 文档资料库 =====

/**
 * 添加文件到资料库
 */
/** @param {any} payload */
export async function addDocFile(payload) {
  if (!window.electronAPI?.docs?.addFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.docs.addFile(payload)
}

/**
 * 打开资料库文件
 */
/** @param {any} payload */
export async function openDocFile(payload) {
  if (!window.electronAPI?.docs?.open) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.docs.open(payload)
}

/** 打开随安装包分发的只读资料；渲染层只传固定 id，不传路径。 */
/** @param {any} payload */
export async function openBundledDoc(payload) {
  if (!window.electronAPI?.docs?.openBundled) return { ok: false, error: '当前产品没有随包资料' }
  return await window.electronAPI.docs.openBundled(payload)
}

/**
 * 删除资料库文件
 */
/** @param {any} payload */
export async function deleteDocFile(payload) {
  if (!window.electronAPI?.docs?.deleteFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.docs.deleteFile(payload)
}

/**
 * 读取资料库文件列表
 */
export async function readAllDocs() {
  if (!window.electronAPI?.docs?.readAll) return []
  return await window.electronAPI.docs.readAll()
}

// ===== 记录材料（v1） =====
// 与 policy/comp 附件一样：非 Electron 环境返回 {ok:false,error}，不抛。

/** @param {any} payload */
export async function addAttachmentFile(payload) {
  if (!window.electronAPI?.attachments?.addFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.attachments.addFile(payload)
}

/** @param {any} payload */
export async function readAttachmentFile(payload) {
  if (!window.electronAPI?.attachments?.readFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.attachments.readFile(payload)
}

/** @param {any} payload */
export async function openAttachmentFile(payload) {
  if (!window.electronAPI?.attachments?.openFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.attachments.openFile(payload)
}

/** @param {any} payload */
export async function revealAttachmentFile(payload) {
  if (!window.electronAPI?.attachments?.revealFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.attachments.revealFile(payload)
}

/** @param {any} payload */
export async function deleteAttachmentFile(payload) {
  if (!window.electronAPI?.attachments?.deleteFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.attachments.deleteFile(payload)
}

/** @param {any} payload */
export async function restoreAttachmentFile(payload) {
  if (!window.electronAPI?.attachments?.restoreFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.attachments.restoreFile(payload)
}

/** @param {any} payload */
export async function purgeAttachmentFile(payload) {
  if (!window.electronAPI?.attachments?.purgeFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.attachments.purgeFile(payload)
}

/** @param {any} payload */
export async function exportAttachmentPackage(payload) {
  if (!window.electronAPI?.attachments?.exportPackage) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.attachments.exportPackage(payload)
}

export async function listPresentAttachments() {
  if (!window.electronAPI?.attachments?.listPresent) return []
  return await window.electronAPI.attachments.listPresent()
}

/** @param {any} payload */
export async function purgeAttachmentTrash(payload) {
  if (!window.electronAPI?.attachments?.purgeTrash) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.attachments.purgeTrash(payload)
}

// ===== 政策文件库的附件（批次七 · 7A）=====
// 一律在非 Electron 环境返回 { ok:false, error } 而不是抛：
// 浏览器里跑 vite dev 时这些调用是"做不到"，界面要能如实说做不到。

/** 把附件落进 userData/policy-files，返回主进程生成的落盘名 storedName */
/** @param {any} payload */
export async function addPolicyFile(payload) {
  if (!window.electronAPI?.policy?.addFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.policy.addFile(payload)
}

/** 用系统默认程序打开附件。只传 storedName，主进程自己拼路径 */
/** @param {any} payload */
export async function openPolicyFile(payload) {
  if (!window.electronAPI?.policy?.openFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.policy.openFile(payload)
}

/** 删附件。返回 { ok, removed }；removed:false = 文件本来就不在（不是失败） */
/** @param {any} payload */
export async function deletePolicyFile(payload) {
  if (!window.electronAPI?.policy?.deleteFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.policy.deleteFile(payload)
}

/** 本机现有的附件落盘名清单 —— 用来认出"记录说有附件、文件却不在"的那种记录 */
export async function listPolicyFiles() {
  if (!window.electronAPI?.policy?.listFiles) return []
  return await window.electronAPI.policy.listFiles()
}

/**
 * 读附件字节（7C 内嵌预览用）。
 *
 * 返回的 `data` 经结构化克隆过来是 **Uint8Array**（主进程那边是 Buffer）——
 * pdfjs 要的正是 Uint8Array，图片直接塞进 Blob 也行。
 * 读不到时**抛错**（与 openFile 一致），调用方按"附件不在本机"处理。
 */
/** @param {any} payload */
export async function readPolicyFile(payload) {
  if (!window.electronAPI?.policy?.readFile) throw new Error('非 Electron 环境，读不了附件')
  return await window.electronAPI.policy.readFile(payload)
}

/** 在资源管理器里选中这个附件 */
/** @param {any} payload */
export async function revealPolicyFile(payload) {
  if (!window.electronAPI?.policy?.revealFile) throw new Error('非 Electron 环境，打不开文件夹')
  return await window.electronAPI.policy.revealFile(payload)
}

// ===== 竞赛条目的通知文件（批次七 · 7F）=====
// 与政策附件同一套契约、另一个目录（userData/comp-files）。写成显式的五个函数
// （而不是一个带参数的通用包装）是为了能在源码里 grep 到"谁在调用哪里"，
// 与 addPolicyFile 那一组的风格一致。

/** 把通知文件落进 userData/comp-files，返回主进程生成的落盘名 storedName */
/** @param {any} payload */
export async function addCompNotice(payload) {
  if (!window.electronAPI?.comp?.addFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.comp.addFile(payload)
}

/** 用系统默认程序打开通知文件。只传 storedName，主进程自己拼路径 */
/** @param {any} payload */
export async function openCompNotice(payload) {
  if (!window.electronAPI?.comp?.openFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.comp.openFile(payload)
}

/** 删通知文件。返回 { ok, removed }；removed:false = 文件本来就不在（不是失败） */
/** @param {any} payload */
export async function deleteCompNotice(payload) {
  if (!window.electronAPI?.comp?.deleteFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.comp.deleteFile(payload)
}

/** 本机现有的通知文件落盘名清单 —— 用来认出"记录说有通知文件、文件却不在"的条目 */
export async function listCompNotices() {
  if (!window.electronAPI?.comp?.listFiles) return []
  return await window.electronAPI.comp.listFiles()
}

/**
 * 读通知文件字节（详情抽屉里内嵌预览用）。
 * 读不到时**抛错**（与 openCompNotice 一致），调用方按"文件不在本机"处理。
 */
/** @param {any} payload */
export async function readCompNotice(payload) {
  if (!window.electronAPI?.comp?.readFile) throw new Error('非 Electron 环境，读不了通知文件')
  return await window.electronAPI.comp.readFile(payload)
}

/** 在资源管理器里选中这个通知文件 */
/** @param {any} payload */
export async function revealCompNotice(payload) {
  if (!window.electronAPI?.comp?.revealFile) throw new Error('非 Electron 环境，打不开文件夹')
  return await window.electronAPI.comp.revealFile(payload)
}

// ===== 信息采集（批次八 · 10a）=====

/**
 * 把一个列表页抓回来。**只抓不解析**（解析在选择器那一侧，见 utils/feeds/extract.js）。
 *
 * 这里对"非 Electron 环境"返回 { ok:false } 而不是抛：抓不到本来就是这个功能
 * 最常见的正常结果（对方站点改了、断网、超时），调用方一律按 `ok` 分支处理。
 * 若这里改抛，就多出第三条路 —— 而多出来的那条路一定是没人写分支的。
 */
/** @param {any} payload */
export async function fetchFeedPage(payload) {
  if (!window.electronAPI?.feeds?.fetch) {
    return { ok: false, kind: 'env', error: '当前不在桌面端，抓不了网页（请在应用里试用）' }
  }
  return await window.electronAPI.feeds.fetch(payload)
}

/**
 * 把一个附件的**原始字节**抓回来（批次八 · 10d）。
 *
 * 与 fetchFeedPage 分成两条通道的理由见 main/feeds/fetcher.js：那条路交回的是
 * 解码好的文本，PDF 过一遍 TextDecoder 就还原不回去了。
 *
 * 返回值 `{ ok:true, bytes, filename, contentType }` 或 `{ ok:false, kind, error }`，
 * 其中 `kind:'too-large'` 单是一种 —— 附件超限是失败而不是"抓回来一半"。
 */
/** @param {any} payload */
export async function fetchFeedBinary(payload) {
  if (!window.electronAPI?.feeds?.fetchBinary) {
    return { ok: false, kind: 'env', error: '当前不在桌面端，抓不了附件（请在应用里试用）' }
  }
  return await window.electronAPI.feeds.fetchBinary(payload)
}

/**
 * 武装 / 解除采集的**时钟**（批次八 · 10b）。
 *
 * 时钟摆在主进程，理由见 main/feeds/scheduler.js：渲染层的定时器一进后台就被
 * 节流，而"每天检查一次"全发生在窗口不在前台的时候。这里只递一个布尔。
 *
 * 非 Electron 环境（npm run dev 的 web 模式）返回 armed:false 而不是抛：
 * 没有钟不代表功能坏了，界面据此说"网页版里不会自动检查"，而不是点了没反应。
 */
/** @param {any} payload */
export async function scheduleFeeds(payload) {
  if (!window.electronAPI?.feeds?.schedule) return { ok: false, armed: false, reason: 'no-electron' }
  return await window.electronAPI.feeds.schedule(payload)
}

/**
 * 订阅主进程的采集心跳。返回退订函数（没有原生能力时是一个空函数）。
 *
 * 心跳本身只是"到点了"，**不代表该抓**：哪个源到期了由渲染层照着
 * lastChecked / intervalDays 自己算（见 utils/feeds/runCheck.js 的 isDue）。
 * 主进程不持有源配置，也读不到它 —— 这是 10a 那条分工的延续。
 */
/** @param {any} cb */
export function onFeedTick(cb) {
  if (!window.electronAPI?.feeds?.onTick) return () => {}
  return window.electronAPI.feeds.onTick(cb)
}

// ===== 连接外部网络（批次八 · 8A）=====

/**
 * 读开关状态。**非 Electron 环境一律报"开着"**。
 *
 * 这不是偷懒：web 预览（npm run dev）里没有主进程，没有任何一处能真的拦住
 * 请求，报"关着"只会让界面显示一个拦不住任何东西的开关。见 utils/netAccess.js
 * 的文件头，那里把这条取舍写全了。
 */
export async function getNetState() {
  if (!window.electronAPI?.net?.getState) return { ok: true, state: { enabled: true, pending: [] } }
  return await window.electronAPI.net.getState()
}

/** @param {any} on */
export async function setNetEnabled(on) {
  if (!window.electronAPI?.net?.setEnabled) return { ok: true, enabled: !!on, state: { enabled: !!on, pending: [] } }
  return await window.electronAPI.net.setEnabled(on)
}

/** 弹窗里「只这一次」的落点：单次、单动作、六十秒失效、不落盘 */
/** @param {any} kind */
export async function grantNetOnce(kind) {
  if (!window.electronAPI?.net?.grantOnce) return { ok: true, kind }
  return await window.electronAPI.net.grantOnce(kind)
}

/**
 * 订阅开关变化。返回退订函数。
 *
 * 必须有这条推送：开关会被**主进程自己**改 —— 外链的原生弹窗里选了
 * 「打开并继续」，渲染层那时候什么都还不知道。
 */
/** @param {any} cb */
export function onNetChanged(cb) {
  if (!window.electronAPI?.net?.onChanged) return () => {}
  return window.electronAPI.net.onChanged(cb)
}

// ===== AI 报告页 =====

/**
 * 把 AI 回答生成的 HTML 报告交给主进程落盘并打开。
 *
 * 浏览器（npm run dev 的 web 模式）里没有这条通道，调用方应回退到 Blob URL ——
 * `ok:false` 且 `reason === 'no-electron'` 就是这个信号。
 */
/** @param {any} payload */
export async function openReportNative(payload) {
  if (!window.electronAPI?.report?.open) return { ok: false, reason: 'no-electron' }
  return await window.electronAPI.report.open(payload)
}

/**
 * 工作总结导出（1.3）：docx / md 由主进程生成落盘并打开。
 * payload: { kind:'docx'|'md', name, doc:{title,blocks} }
 */
/** @param {any} payload */
export async function exportSummaryNative(payload) {
  if (!window.electronAPI?.report?.exportDoc) return { ok: false, reason: 'no-electron' }
  return await window.electronAPI.report.exportDoc(payload)
}

// ===== 阶段D · 界面锁 / 首次引导 / 后台还原 =====
// 哈希只在主进程算，渲染层只见布尔与"提交待校验 PIN"。浏览器环境一律放行。

/**
 * 「重置界面锁」的确认口令 —— 与主进程 `lockStore.RESET_CONFIRM` **必须一致**。
 * 它不是密钥（重置这条路的前提就是用户没有任何凭据），作用是把
 * "清掉界面锁"变成一次显式调用，挡住误触与将来的错误接线。
 * 两边对不上的表现是重置按钮点了没反应 —— tests/lockStore.test.js 钉着这个值。
 */
export const RESET_CONFIRM = 'RESET-LOCK'

/**
 * 读锁状态：`{ pinSet, onboarded, hasRecovery }`。
 * `hasRecovery` 决定"忘记 PIN"面板要不要给用户指恢复码那条路
 * （老版本设的锁没有找回码，只有"重置"这一条）。
 */
export async function getLockState() {
  if (!window.electronAPI?.lock?.get) {
    // 浏览器预览没有主进程：给一份与主进程默认一致的策略，启动判定照常走
    return { pinSet: false, onboarded: false, hasRecovery: false, policy: { startupLock: true, lockOnResume: true, idleMinutes: 10 } }
  }
  return await window.electronAPI.lock.get()
}

/**
 * 设置 / 更换 4-6 位 PIN。已设 PIN 时必须带 currentPin（旧 PIN），主进程会先验它。
 * 返回 `{ ok, pinSet, recoveryCode? }` —— **recoveryCode 只在这一次返回**，
 * 界面必须当场让用户抄下来（主进程只存它的哈希，之后再也取不回来）。
 */
/**
 * @param {any} pin
 * @param {any} currentPin
 */
export async function setLockPin(pin, currentPin) {
  if (!window.electronAPI?.lock?.setPin) return { ok: false, pinSet: false }
  return await window.electronAPI.lock.setPin(pin, currentPin)
}

/** 校验 PIN。返回 `{ ok:boolean, lockedFor?:number }`（lockedFor = 退避还要等多少秒） */
/** @param {any} pin */
export async function verifyLockPin(pin) {
  if (!window.electronAPI?.lock?.verify) return { ok: true }
  return await window.electronAPI.lock.verify(pin)
}

/** 清除 PIN（关闭界面锁）。必须带 currentPin（旧 PIN）—— 主进程不验旧 PIN 不给摘锁。 */
/** @param {any} currentPin */
export async function clearLockPin(currentPin) {
  if (!window.electronAPI?.lock?.clearPin) return { ok: false, pinSet: false }
  return await window.electronAPI.lock.clearPin(currentPin)
}

/**
 * 用**找回码**清掉 PIN（忘记 PIN 的正式出路，不需要旧 PIN）。
 * 返回 `{ ok, pinSet, reason?, lockedFor? }`；reason 取值见 lockStore.verifyRecovery。
 */
/** @param {any} code */
export async function verifyLockRecovery(code) {
  if (!window.electronAPI?.lock?.verifyRecovery) return { ok: false, reason: 'no-electron' }
  return await window.electronAPI.lock.verifyRecovery(code)
}

/**
 * 重置界面锁（既不记得 PIN、也没留下找回码时的最后一条出路）。
 * 主进程侧要求带上确认口令；这条路**不校验任何凭据**，理由写在 lockStore 里。
 */
export async function resetLock() {
  if (!window.electronAPI?.lock?.resetLock) return { ok: false, reason: 'no-electron' }
  return await window.electronAPI.lock.resetLock(RESET_CONFIRM)
}

/** 标记首次引导已看完。返回 { ok, onboarded:true } */
export async function markOnboarded() {
  if (!window.electronAPI?.lock?.setOnboarded) return { ok: true, onboarded: true }
  return await window.electronAPI.lock.setOnboarded()
}

/**
 * 保存自动上锁策略（J2）——启动要求解锁 / 休眠唤醒后锁定 / 离开 N 分钟锁定。
 * 策略存在主进程的 lock.json（触发判定与冷启动判定都读它），这里是唯一编辑入口。
 */
/** @param {any} policy */
export async function setLockPolicy(policy) {
  if (!window.electronAPI?.lock?.setPolicy) return { ok: false, reason: 'no-electron' }
  return await window.electronAPI.lock.setPolicy(policy)
}

/**
 * 订阅"主进程要求上锁"（J2）：休眠唤醒 / 离开超时 / 托盘还原前。
 * 收到后挂起锁屏遮罩；挂好要调 `notifyLockPrepared()` 回执 ——
 * 托盘还原在等这个信号再 show()（先锁后显，消除"主页面闪一下"）。
 */
/** @param {any} cb */
export function onLockRequested(cb) {
  if (!window.electronAPI?.lock?.onRequested) return () => {}
  return window.electronAPI.lock.onRequested(cb)
}

/** 回执：锁屏遮罩已就位（配合主进程的"先锁后显"握手）。 */
export function notifyLockPrepared() {
  if (!window.electronAPI?.lock?.prepared) return
  void window.electronAPI.lock.prepared()
}

