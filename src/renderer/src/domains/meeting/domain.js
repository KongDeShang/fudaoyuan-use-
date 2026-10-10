/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { registerDomain } from '../registry'

registerDomain({
  id: 'meeting',
  label: '主题班会',
  icon: 'Microphone',
  group: '党团与关怀',
  routes: [
    {
      path: '/meeting',
      name: 'Meeting',
      component: () => import('../../views/Meeting.vue')
    }
  ]
})
