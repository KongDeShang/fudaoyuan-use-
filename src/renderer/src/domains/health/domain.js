/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

/**
 * 数据体检 —— 入口在**设置页第 3 栏**（「数据与备份」里的数据体检面板），
 * 这里保留路由与域本身。
 *
 * `hidden` 只表示"不占侧边栏那一行"，三条既有入口因此**一个都不用改**：
 *   · Alt+9（App.vue 的快捷键表末位 '/health'）
 *   · 通知中心「数据体检发现 N 类缺口」点进来（notifyCenter → AppHeader 的 router.push）
 *   · AI 问答里的「数据体检」意图（出文字报告，不跳页）
 */
registerDomain({
  id: 'health',
  label: '数据体检',
  icon: 'FirstAidKit',
  group: '系统',
  order: 2,
  hidden: true,
  routes: [
    {
      path: '/health',
      name: 'Health',
      component: () => import('../../views/Health.vue')
    }
  ]
})
