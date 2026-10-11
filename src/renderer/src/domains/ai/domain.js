/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'ai',
  label: 'AI 助手',
  icon: 'MagicStick',
  group: '系统',
  // 侧边栏不挂 AI 入口：首页工作台已有大面板、全局右下角有悬浮球，
  // 再在菜单里放一项只是多占一行。路由保留 —— 命令面板「打开 AI 助手」仍直达 /ai。
  hidden: true,
  routes: [
    {
      path: '/ai',
      name: 'Ai',
      component: () => import('../../views/Ai.vue')
    }
  ]
})
