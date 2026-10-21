/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

/**
 * 批量导入中心：首次建档的统一入口。
 * 2026-10-22 从「设置 → 数据」提升到侧边栏「工作台」：
 * 首次使用时用户先看到的是工作台，不该先学会进设置找导入。
 * 各栏目页仍保留就近导入。
 */
registerDomain({
  id: 'import-center',
  label: '批量导入',
  icon: 'Upload',
  group: '工作台',
  order: 4,
  routes: [
    {
      path: '/import-center',
      name: 'ImportCenter',
      component: () => import('../../views/ImportCenter.vue')
    }
  ]
})
