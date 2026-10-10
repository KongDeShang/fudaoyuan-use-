/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'tasks',
  label: '工作任务',
  icon: 'List',
  group: '工作台',
  order: 2,
  routes: [
    {
      path: '/tasks',
      name: 'Tasks',
      component: () => import('../../views/Tasks.vue')
    }
  ]
})