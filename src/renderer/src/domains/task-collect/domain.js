/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

import { registerDomain } from '../registry'

/**
 * 任务收集（B2-2）。
 *
 * 单独成域而不是塞进「工作任务」：那页的日程/备忘录是辅导员与班干部的内部工作台，
 * 普通学生（学号进入）不该看到；而收集任务必须让学生进来提交。
 * 共享仍是同一套：mutation、备份、脱敏、北京时间、名单口径。
 */
registerDomain({
  id: 'task-collect',
  label: '任务收集',
  icon: 'Tickets',
  group: '学生事务',
  order: 2,
  policyCategory: '学生管理',
  editions: ['counselor', 'cadre'],
  routes: [
    {
      path: '/task-collect',
      name: 'TaskCollect',
      component: () => import('../../views/TaskCollect.vue')
    }
  ]
})
