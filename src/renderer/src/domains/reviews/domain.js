/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { registerDomain } from '../registry'

/** 班级评议（C3）：评优/资助评议批次总览，两端一致（班委版同样可见）。 */
registerDomain({
  id: 'reviews',
  label: '班级评议',
  icon: 'Stamp',
  group: '学业与资助',
  order: 40,
  routes: [
    {
      path: '/reviews',
      name: 'Reviews',
      component: () => import('../../views/Reviews.vue')
    },
    // P-4：评议批次详情全页（点击长条卡片进入，不再用抽屉）。
    {
      path: '/reviews/:module/:id?',
      name: 'ReviewRound',
      component: () => import('../../views/ReviewRoundPage.vue'),
      props: true
    }
  ]
})
