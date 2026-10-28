/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'pcontact',
  label: '家长联系',
  icon: 'ChatDotRound',
  group: '学生事务',
  // Q-2：班委端不提供家长联系。
  editions: ['counselor'],
  routes: [
    {
      path: '/pcontact',
      name: 'Pcontact',
      component: () => import('../../views/Pcontact.vue')
    }
  ]
})
