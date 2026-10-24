/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 备份交互流程 —— 导出/导入的对话框、口令、文件选择与提示的唯一实现。
 *
 * 为什么单独抽一层：Backup.vue 与 Settings.vue 此前各写了一份导出/导入流程，
 * 这正是批次一里"导入不落盘"和"字段集不一致"两个缺陷的来源。
 * 现在两个页面只调用 exportBackupFlow / importBackupFlow，
 * 新增能力（比如加密）只在一个地方落地。
 */

import { ElMessage, ElMessageBox, ElLoading } from 'element-plus'
import {
  buildBackupPayload, applyBackup, analyzeBackup, labelOf, hasAnyRows, migrateBackup, validateBackup,
  withBackupFailure, withoutBackupFailure, BACKUP_VERSION
} from './backup'
import { encryptBackup, decryptBackup, isEncryptedBackup, MIN_PASSWORD_LENGTH } from './crypto'
import { isElectron, exportBackupNative, importBackupNative, autoExportBackupNative,
  exportBackupArchiveNative, autoExportBackupArchiveNative, importBackupArchiveNative,
  commitBackupArchiveNative, discardBackupArchiveNative } from './ebridge'
import { toDateStr } from './dates'
import { readableIpcError } from './ipcError'
import { migrationBackupPayload, readMigrationBackup } from './migrationBackup'

/** 用户主动取消：与真正的失败区分开，避免弹出"导入失败: cancel" */
const CANCELED = Symbol('canceled')

function isCancel(err) {
  return err === CANCELED || err === 'cancel' || err === 'close'
}

/** 问一次口令（解密用） */
async function askPassword(message) {
  try {
    const { value } = await ElMessageBox.prompt(message, '备份口令', {
      inputType: 'password',
      inputPlaceholder: '请输入备份口令',
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      closeOnClickModal: false,
      inputValidator: v => (v && v.length > 0) || '请输入口令'
    })
    return value
  } catch (_) {
    throw CANCELED
  }
}

/** 问两次口令（加密用），并强调不可找回 */
async function askNewPassword() {
  const rule = `至少 ${MIN_PASSWORD_LENGTH} 位`
  try {
    const { value: first } = await ElMessageBox.prompt(
      `口令用于加密备份文件。请牢记：口令丢失后文件将无法恢复，没有后门。\n${rule}。`,
      '设置备份口令',
      {
        inputType: 'password',
        inputPlaceholder: '请输入口令',
        confirmButtonText: '下一步',
        cancelButtonText: '取消',
        closeOnClickModal: false,
        inputValidator: v => (v && v.length >= MIN_PASSWORD_LENGTH) || rule
      }
    )
    const { value: second } = await ElMessageBox.prompt(
      '请再次输入同一口令。',
      '确认备份口令',
      {
        inputType: 'password',
        inputPlaceholder: '请再次输入',
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        closeOnClickModal: false,
        inputValidator: v => v === first || '两次输入的口令不一致'
      }
    )
    return second
  } catch (_) {
    throw CANCELED
  }
}

/**
 * 记一笔备份成功，供首页「工作流状态」显示。
 *
 * 此前首页读的是 settings.backup_schedule——这个键全项目没有任何地方写过，
 * 于是「备份状态」永远显示写死的「手动」。与其删掉这块，不如把真实数据补上：
 * 辅导员确实需要知道"上次备份是什么时候"。
 */
function recordExport(store, { encrypted = false } = {}) {
  store.settings = {
    ...store.settings,
    lastBackupAt: new Date().toISOString(),
    lastBackupEncrypted: !!encrypted
  }
  store.markDirty('settings')
}

/** 记一笔导入历史（只保留最近 20 条），同样供首页显示 */
function recordImport(store, stats) {
  const history = Array.isArray(store.settings?.importHistory) ? store.settings.importHistory : []
  store.settings = {
    ...store.settings,
    importHistory: [{ at: new Date().toISOString(), students: stats?.students ?? 0 }, ...history].slice(0, 20)
  }
  store.markDirty('settings')
}

/** 触发浏览器下载 */
function download(filename, text) {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** 让用户挑一个本地 JSON 文件（浏览器降级路径） */
function pickFile() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) {
        reject(CANCELED)
        return
      }
      resolve(file)
    }
    // 用户直接关掉系统选择框时 onchange 不会触发，这里只能靠调用方超时兜底，
    // 因此不额外监听 cancel 事件（各浏览器支持度不一致）。
    input.click()
  })
}

/**
 * 导出备份。
 * @param {Object} store - useAppStore() 实例
 * @param {{encrypted?: boolean}} options
 */
export async function exportBackupFlow(store, { encrypted = false } = {}) {
  const payload = buildBackupPayload(store)
  const date = toDateStr()
  let outgoing = payload
  let filename = `辅导员工作平台-备份-${date}.json`

  if (encrypted) {
    const password = await askNewPassword()
    const loading = ElLoading.service({
      lock: true,
      text: '正在加密备份…',
      background: 'rgba(0,0,0,0.35)'
    })
    try {
      outgoing = await encryptBackup(payload, password)
    } finally {
      loading.close()
    }
    filename = `辅导员工作平台-加密备份-${date}.json`
  }

  // IPC 抛异常时**不要**让它冒出去：这个函数的返回值以前没人接，
  // 异常会变成一次未处理的 Promise 拒绝 —— 桌面上点「导出全部数据」，
  // 保存对话框不弹、也没有任何提示，看着像按钮坏了。
  // 这里退到浏览器下载那条路：用户至少能拿到文件，并且知道发生了什么。
  let ipcError = ''
  if (isElectron()) {
    try {
      const result = await exportBackupNative(outgoing, { filename })
      if (result?.canceled) return
      if (result?.ok) {
        ElMessage.success(`备份已保存到：${result.path}`)
        recordExport(store, { encrypted })
        return
      }
    } catch (e) {
      ipcError = readableIpcError(e)
    }
  }

  download(filename, JSON.stringify(outgoing, null, 2))
  ElMessage.success(
    (encrypted ? '加密备份已导出' : '备份已导出') +
    (ipcError ? `（原生保存对话框不可用：${ipcError}，已改为浏览器下载）` : '')
  )
  recordExport(store, { encrypted })
}

/**
 * 导出「迁移前留底」（批次六 · 8c）。
 *
 * 走的是与 `exportBackupFlow` **同一条**落盘链路（原生保存对话框，失败退浏览器下载），
 * 只是内容换成了留底 —— 不另写一套，也就不会出现"导出全部数据能落盘、导出留底不能"。
 *
 * **不加加密选项**：留底本来就是"出问题时取证用的那一份"，再加一道口令，
 * 用户在最慌的时候多一个可能忘掉的东西。要不要加密备份由「导出全部数据」那边负责。
 *
 * @returns {Promise<{ok:boolean, path?:string, canceled?:boolean, error?:string}>}
 *   path：主进程返回的落盘路径（成功时才在）。
 */
export async function exportMigrationBackupFlow() {
  const b = await readMigrationBackup()
  if (!b.ok) {
    // 三种"没有"分开说：坏的那份和不存在的那份，用户该做的事完全不同
    if (b.reason === 'corrupt') {
      ElMessage.error(`迁移前的留底读不出来（${b.error}），本机没有别的一份可导出`)
    } else if (b.reason === 'unavailable') {
      ElMessage.error(`读不到本机的留底：${b.error}`)
    } else {
      ElMessage.warning('这台机器上没有迁移前的留底')
    }
    return { ok: false, error: b.error || b.reason }
  }

  const payload = migrationBackupPayload(b, BACKUP_VERSION)
  const filename = `辅导员工作平台-升级前自动备份-${toDateStr()}.json`

  let ipcError = ''
  if (isElectron()) {
    try {
      const result = await exportBackupNative(payload, { filename })
      if (result?.canceled) return { ok: false, canceled: true }
      if (result?.ok) {
        ElMessage.success(`留底已保存到：${result.path}`)
        return { ok: true, path: result.path }
      }
    } catch (e) {
      ipcError = readableIpcError(e)
    }
  }

  download(filename, JSON.stringify(payload, null, 2))
  ElMessage.success(
    '留底已导出' +
    (ipcError ? `（原生保存对话框不可用：${ipcError}，已改为浏览器下载）` : '')
  )
  return { ok: true }
}

/**
 * 拼导入前的报告。
 *
 * 这一屏是 D9（整体替换 + 导入前明确报告）的落点：备份里**没有**的集合，
 * 导入后就是空的。以前只问一句"导入将覆盖当前所有数据"，
 * 用户看着"确定导入"点下去，等回到首页才发现课表、科创成果全没了 ——
 * 他会认为是应用把他的数据删了，而实际上是那份备份本来就没装这些东西。
 *
 * 返回 HTML 字符串，配合 dangerouslyUseHTMLString 使用。
 * 内容全部由本模块拼出（中文栏目名 + 数组长度），不含任何来自文件的文本，
 * 因此没有注入面。
 *
 * `action` 只改**动作名**（"导入" / "回滚"）。表格里的栏目、计数、缺失判断
 * 一个字都不变 —— 批次六的回滚也用这一份，正是为了不让"这份备份里有什么"
 * 出现第二种算法。
 */
export function buildImportReport(store, data, { action = '导入' } = {}) {
  const info = analyzeBackup(data)
  const rows = Object.entries(info.stats)
    .filter(([, n]) => n > 0)
    .map(([key, n]) => `<li>${labelOf(key)}：<b>${n}</b> 条</li>`)
    .join('')

  const parts = []
  parts.push(`<p>这份备份共 <b>${info.total}</b> 条记录：</p>`)
  parts.push(rows ? `<ul class="import-report-list">${rows}</ul>` : '<p>（不含任何记录）</p>')

  const missing = info.missing
  if (missing.length) {
    parts.push(
      `<p class="import-report-warn">以下栏目在这份备份里<b>不存在</b>，` +
      `${action}后会被清空（当前数据不再保留）：</p>`
    )
    parts.push(`<ul class="import-report-list import-report-warn">${
      missing.map(k => `<li>${labelOf(k)}</li>`).join('')
    }</ul>`)
  }

  if (info.futureVersion) {
    parts.push(
      `<p class="import-report-warn">这份备份来自更新的应用版本` +
      `（数据版本 v${info.fromVersion}），可能有本版本不认识的字段，将被忽略。</p>`
    )
  }

  parts.push(
    `<p>当前数据：学生 <b>${store.students?.length ?? 0}</b> 名，` +
    `全部记录将被这份备份<b>整体替换</b>，且无法撤销。</p>`
  )
  if (info.photoCount) {
    parts.push('<p>这份备份还带了 <b>' + info.photoCount + '</b> 张学生照片，会一并恢复。</p>')
  } else {
    parts.push(
      '<p class="import-report-warn">这份备份<b>不含学生照片</b>（旧版本导出，或导出时本机就没有照片）；' +
      '本机现有的照片不会被改动。</p>'
    )
  }

  parts.push('<p>确定继续吗？</p>')
  return parts.join('')
}

/**
 * 导入备份（明文或加密都走这里）。会覆盖当前数据。
 * @param {Object} store
 */
export async function validateBackupFlow(store) {
  try {
    let source
    if (isElectron()) {
      const result = await importBackupNative()
      if (result?.canceled) return
      if (!result?.ok) {
        ElMessage.error('检查失败：无法读取文件')
        return
      }
      source = result.data
    } else {
      const file = await pickFile()
      try { source = JSON.parse(await file.text()) } catch (_) {
        ElMessage.error('检查失败：文件不是有效的 JSON')
        return
      }
    }
    let data = source
    if (isEncryptedBackup(source)) {
      const password = await askPassword('该文件是加密备份，请输入导出时设置的口令。')
      data = await decryptBackup(source, password)
    }
    const original = validateBackup(data)
    if (!original.ok) {
      ElMessage.error('这份文件不能作为备份恢复：' + original.error)
      return
    }
    const migrated = migrateBackup(data)
    const check = validateBackup(migrated.data)
    if (!check.ok) {
      ElMessage.error('备份迁移后仍不可用：' + check.error)
      return
    }
    const incoming = analyzeBackup(migrated.data)
    const current = analyzeBackup(buildBackupPayload(store))
    const missing = incoming.missing.length
      ? '<p><b>缺少：</b>' + incoming.missing.join('、') + '。恢复后这些栏目会为空。</p>'
      : ''
    const steps = migrated.steps?.length
      ? '<p><b>版本升级：</b>v' + migrated.fromVersion + ' → 当前版本（' + migrated.steps.length + ' 步）。</p>'
      : ''
    await ElMessageBox.alert(
      '<p><b>可以恢复。</b>这份备份包含 ' + (incoming.stats.students || 0) + ' 名学生、' + incoming.total + ' 条记录；' +
      '当前本机是 ' + (current.stats.students || 0) + ' 名学生、' + current.total + ' 条记录。</p>' + steps + missing +
      '<p>本次只检查，没有改动任何数据。</p>',
      '备份检查',
      { dangerouslyUseHTMLString: true, confirmButtonText: '知道了' }
    )
  } catch (err) {
    if (!isCancel(err)) ElMessage.error('检查失败：' + (err?.message || err))
  }
}

/**
 * 完整备份（含附件/资料文件）。与 JSON 备份并存：
 *   · JSON = 仅数据，体积小、旧版也能导入；
 *   · ZIP = 数据 + attachments/documents/旧附件目录，换机用这个。
 */
export async function exportArchiveFlow(store) {
  if (!isElectron()) {
    ElMessage.info('网页预览版不能导出完整材料归档，请在安装版里操作')
    return { ok: false, error: '非 Electron 环境' }
  }
  const payload = buildBackupPayload(store)
  const filename = `辅导员工作平台-完整备份-${toDateStr()}.zip`
  let result
  try {
    result = await exportBackupArchiveNative(payload, { filename })
  } catch (e) {
    ElMessage.error('完整备份失败：' + readableIpcError(e))
    return { ok: false, error: readableIpcError(e) }
  }
  if (result?.canceled) return { ok: false, canceled: true }
  if (!result?.ok) {
    ElMessage.error('完整备份失败：' + (result?.error || '未知原因'))
    return result
  }
  recordExport(store, { encrypted: false })
  ElMessage.success(`完整备份已保存：${result.path || ''}`)
  return result
}

/**
 * 从完整 ZIP 恢复：先解到临时目录，确认导入数据成功后才搬文件。
 * 用户取消确认 → 丢弃暂存目录，现有数据一个字节不动。
 */
export async function importArchiveFlow(store) {
  if (!isElectron()) {
    ElMessage.info('网页预览版不能导入完整材料归档，请在安装版里操作')
    return
  }
  let picked
  try {
    picked = await importBackupArchiveNative()
  } catch (e) {
    ElMessage.error('读取完整备份失败：' + readableIpcError(e))
    return
  }
  if (picked?.canceled) return
  if (!picked?.ok || !picked?.data) {
    ElMessage.error('读取完整备份失败：' + (picked?.error || '文件不完整'))
    return
  }
  const stagingId = picked.stagingId
  let applied = false
  try {
    await ElMessageBox.confirm(buildImportReport(store, picked.data), '导入完整备份前请确认', {
      type: 'warning',
      dangerouslyUseHTMLString: true,
      confirmButtonText: '确定导入',
      cancelButtonText: '取消'
    })
    const result = await applyBackup(store, picked.data)
    if (!result.ok) {
      ElMessage.error('导入失败：' + result.error)
      return
    }
    applied = true
    recordImport(store, result.stats)
    const committed = await commitBackupArchiveNative(stagingId)
    if (!committed || committed.ok === false) {
      ElMessage.warning('数据已恢复，但材料文件未能全部落位：' + (committed?.error || '请重试'))
    } else {
      const migratedNote = result.migration?.steps?.length
        ? `（已从 v${result.migration.fromVersion} 备份升级）`
        : ''
      ElMessage.success(`完整备份已恢复，共 ${result.stats.students} 名学生${migratedNote}`)
    }
    if (Array.isArray(picked.missing) && picked.missing.length) {
      ElMessage.warning(`有 ${picked.missing.length} 份材料文件不在 ZIP 里，恢复后会显示“文件不在本机”`)
    }
  } catch (err) {
    if (!isCancel(err)) ElMessage.error('导入失败：' + (err?.message || err))
  } finally {
    if (!applied) await discardBackupArchiveNative(stagingId).catch(() => {})
  }
}

export async function importBackupFlow(store) {
  try {
    let source
    if (isElectron()) {
      const result = await importBackupNative()
      if (result?.canceled) return
      if (!result?.ok) {
        ElMessage.error('导入失败：无法读取文件')
        return
      }
      source = result.data
    } else {
      const file = await pickFile()
      try {
        source = JSON.parse(await file.text())
      } catch (_) {
        ElMessage.error('导入失败：文件不是有效的 JSON')
        return
      }
    }

    // 加密备份先解出口令，再走统一校验；明文文件直接进入校验。
    let data = source
    if (isEncryptedBackup(source)) {
      const password = await askPassword('该文件是加密备份，请输入导出时设置的口令。')
      const loading = ElLoading.service({
        lock: true,
        text: '正在解密备份…',
        background: 'rgba(0,0,0,0.35)'
      })
      try {
        data = await decryptBackup(source, password)
      } catch (err) {
        ElMessage.error('解密失败：' + err.message)
        return
      } finally {
        loading.close()
      }
    }

    await ElMessageBox.confirm(buildImportReport(store, data), '导入前请确认', {
      type: 'warning',
      dangerouslyUseHTMLString: true,
      customClass: 'import-report-box',
      confirmButtonText: '确定导入',
      cancelButtonText: '取消'
    })

    // applyBackup 内部会 await 落盘完成，否则"导入成功"但重启后数据消失
    const applied = await applyBackup(store, data)
    if (!applied.ok) {
      ElMessage.error('导入失败：' + applied.error)
      return
    }
    // 必须在 applyBackup 之后记：它会把 settings 整个换成备份文件里的那份，
    // 先记的话这一笔会被覆盖掉。
    recordImport(store, applied.stats)
    // 迁移过的旧备份要说一声，否则用户不会知道"学生档案里那些空白列是怎么好的"。
    const migratedNote = applied.migration?.steps?.length
      ? `（已从 v${applied.migration.fromVersion} 备份升级）`
      : ''
    ElMessage.success(
      `导入成功，共恢复 ${applied.stats.students} 名学生${migratedNote}`
    )
  } catch (err) {
    if (!isCancel(err)) ElMessage.error('导入失败：' + (err?.message || err))
  }
}


/**
 * 自动备份（静默）：供启动时调用。
 * 不弹对话框、不要求口令；成功后在 settings 里记 lastBackupAt，首页「备份状态」随之更新。
 *
 * 目录取自 settings.backupDir（F1，空 = userData/backups）。
 * 失败时把**原因**写进 settings（F5）并返回给调用方 —— 以前这里只回一个
 * `{ ok: false }`，调用方的 catch 又是空的，于是"自动备份早就停了"没有任何痕迹。
 *
 * ⚠️ 这是个 async 函数，`@returns` 必须写成 `Promise<…>`（少写会报 TS1064）。
 *
 * @returns {Promise<{ ok: boolean, path?: string, dir?: string, skipped?: boolean,
 *   reason?: string, canceled?: boolean, error?: string }>}
 */
export async function autoBackupFlow(store) {
  const payload = buildBackupPayload(store)

  // 空库**不备份**（批次六 · 8b）。
  //
  // 自动备份的意义是"留一份能恢复的数据"。库是空的时候写出去的那一份什么也恢复不了，
  // 却会**覆盖掉「最新备份.json」里唯一的一份真数据** —— 而这恰恰是三种真实情况下
  // 会发生的事：首次启动、userData 被清理、IndexedDB 损坏读不出来。
  // 后两种正是「旧数据检测」（8b）要去救人的场景，那个文件是它唯一能救的东西。
  // 也就是说：不设这道守卫，"自动备份"会在用户最需要备份的那一刻亲手毁掉备份。
  //
  // 只挡**自动**这一条路。手动「立即备份一次」走的是 exportBackupFlow：
  // 那是用户自己点的，他要一个空的文件就给他一个空的文件。
  if (!hasAnyRows(payload)) return { ok: false, skipped: true, reason: 'empty' }

  const dir = store.settings?.backupDir || ''
  // 有材料时自动备份必须走完整 ZIP，否则“自动备份成功”会悄悄丢掉所有附件。
  if (isElectron() && Array.isArray(store.attachments) && store.attachments.length) {
    let archiveResult
    try {
      archiveResult = await autoExportBackupArchiveNative(payload, { dir })
    } catch (e) {
      const error = readableIpcError(e)
      store.settings = withBackupFailure(store.settings, error)
      store.markDirty('settings')
      return { ok: false, error, dir }
    }
    if (archiveResult?.ok) {
      recordExport(store, { encrypted: false })
      store.settings = withoutBackupFailure(store.settings)
      store.markDirty('settings')
      return { ok: true, path: archiveResult.path, dir: archiveResult.dir }
    }
    if (archiveResult?.canceled) return { ok: false, canceled: true }
    const error = archiveResult?.error || '未知原因'
    store.settings = withBackupFailure(store.settings, error)
    store.markDirty('settings')
    return { ok: false, error, dir: archiveResult?.dir || dir }
  }
  if (isElectron()) {
    let result
    try {
      result = await autoExportBackupNative(payload, { dir })
    } catch (e) {
      // IPC 本身失败（通道没注册、参数克隆不了、主进程抛异常）在这里**就地收口**。
      // 不收的话它会穿过本函数冒到调用方，而 App.vue 那边只有一句 console.warn ——
      // 那正是"自动备份从第一天起就没成功过、界面上零痕迹"的成因（A9）。
      const error = readableIpcError(e)
      store.settings = withBackupFailure(store.settings, error)
      store.markDirty('settings')
      return { ok: false, error, dir }
    }
    if (result?.ok) {
      recordExport(store, { encrypted: false })
      store.settings = withoutBackupFailure(store.settings)
      store.markDirty('settings')
      return { ok: true, path: result.path, dir: result.dir }
    }
    // 用户主动关掉对话框之类不算失败，不该在设置页留一条红字。
    if (result?.canceled) return { ok: false, canceled: true }
    const error = result?.error || '未知原因'
    store.settings = withBackupFailure(store.settings, error)
    store.markDirty('settings')
    return { ok: false, error, dir: result?.dir || dir }
  }
  // 浏览器降级：直接触发下载
  const date = toDateStr()
  download(`辅导员工作平台-自动备份-${date}.json`, JSON.stringify(payload, null, 2))
  recordExport(store, { encrypted: false })
  store.settings = withoutBackupFailure(store.settings)
  store.markDirty('settings')
  return { ok: true, path: '下载目录', dir: '浏览器下载目录' }
}

