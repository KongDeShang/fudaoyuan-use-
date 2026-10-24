/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

/**
 * 信息采集（批次八）。
 *
 * 与政策智库同属「政策与信息」—— 审查 D4 把这一组从「就业与资料」里分出来。
 * 这条链的终点就是政策库（10d 一键归档入政策库），两者是一件事的两端，
 * 同组相邻。图标用 Download 而不是 Link：用户在这个页面上做的事是
 * "把页面上的东西取回来"，不是"收藏一个网址"。
 */
registerDomain({
  id: 'feeds',
  label: '信息采集',
  icon: 'Download',
  group: '政策与信息',
  editions: ['counselor'],
  routes: [
    {
      path: '/feeds',
      name: 'Feeds',
      component: () => import('../../views/Feeds.vue')
    }
  ]
})
