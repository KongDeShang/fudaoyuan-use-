/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { createRouter, createWebHashHistory } from 'vue-router'
import { getRoutes } from '../domains/registry'
import { installFeatureGuard } from '../features/routeGuard'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    ...getRoutes(),
    // 1.2 的 /trial-preview 与 1.4 的 /upgrade 在批次六撤掉：那两页各自手写了一份
    // "哪一档有什么"（一份 3 档价格卡、一份能力样例卡），与代码里的档位定义各说各话，
    // 也正是"设置页太啰嗦"的一部分。现在「升级档位」让系统浏览器打开一份**由定义现算**
    // 的对比页（utils/tierDoc.js），激活码入口本来就在设置页的「授权与升级」里。
    {
      // 2.5 学生对比：从「学生档案」勾选进入（?ids= 逗号分隔）
      path: '/compare',
      component: () => import('../views/CompareView.vue')
    },
    {
      path: '/',
      redirect: '/home'
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/home'
    }
  ]
})

// 档位门控（批次 0）。现在**没有一条路由挂 meta.featureFlag**，所以它一次都不拦 ——
// 批次一起给新页面挂上，守卫才开始生效（见 features/routeGuard.js 的说明）。
// 装在路由定义之后：守卫要按最终那张表判定。
installFeatureGuard(router)

export default router