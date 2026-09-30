/**
 * 关注等级 → 建议谈话周期（天）
 * 参考辅导员平台 constants.js
 */
export const LEVELS = [
  { k: 'L1', n: '一级（重点）', days: 7, c: 'tag-red', desc: '建议每周至少谈话 1 次' },
  { k: 'L2', n: '二级（关注）', days: 14, c: 'tag-amber', desc: '建议每两周谈话 1 次' },
  { k: 'L3', n: '三级（一般）', days: 30, c: 'tag-blue', desc: '建议每月谈话 1 次' },
  { k: '', n: '不设关注', days: 0, c: 'tag', desc: '不纳入周期性回访提醒' }
]

export const LEVEL_MAP = Object.fromEntries(LEVELS.map(l => [l.k, l]))