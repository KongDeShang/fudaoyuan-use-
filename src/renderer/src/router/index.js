import { createRouter, createWebHashHistory } from 'vue-router'
import { getRoutes } from '../domains/registry'
import { installFeatureGuard } from '../features/routeGuard'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    ...getRoutes(),
    {
      // 1.2 专业版能力预览页（不挂侧边栏菜单，设置页「查看专业版能力」进入）
      path: '/trial-preview',
      component: () => import('../views/TrialPreview.vue')
    },
    {
      // 2.5 学生对比：从「学生档案」勾选进入（?ids= 逗号分隔）
      path: '/compare',
      component: () => import('../views/CompareView.vue')
    },
    {
      // 1.4 升级页：档位对比 + 价格 + 激活码 + 购买外链
      path: '/upgrade',
      component: () => import('../views/Upgrade.vue')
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