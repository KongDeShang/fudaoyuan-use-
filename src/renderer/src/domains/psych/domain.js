/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'psych',
  label: '心理摸排',
  icon: 'FirstAidKit',
  group: '党团与关怀',
  policyCategory: '心理教育',
  routes: [
    {
      path: '/psych',
      name: 'Psych',
      component: () => import('../../views/Psych.vue')
    }
  ]
})
