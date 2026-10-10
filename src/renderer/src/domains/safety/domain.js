/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'safety',
  label: '安全事件',
  icon: 'CircleClose',
  group: '党团与关怀',
  policyCategory: '安全稳定',
  routes: [
    {
      path: '/safety',
      name: 'Safety',
      component: () => import('../../views/Safety.vue')
    }
  ]
})
