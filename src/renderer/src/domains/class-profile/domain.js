/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

import { registerDomain } from '../registry'

/**
 * 班级画像（P3-3）：班级级趋势与风险看板。
 *
 * 辅导员端专用：班委端是单班工作区，跨班汇总看板没有意义（AGENTS.md §5），
 * 所以这里显式 `editions: ['counselor']`，班委端不出现这个入口。
 */
registerDomain({
  id: 'class-profile',
  label: '班级画像',
  icon: 'DataAnalysis',
  group: '工作台',
  order: 4,
  editions: ['counselor'],
  routes: [
    {
      path: '/class-profile',
      name: 'ClassProfile',
      component: () => import('../../views/ClassProfile.vue')
    }
  ]
})
