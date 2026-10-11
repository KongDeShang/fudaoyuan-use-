/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'docs',
  label: '资料库',
  icon: 'Files',
  group: '就业与资料',
  // 显式排序：本组现在是 毕业生就业(默认 0) → 往届毕业生(1) → 资料库(2)。
  // 不给显式值时靠 main.js 的注册顺序兜底，谁调一下 import 次序就静默错位。
  order: 2,
  routes: [
    {
      path: '/docs',
      name: 'Docs',
      component: () => import('../../views/Docs.vue')
    }
  ]
})
