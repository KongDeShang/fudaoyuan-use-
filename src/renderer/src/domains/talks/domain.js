/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'talks',
  label: '谈心谈话',
  icon: 'ChatDotRound',
  group: '学生事务',
  order: 0,
  // Q-2：班委端不提供谈心谈话（数据保留，仅班委不可见）。
  editions: ['counselor'],
  routes: [
    {
      path: '/talks',
      name: 'Talks',
      component: () => import('../../views/Talks.vue')
    }
  ]
})
