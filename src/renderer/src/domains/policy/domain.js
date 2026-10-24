/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

/**
 * 政策智库。
 *
 * 单列在「政策与信息」里（审查 D4）：这一栏是"查依据"的地方，
 * 和「就业与资料」下的班务资料、毕业生就业不是一回事。同组的
 * 「信息采集」是它的上游 —— 采集到的通知可一键归档进来。
 */
registerDomain({
  id: 'policy',
  label: '政策智库',
  icon: 'Document',
  group: '政策与信息',
  editions: ['counselor'],
  // 评审 0.8：政策智库属于标准版起（开关表 policy.library）。守卫会拦路由，
  // 侧边栏也会在档位不够时不列出这个入口。
  featureFlag: 'policy.library',
  routes: [
    {
      path: '/policy',
      name: 'Policy',
      component: () => import('../../views/Policy.vue')
    }
  ]
})
