/**
 * 重点关注类型
 * 参考辅导员平台 constants.js
 */
export const FOCUS = [
  { k: 'psych', n: '心理关注', c: 'tag-red' },
  { k: 'study', n: '学业预警', c: 'tag-amber' },
  { k: 'econ', n: '经济困难', c: 'tag-blue' },
  { k: 'health', n: '身体状况', c: 'tag-purple' },
  { k: 'career', n: '就业困难', c: 'tag-amber' },
  { k: 'disc', n: '行为纪律', c: 'tag-red' },
  { k: 'family', n: '家庭特殊', c: 'tag-blue' }
]

export const FOCUS_MAP = Object.fromEntries(FOCUS.map(f => [f.k, f]))