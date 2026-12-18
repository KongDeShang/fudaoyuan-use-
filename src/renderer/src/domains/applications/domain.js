/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

import { registerDomain } from '../registry'

/**
 * 申请审批（B2-3）。
 *
 * 学生提交 → 班干部初审 → 辅导员终审。跨端只经交接批次，不做实时在线审批；
 * 共享仍是同一套：mutation、备份、脱敏、北京时间与角色矩阵。
 */
registerDomain({
  id: 'applications',
  label: '申请审批',
  icon: 'Document',
  group: '学生事务',
  order: 3,
  policyCategory: '学生管理',
  editions: ['counselor', 'cadre'],
  routes: [
    {
      path: '/applications',
      name: 'Applications',
      component: () => import('../../views/Applications.vue')
    }
  ]
})
