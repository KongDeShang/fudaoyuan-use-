/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'warnhelp',
  label: '学业预警',
  icon: 'Bell',
  group: '学业与资助',
  policyCategory: '教学管理',   // 学业预警标准、补考重修规定
  routes: [
    {
      path: '/warnhelp',
      name: 'Warnhelp',
      component: () => import('../../views/Warnhelp.vue')
    }
  ]
})
