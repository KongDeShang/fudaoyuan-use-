/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

/**
 * 使用指南：入口在顶栏问号与设置页，不占侧边栏。
 * 场景内容在 content/help/scenarios.js；路由必须真实存在，由测试校验。
 */
registerDomain({
  id: 'help',
  label: '使用指南',
  icon: 'QuestionFilled',
  group: '系统',
  hidden: true,
  routes: [
    {
      path: '/help',
      name: 'HelpCenter',
      component: () => import('../../views/HelpCenter.vue')
    }
  ]
})
