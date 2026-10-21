/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 重点学生关注级别的**展示层**映射（模块 L）。
 *
 * 数据层继续存 L1/L2/L3（筛选、统计、表单 value 都依赖它），
 * 只把"给用户看"的地方换成中文 —— 用户看到"L1"会问这是什么意思，
 * 看到"一级关注"就明白是几级、要不要盯。
 */
/** @param {string} level */
export function focusLevelLabel(level) {
  if (level === 'L1') return '一级关注'
  if (level === 'L2') return '二级关注'
  if (level === 'L3') return '三级关注'
  return level
}

/** 表单选项：value 保持不变，label 中文（方便录入时理解级别含义） */
export const FOCUS_LEVEL_OPTIONS = [
  { label: '一级关注（最高）', value: 'L1' },
  { label: '二级关注', value: 'L2' },
  { label: '三级关注', value: 'L3' }
]
