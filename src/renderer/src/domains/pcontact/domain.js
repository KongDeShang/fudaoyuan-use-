/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'pcontact',
  label: '家长联系',
  icon: 'ChatDotRound',
  group: '学生事务',
  routes: [
    {
      path: '/pcontact',
      name: 'Pcontact',
      component: () => import('../../views/Pcontact.vue')
    }
  ]
})
