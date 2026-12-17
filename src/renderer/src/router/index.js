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
    // 2.5 学生对比原先手写在这里（没有 domainId，只能靠路由守卫的兜底规则拦）。
    // B-9 起由 domains/students 声明，与其他业务页走同一套域过滤与身份判定。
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

// 路由加载失败兜底（2026-12-03 P1-5）：所有业务页都是懒加载 `() => import(...)`，
// chunk 加载失败（升级后旧 hash、磁盘问题、打包产物损坏）时导航中止，内容区
// 原地空白 —— 之前没有任何 onError，错误只进控制台。这里记录到与 Vue 全局
// 错误同一个通道（rendererErrors），并打回首页：首页 chunk 通常已在内存里，
// 比留在一页"看得见骨架、点不动内容"的空白好得多。
router.onError((/** @type {any} */ error, /** @type {any} */ to) => {
  import('../utils/rendererErrors')
    .then(({ recordError }) => recordError('router', error, { path: to && to.fullPath }))
    .catch(() => {})
  if (String(to && to.fullPath || '') !== '/home') {
    router.push('/home').catch(() => {})
  }
})

export default router