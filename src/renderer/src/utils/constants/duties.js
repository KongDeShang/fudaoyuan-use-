/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 43 号令九项职责
 * 参考辅导员平台 constants.js
 */
export const DUTIES = [
  { k: 'ideology', n: '思想理论教育和价值引领', s: '思政引领', c: '#dc2626' },
  { k: 'party', n: '党团和班级建设', s: '党团班级', c: '#e11d48' },
  { k: 'study', n: '学风建设', s: '学风建设', c: '#2563eb' },
  { k: 'daily', n: '学生日常事务管理', s: '日常事务', c: '#0891b2' },
  { k: 'psych', n: '心理健康教育与咨询', s: '心理健康', c: '#16a34a' },
  { k: 'net', n: '网络思想政治教育', s: '网络思政', c: '#0ea5e9' },
  { k: 'crisis', n: '校园危机事件应对', s: '危机应对', c: '#ea580c' },
  { k: 'career', n: '职业规划与就业创业指导', s: '就业指导', c: '#d97706' },
  { k: 'research', n: '理论和实践研究', s: '理论研究', c: '#64748b' }
]

export const DUTY_MAP = Object.fromEntries(DUTIES.map(d => [d.k, d]))