/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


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
    },
    {
      path: '/students/:id',
      name: 'StudentProfile',
      component: () => import('../../views/StudentProfilePage.vue'),
      meta: { activeMenu: '/students' }
    }
  ]
})
