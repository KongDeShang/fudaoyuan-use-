/* ==================================================
 * 辅导员工作平台 · 系统管理域
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { registerDomain } from '../registry'

/**
 * 系统管理（B3-3 · 2026-12-17）：
 * 试点期只设一个管理员（辅导员本机），拆出账号 / 角色 / 班级 / 系统配置的
 * 统一巡检入口，所有修改写「系统管理」操作日志；入口在设置页「系统管理」卡片，
 * 不占侧边栏（hidden），路由照常可直达与深链。
 * 班干部端无此域：editions 只声明 counselor。
 */
registerDomain({
  id: 'system-admin',
  label: '系统管理',
  icon: 'Setting',
  group: '系统',
  hidden: true,
  editions: ['counselor'],
  routes: [
    {
      path: '/system-admin',
      name: 'SystemAdmin',
      component: () => import('../../views/SystemAdmin.vue')
    }
  ]
})
