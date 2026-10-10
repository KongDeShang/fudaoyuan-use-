/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'students',
  label: '学生档案',
  icon: 'User',
  group: '工作台',
  order: 3,
  routes: [
    {
      path: '/students',
      name: 'Students',
      component: () => import('../../views/Students.vue')
    }
  ]
})