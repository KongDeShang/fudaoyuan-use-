import { createRouter, createWebHashHistory } from 'vue-router'
import { getRoutes } from '../domains/registry'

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

export default router