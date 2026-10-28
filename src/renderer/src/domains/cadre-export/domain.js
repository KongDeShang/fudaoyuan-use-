/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { registerDomain } from '../registry'

registerDomain({
  id: 'cadre-export',
  label: '交接导出',
  icon: 'Download',
  group: '班委协作',
  order: 2,
  editions: ['cadre'],
  // C-6：交接导出只留图标入口（协作页右上角），不再占侧栏一行。
  sidebarHidden: true,
  routes: [
    {
      path: '/cadre-export',
      name: 'CadreExport',
      component: () => import('../../apps/cadre/CadreExportCenter.vue')
    }
  ]
})
