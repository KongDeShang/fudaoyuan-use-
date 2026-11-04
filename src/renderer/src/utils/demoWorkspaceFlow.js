/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 演示数据工作流：确认、安全备份、按需加载生成器、反馈。
 *
 * 这一层只编排“危险动作之前发生什么”，不承载 1500 行演示数据生成逻辑：
 * - Home / 命令面板 / 首次引导都只能走这里，避免某个入口漏掉安全备份；
 * - demo 生成器仍在用户确认后动态加载，首次打开首页不背大包；
 * - 用户取消确认时返回 canceled，由调用方保持界面原状，不弹错误提示。
 */

import { ElMessage, ElMessageBox } from 'element-plus'
import { isElectron, addAttachmentFile } from './ebridge'
import { autoBackupFlow } from './backupFlow'

const DEMO_STUDENT_COUNT = 400

/** DM-7：1×1 透明 PNG 的 base64（证书/照片两份演示附件的最小真实字节）。 */
const DEMO_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
/** DM-7：最小合法 PDF 文本（说明文件）。 */
const DEMO_PDF_TEXT = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\nxref\n0 4\n0000000000 65535 f \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n0\n%%EOF\n'

/**
 * DM-7：给 demo.js 预置的 3 条演示附件元数据写入**真实小文件字节**，
 * 走现有附件桶（addAttachmentFile）与清理通路（清演示数据时元数据随 source=demo 删除）。
 * @param {any} store
 */
async function seedDemoAttachmentFiles(store) {
  if (!isElectron()) return { ok: true, seeded: 0 }
  const bytesOf = (/** @type {string} */ b64) => {
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  }
  const plan = [
    { id: 'demo-att-1', buffer: bytesOf(DEMO_PNG_B64) },
    { id: 'demo-att-2', buffer: bytesOf(DEMO_PNG_B64) },
    { id: 'demo-att-3', buffer: new TextEncoder().encode(DEMO_PDF_TEXT) }
  ]
  let seeded = 0
  for (const item of plan) {
    const meta = (store.attachments || []).find((/** @type {any} */ a) => a && a.id === item.id)
    if (!meta) continue
    try {
      const saved = await addAttachmentFile({
        fileId: String(meta.id || ''),
        ownerType: String(meta.ownerType || ''),
        ownerId: String(meta.ownerId || ''),
        name: String(meta.name || ''),
        buffer: item.buffer
      })
      if (saved && saved.ok) {
        meta.id = String(saved.id || meta.id)
        meta.storedName = String(saved.storedName || '')
        meta.ext = String(saved.ext || meta.ext)
        meta.bytes = Number(saved.bytes) || meta.bytes
        meta.sha256 = String(saved.sha256 || '')
        seeded += 1
      }
    } catch (_) { /* 单个附件失败不阻断整体生成 */ }
  }
  if (seeded) store.markDirty('attachments')
  return { ok: true, seeded }
}

/** @typedef {{ok?:boolean, skipped?:boolean, reason?:string, error?:string, canceled?:boolean, path?:string}} BackupResult */

/**
 * @returns {Promise<boolean>}
 */
/**
 * 生成规模文案：辅导员端「400 人 / 10 班」，班委端「本班 40 人」。
 * @param {{studentCount?:number, classNames?:string[], classCount?:number}} [profile]
 */
function describeScale({ studentCount = DEMO_STUDENT_COUNT, classNames = [], classCount = 10 } = {}) {
  const name = Array.isArray(classNames) && classNames[0] ? String(classNames[0]) : ''
  if (name) return `为本班「${name}」生成 ${studentCount} 名学生的演示数据。`
  const perClass = Math.round(studentCount / classCount)
  return `生成 ${studentCount} 名学生、${classCount} 个班级的演示数据（每班约 ${perClass} 人）。`
}

async function confirmReplace(profile = {}) {
  const backupLine = isElectron()
    ? '正式桌面版会先自动备份当前数据，备份成功后才会替换。'
    : '当前是浏览器预览环境，不会自动触发备份下载；安装桌面版后生成前会自动备份。'
  const message =
    `将整体替换当前业务数据，${describeScale(profile)}\n` +
    '主题等个人偏好会保留；学期事项模板会换成内置 13 项。\n' +
    backupLine
  try {
    await ElMessageBox.confirm(message, '生成演示数据', {
      type: 'warning',
      confirmButtonText: '确定生成',
      cancelButtonText: '取消',
      closeOnClickModal: false
    })
    return true
  } catch (_) {
    return false
  }
}

/**
 * @param {BackupResult} backup
 * @returns {Promise<boolean>}
 */
async function confirmContinueAfterBackupFailure(backup) {
  const reason = backup?.error || (backup?.canceled ? '你取消了备份' : '未知原因')
  try {
    await ElMessageBox.confirm(
      `自动备份未成功：${reason}\n\n没有备份就替换数据，如果中途异常，当前数据可能无法恢复。仍要继续生成演示数据吗？`,
      '备份未完成',
      {
        type: 'warning',
        confirmButtonText: '仍要生成',
        cancelButtonText: '取消',
        closeOnClickModal: false
      }
    )
    return true
  } catch (_) {
    return false
  }
}

/**
 * 生成演示数据。
 *
 * @param {any} store Pinia store
 * @param {{studentCount?:number, classCount?:number, classNames?:string[]}} [options]
 *   默认（不传）= 辅导员端 400 人 / 10 班；班委端传 40 人 / 1 班 + 工作区班级名。
 * @returns {Promise<{ok:boolean, canceled?:boolean, stage?:string, result?:any, backup?:BackupResult|null, error?:string}>}
 */
export async function generateDemoWorkspace(store, options = {}) {
  const profile = {
    studentCount: Number(options.studentCount) > 0 ? Number(options.studentCount) : DEMO_STUDENT_COUNT,
    classCount: Number(options.classCount) > 0 ? Number(options.classCount) : 10,
    classNames: Array.isArray(options.classNames) ? options.classNames : []
  }
  if (!await confirmReplace(profile)) {
    return { ok: false, canceled: true, stage: 'confirm' }
  }

  /** @type {BackupResult | null} */
  let backup = null
  if (isElectron()) {
    // 启动自动备份本来就已加载 backupFlow；这里直接复用同一条安全备份实现。
    try {
      backup = await autoBackupFlow(store)
    } catch (e) {
      backup = { ok: false, error: (e && e.message) || String(e) }
    }
    if (!backup.ok && !backup.skipped) {
      if (!await confirmContinueAfterBackupFailure(backup)) {
        return { ok: false, canceled: true, stage: 'backup', backup }
      }
    }
  }

  try {
    // 先让按钮 loading 画出来；生成器内部是同步重计算，直接调用会阻塞一帧。
    await new Promise(resolve => setTimeout(resolve, 0))
    const { generateDemoData } = await import('./demo.js')
    // 默认路径保持只传 studentCount（与旧调用形状一致），只有单班 profile 才带上额外参数
    /** @type {{studentCount:number, classCount?:number, classNames?:string[]}} */
    const generateOptions = { studentCount: profile.studentCount }
    if (profile.classCount !== 8) generateOptions.classCount = profile.classCount
    if (profile.classNames.length) generateOptions.classNames = profile.classNames
    /** @type {any} */
    const result = generateDemoData(store, generateOptions)
    const validation = result.validation || {}
    const stats = validation.stats || {}
    const classText = profile.classNames[0] ? '本班' : `${profile.classCount} 个班级`
    const base = `已生成 ${result.students} 名学生（${classText}）、${result.scores} 条成绩`

    let suffix = ''
    if (backup?.ok) {
      suffix = backup.path ? `，已先备份到：${backup.path}` : '，已先完成自动备份'
    } else if (backup?.skipped) {
      suffix = '（空库无需备份）'
      if (stats.dormFullRate != null) {
        suffix += ` · 宿舍满员率 ${stats.dormFullRate}% · 混宿 ${stats.mixedDorms ?? 0} 间`
      }
    } else if (!isElectron()) {
      suffix = '（浏览器预览未自动备份）'
    } else if (backup) {
      // 用户在备份失败后选择“仍要生成”：成功文案不再伪装成已有备份。
      suffix = '（自动备份未完成，已按你的确认继续）'
    }

    if (validation.problems?.length) {
      ElMessage.warning(`${base}${suffix}；自检发现 ${validation.problems.length} 处异常，详见控制台`)
    } else {
      ElMessage.success(`${base}${suffix}`)
    }

    // DM-7：数据就绪后补演示附件的真实字节（Electron 环境走附件桶）。
    const attachments = await seedDemoAttachmentFiles(store)

    return /** @type {any} */ ({ ok: true, result, backup, attachments })
  } catch (e) {
    const error = (e && e.message) || String(e)
    ElMessage.error(`生成演示数据失败：${error}`)
    console.warn('[演示数据] 生成失败：', e)
    return { ok: false, error }
  }
}

/**
 * 选择性清除演示数据。
 *
 * @param {any} store Pinia store
 * @returns {Promise<{ok:boolean, canceled?:boolean, total?:number, removed?:Object, resetSettings?:boolean, error?:string}>}
 */
export async function clearDemoWorkspace(store) {
  try {
    await ElMessageBox.confirm(
      '将删除所有标记为「演示」的记录，包括演示工作区中由学期事项模板生成的日程；' +
      '你自己录入的数据不会受影响。学期事项模板将恢复为内置默认。确定继续吗？',
      '清除演示数据',
      {
        type: 'warning',
        confirmButtonText: '确定清除',
        cancelButtonText: '取消',
        closeOnClickModal: false
      }
    )
  } catch (_) {
    return { ok: false, canceled: true }
  }

  try {
    await new Promise(resolve => setTimeout(resolve, 0))
    const { clearDemoData } = await import('./demo.js')
    const result = clearDemoData(store)
    if (!result.total) {
      ElMessage.info('没有找到演示数据（可能已经清理过了）')
    } else {
      ElMessage.success(`已清除 ${result.total} 条演示记录，学期事项模板已恢复默认`)
    }
    return { ok: true, ...result }
  } catch (e) {
    const error = (e && e.message) || String(e)
    ElMessage.error(`清除演示数据失败：${error}`)
    console.warn('[演示数据] 清除失败：', e)
    return { ok: false, error }
  }
}
