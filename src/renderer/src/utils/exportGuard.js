/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check


/**
 * 导出水印（B1-2 · 2026-12-17，B0-D3 口径）。
 *
 * 用户确认的口径：导出件**只盖"班级名称 + 辅导员名称"**，不写设备标识、导出人账号或时间。
 * 由 `App.vue` 在启动时绑定取数函数；单测或不绑定环境返回空串，导出行为与原来一致。
 */

/** @type {() => {className?:string, counselorName?:string}} */
let metaProvider = () => ({ className: '', counselorName: '' })

/** 绑定导出水印取数函数（App 启动时调用一次）。 */
export function setExportMetaProvider(fn) {
  if (typeof fn === 'function') metaProvider = fn
}

/**
 * 导出动作留痕（需求 43）：写一条 `导出` 日志，只记对象与条数，不记导出内容。
 * 单测或 store 未就绪时安静跳过。
 * @param {string} filename
 * @param {number} [count]
 */
export async function recordExport(filename, count = 0) {
  try {
    const { useAppStore } = await import('../stores/appStore')
    const store = useAppStore()
    if (!store || typeof store.addLog !== 'function') return
    const wm = exportWatermark()
    store.addLog({
      module: '数据导出',
      action: '导出',
      target: String(filename || ''),
      count: Number(count) || 0,
      detail: `导出 ${filename}${wm ? `（水印：${wm}）` : ''}`
    })
  } catch (_) { /* 留痕失败不阻断导出 */ }
}

/**
 * 导出前二次确认的正文（B1-2 · 2026-12-17）。
 *
 * 必须写清四件事：范围、条数、是否含敏感字段、脱敏级别；另外带上可见水印说明。
 * 拆成纯函数是为了让文案口径可测，不把 Element Plus 依赖带进单测。
 *
 * @param {{scope?:string, count?:number, sensitiveFields?:string[], masked?:boolean, watermark?:string}} [meta]
 * @returns {string}
 */
export function buildExportConfirmText(meta = {}) {
  const scope = String(meta.scope || '').trim()
  const count = Number(meta.count) || 0
  const fields = (Array.isArray(meta.sensitiveFields) ? meta.sensitiveFields : [])
    .map((f) => String(f || '').trim())
    .filter(Boolean)
  const masked = !!meta.masked
  const wm = String(meta.watermark || '').trim() || exportWatermark()
  const lines = []
  if (scope) lines.push(`导出范围：${scope}`)
  lines.push(`导出条数：${count} 条`)
  lines.push(fields.length ? `含敏感字段：${fields.join('、')}` : '敏感字段：无')
  lines.push(`脱敏级别：${masked ? '已脱敏（原文不落盘）' : '未脱敏（按原始值导出）'}`)
  if (wm) lines.push(`可见水印：${wm}`)
  lines.push('导出动作会写一条「导出」日志（只记文件名与条数，不记内容）。')
  return lines.join('\n')
}

/**
 * 导出前二次确认（B1-2）。
 *
 * 权限口径：普通学生 / 未登录不可导出；辅导员与班干部按所在页面矩阵（能进页才有按钮）。
 * 返回 false 表示用户取消或无权限，调用方直接 return，不弹成功提示。
 *
 * @param {{scope?:string, count?:number, sensitiveFields?:string[], masked?:boolean, title?:string}} [meta]
 * @returns {Promise<boolean>}
 */
export async function confirmExport(meta = {}) {
  try {
    const { viewerRole } = await import('../features/accessControl')
    const role = viewerRole()
    if (role === 'student' || role === 'anonymous') return false
  } catch (_) {
    // 权限模块不可用时按无权限处理，宁可拦住也不放行
    return false
  }
  try {
    const { ElMessageBox } = await import('element-plus')
    await ElMessageBox.confirm(
      buildExportConfirmText(meta),
      meta.title || '确认导出',
      {
        type: 'warning',
        confirmButtonText: '确认导出',
        cancelButtonText: '取消',
        // 正文是固定几行文本，保留换行但不解析 HTML
        customClass: 'export-confirm-box'
      }
    )
    return true
  } catch (_) {
    return false
  }
}

/**
 * 当前导出水印文本：`班级名称 · 辅导员名称`（缺一项时只显示另一项；都没有返回空串）。
 * @returns {string}
 */
export function exportWatermark() {
  try {
    const meta = metaProvider() || {}
    const className = String(meta.className || '').trim()
    const counselorName = String(meta.counselorName || '').trim()
    return [className, counselorName].filter(Boolean).join(' · ')
  } catch (_) {
    return ''
  }
}
