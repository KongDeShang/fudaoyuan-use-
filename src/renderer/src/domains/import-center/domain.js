/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

/**
 * 批量导入中心：全量类型的独立页面，不占侧边栏。
 * 2026-10-22 二次调整：导入是任务，不是常驻目的地。
 * 入口放在首次引导、首页空库、学生页导入和命令面板；
 * 各栏目页仍保留就近导入。
 */
registerDomain({
  id: 'import-center',
  label: '批量导入',
  icon: 'Upload',
  group: '工作台',
  order: 4,
  hidden: true,
  routes: [
    {
      path: '/import-center',
      name: 'ImportCenter',
      component: () => import('../../views/ImportCenter.vue')
    }
  ]
})
