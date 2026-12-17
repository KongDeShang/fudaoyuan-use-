/* ==================================================
 * 辅导员工作平台 · 我的综测材料域
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { registerDomain } from '../registry'

/**
 * 综测的学生侧入口（公开档）：每人只能查看 / 提交本人材料。
 * 成绩明细、排名与批量导入仍在「成绩管理」按职务放行。
 */
registerDomain({
  id: 'zongce-mine',
  label: '我的综测',
  icon: 'Document',
  group: '学业与资助',
  order: 9,
  editions: ['cadre'],
  routes: [
    {
      path: '/zongce-mine',
      name: 'ZongceMine',
      component: () => import('../../views/MyZongce.vue')
    }
  ]
})
