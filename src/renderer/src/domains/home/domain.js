/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'home',
  label: '今日概览',
  icon: 'HomeFilled',
  group: '工作台',
  order: 1,
  routes: [
    {
      path: '/home',
      name: 'Home',
      component: () => import('../../views/Home.vue')
    }
  ]
})