/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'graduate',
  label: '毕业生就业',
  icon: 'School',
  group: '就业与资料',
  // B（2026-11-02 用户口径）：毕业生去向仅辅导员端可见，班委端移除。
  editions: ['counselor'],
  policyCategory: '就业政策',
  routes: [
    {
      path: '/graduate',
      name: 'Graduate',
      component: () => import('../../views/Graduate.vue')
    }
  ]
})
