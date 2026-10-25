/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { registerDomain } from '../registry'

registerDomain({
  id: 'cadre-members',
  label: '成员设备',
  icon: 'UserFilled',
  group: '班委协作',
  order: 1,
  editions: ['cadre'],
  routes: [
    {
      path: '/cadre-members',
      name: 'CadreMembers',
      component: () => import('../../apps/cadre/CadreMembersDevices.vue')
    }
  ]
})
