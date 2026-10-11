/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'discipline',
  label: '记过处分',
  icon: 'Warning',
  group: '学生事务',
  policyCategory: '学生管理',
  routes: [
    {
      path: '/discipline',
      name: 'Discipline',
      component: () => import('../../views/Discipline.vue')
    }
  ]
})
