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
    },
    {
      // 2.5 学生对比：从「学生档案」勾选进入（?ids= 逗号分隔）。
      // B-9：原先手写进 router/index.js，没有 domainId，身份守卫只能靠
      // "没有归属的杂项路由"这条兜底规则拦它。并进 students 域之后，
      // 直接由 students: ['counselor'] 判定 —— 这一页含预警/心理字段，
      // 本来就是导员工具。
      path: '/compare',
      component: () => import('../../views/CompareView.vue'),
      meta: { activeMenu: '/students' }
    }
  ]
})
