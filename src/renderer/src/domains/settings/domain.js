/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'settings',
  label: '设置',
  icon: 'Setting',
  group: '系统',
  routes: [
    {
      path: '/settings',
      name: 'Settings',
      component: () => import('../../views/Settings.vue')
    }
  ]
})
