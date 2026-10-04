import { createRouter, createWebHashHistory } from 'vue-router'
import { getRoutes } from '../domains/registry'
import { installFeatureGuard } from '../features/routeGuard'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    ...getRoutes(),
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