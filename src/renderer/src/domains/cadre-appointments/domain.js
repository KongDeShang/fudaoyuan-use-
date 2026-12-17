/* ==================================================
 * 辅导员工作平台 · 班干部管理域
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { registerDomain } from '../registry'

/**
 * 班干部身份只在辅导员端维护：
 * 指定/停用/调整职务/重置初始密码/导出授权包，全部在这一页完成。
 * 班干部端没有这个域，也没有「隐藏入口」式的临时分叉。
 */
registerDomain({
  id: 'cadre-appointments',
  label: '班干部管理',
  icon: 'UserFilled',
  group: '学生事务',
  order: 8,
  editions: ['counselor'],
  routes: [
    {
      path: '/cadre-appointments',
      name: 'CadreAppointments',
      component: () => import('../../views/CadreAppointments.vue')
    }
  ]
})
