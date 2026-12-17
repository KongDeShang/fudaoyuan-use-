/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'announcements',
  label: '班级公告',
  icon: 'Bell',
  group: '学生事务',
  order: 1,
  policyCategory: '学生管理',
  editions: ['counselor', 'cadre'],
  routes: [
    {
      path: '/announcements',
      name: 'Announcements',
      component: () => import('../../views/Announcements.vue')
    }
  ]
})
