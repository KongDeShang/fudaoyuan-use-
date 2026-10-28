/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { registerDomain } from '../registry'

// C-6：成员设备 + 班内同步合并为「班内协作」单页（交接导出为页内图标入口）。
registerDomain({
  id: 'cadre-collab',
  label: '班内协作',
  icon: 'Connection',
  group: '班委协作',
  order: 1,
  editions: ['cadre'],
  routes: [
    {
      path: '/cadre-collab',
      name: 'CadreCollab',
      component: () => import('../../apps/cadre/CadreCollab.vue')
    }
  ]
})
