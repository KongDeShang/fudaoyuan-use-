/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { registerDomain } from '../registry'

registerDomain({
  id: 'cadre-sync',
  label: '班内同步',
  icon: 'Refresh',
  group: '班委协作',
  order: 3,
  editions: ['cadre'],
  routes: [
    {
      path: '/cadre-sync',
      name: 'CadreSync',
      component: () => import('../../apps/cadre/CadreSyncCenter.vue')
    }
  ]
})
