/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'graduate',
  label: '毕业生就业',
  icon: 'School',
  group: '就业与资料',
  policyCategory: '就业政策',
  routes: [
    {
      path: '/graduate',
      name: 'Graduate',
      component: () => import('../../views/Graduate.vue')
    }
  ]
})
