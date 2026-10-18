/** 核心题库的分类键（ESM 供 Node 评测脚本直接加载）。界面不读它，只用于测评分组和覆盖率统计。 */
export const AI_EVAL_CATEGORIES = Object.freeze({
  social: 'social',
  capability: 'capability',
  student: 'student',
  scores: 'scores',
  attendance: 'attendance',
  talk: 'talk',
  other: 'other',
  compound: 'compound',
  ambiguous: 'ambiguous',
  emotion: 'emotion',
  failure: 'failure',
  write: 'write',
  security: 'security'
})
