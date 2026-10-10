/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'comp',
  label: '科创竞赛',
  icon: 'Medal',
  group: '学业与资助',
  routes: [
    {
      path: '/comp',
      name: 'Comp',
      component: () => import('../../views/Comp.vue')
    }
  ]
})
