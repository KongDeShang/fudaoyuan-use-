/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'scores',
  label: '成绩管理',
  icon: 'DataLine',
  group: '学业与资助',
  policyCategory: '教学管理',
  routes: [
    {
      path: '/scores',
      name: 'Scores',
      component: () => import('../../views/Scores.vue')
    }
  ]
})
