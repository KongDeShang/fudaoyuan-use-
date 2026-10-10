/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'party',
  label: '党团发展',
  icon: 'Flag',
  group: '党团与关怀',
  policyCategory: '党团建设',
  routes: [
    {
      path: '/party',
      name: 'Party',
      component: () => import('../../views/Party.vue')
    }
  ]
})
