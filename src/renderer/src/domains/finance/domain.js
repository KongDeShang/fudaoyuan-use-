/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'finance',
  label: '家庭困难',
  icon: 'Coin',
  group: '学业与资助',
  policyCategory: '资助政策',
  routes: [
    {
      path: '/finance',
      name: 'Finance',
      component: () => import('../../views/Finance.vue')
    }
  ]
})
