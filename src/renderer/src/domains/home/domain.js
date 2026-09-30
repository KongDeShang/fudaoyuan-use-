import { registerDomain } from '../registry'

registerDomain({
  id: 'home',
  label: '今日概览',
  icon: 'HomeFilled',
  group: '工作台',
  order: 1,
  routes: [
    {
      path: '/home',
      name: 'Home',
      component: () => import('../../views/Home.vue')
    }
  ]
})