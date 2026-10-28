/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { registerDomain } from '../registry'

registerDomain({
  id: 'alumni',
  label: '往届毕业生',
  icon: 'FolderOpened',
  // 2026-10-06：从「学生事务」组挪下来。归档这条线（谁毕业了、毕业后去哪）
  // 跟毕业生就业、资料库是一件事，放在一起找得着；它原先在「学生事务」
  // 组排最后，与同组的考勤/宿舍/处分并不是一回事。
  group: '就业与资料',
  order: 1,
  // Q-2：班委端不提供往届毕业生。
  editions: ['counselor'],
  routes: [
    {
      path: '/alumni',
      name: 'Alumni',
      component: () => import('../../views/Alumni.vue')
    }
  ]
})
