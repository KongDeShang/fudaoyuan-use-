/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 真实执行进度（v2.7.0 · P3）。
 *
 * 只把工具 id 映射成用户能看懂的一步，**不保留 observation 正文** ——
 * 工具结果里可能有学生姓名、成绩和谈话摘要，进度条没有理由把它们带到屏幕上。
 */

const TOOL_LABELS = Object.freeze({
  'student.lookup': '学生档案',
  'class.score': '成绩',
  'class.attendance': '考勤',
  'class.talks': '谈话记录',
  'alert.scan': '预警',
  'task.summary': '待办'
})

const TOOL_START = Object.freeze({
  'student.lookup': '正在读取学生档案',
  'class.score': '正在统计成绩',
  'class.attendance': '正在核对考勤',
  'class.talks': '正在读取谈话记录',
  'alert.scan': '正在扫描预警',
  'task.summary': '正在汇总待办'
})

const TOOL_DONE = Object.freeze({
  'student.lookup': '已完成学生档案读取',
  'class.score': '已完成成绩统计',
  'class.attendance': '已完成考勤核对',
  'class.talks': '已完成谈话记录读取',
  'alert.scan': '已完成预警扫描',
  'task.summary': '已完成待办汇总'
})

/** @param {any} toolId */
function labelOf(toolId) {
  const labels = /** @type {Record<string, string>} */ (TOOL_LABELS)
  return labels[String(toolId || '')] || ''
}

/**
 * @param {{type?:string, toolId?:string, ok?:boolean}} [event]
 * @returns {{text:string, toolId:string, status:'running'|'done'|'failed'|'notice'|'final'}}
 */
export function progressFromEvent(event = {}) {
  const type = String(event.type || '')
  const toolId = String(event.toolId || '')
  const label = labelOf(toolId)

  if (type === 'tool-start') {
    return {
      text: (/** @type {Record<string, string>} */ (TOOL_START))[toolId] || '正在调用工具',
      toolId,
      status: 'running'
    }
  }
  if (type === 'tool') {
    if (event.ok === false) {
      return {
        text: label ? `${label}这次没读到` : '这一步没拿到结果',
        toolId,
        status: 'failed'
      }
    }
    return {
      text: (/** @type {Record<string, string>} */ (TOOL_DONE))[toolId] || '这一步已完成',
      toolId,
      status: 'done'
    }
  }
  if (type === 'invalid') return { text: '正在重新理解问题', toolId, status: 'notice' }
  if (type === 'replan') return { text: '正在重新规划查询步骤', toolId, status: 'notice' }
  if (type === 'reflect') return { text: '正在核对并修正回答', toolId, status: 'notice' }
  if (type === 'final') return { text: '正在整理回答', toolId, status: 'final' }
  return { text: '正在处理', toolId, status: 'running' }
}
