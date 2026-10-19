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
  // 工作台组第一位（2026-10-15 · K 批，方向反转）：此前是「系统组 + hidden」，
  // 注释写着"侧边栏不挂 AI 入口"。用户拍板改为：**侧栏是第一入口**，点击进 /ai 整页；
  // 右下悬浮球与 Ctrl+J 抽屉照旧保留 —— 四个入口（侧栏/首页横条/悬浮球/快捷键）并存。
  group: '工作台',
  order: 0,
  featureFlag: 'ai.chat',
  routes: [
    {
      path: '/ai',
      name: 'Ai',
      component: () => import('../../views/Ai.vue')
    }
  ]
})
