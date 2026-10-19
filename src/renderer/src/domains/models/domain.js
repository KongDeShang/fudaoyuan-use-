/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

/**
 * 本地模型 —— 入口在**设置页第 2 栏**（「模型与联网」），这里保留路由与域本身。
 *
 * 这里原先写着"刻意做成侧边栏独立入口、理由是发现性"，批次六明确推翻了这条：
 * 用户提的是「设置页里找不到该去哪儿看」（AI 不润色时满侧边栏找），
 * 而侧边栏「系统」组下多一行 470MB~1GB 的模型管理，收益不如让设置页按类分栏。
 * 代价是发现性下降 —— 由 AI 面板空态里那句指路（AiChatPanel → 设置第 2 栏）兜住。
 *
 * 域本身**不删**：`/models` 路由照旧（`hidden` 只是不进侧边栏菜单），
 * 快捷键表、域注册表、诊断信息里的入口清单都不必跟着改。
 */
registerDomain({
  id: 'models',
  label: '本地模型',
  icon: 'Cpu',
  group: '系统',
  hidden: true,
  featureFlag: 'ai.chat',
  routes: [
    {
      path: '/models',
      name: 'Models',
      component: () => import('../../views/ModelHub.vue')
    }
  ]
})
