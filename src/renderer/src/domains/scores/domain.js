/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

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
