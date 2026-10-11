/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'home',
  label: '工作台',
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