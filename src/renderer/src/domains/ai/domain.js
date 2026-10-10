/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'ai',
  label: 'AI 助手',
  icon: 'MagicStick',
  group: '系统',
  routes: [
    {
      path: '/ai',
      name: 'Ai',
      component: () => import('../../views/Ai.vue')
    }
  ]
})
