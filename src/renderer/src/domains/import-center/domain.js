/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

/**
 * 批量导入中心：入口在设置 → 数据，不占侧边栏。
 * 各栏目页仍保留就近导入；这里是首次建档时的统一入口。
 */
registerDomain({
  id: 'import-center',
  label: '批量导入中心',
  icon: 'Upload',
  group: '系统',
  hidden: true,
  routes: [
    {
      path: '/import-center',
      name: 'ImportCenter',
      component: () => import('../../views/ImportCenter.vue')
    }
  ]
})
