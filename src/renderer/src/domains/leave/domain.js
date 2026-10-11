/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'leave',
  label: '假期动向',
  icon: 'Position',
  group: '学生事务',
  policyCategory: '学生管理',
  routes: [
    {
      path: '/leave',
      name: 'Leave',
      component: () => import('../../views/Leave.vue')
    }
  ]
})
