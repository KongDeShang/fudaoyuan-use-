import { registerDomain } from '../registry'

registerDomain({
  id: 'health',
  label: '数据体检',
  icon: 'FirstAidKit',
  group: '系统',
  order: 2,
  routes: [
    {
      path: '/health',
      name: 'Health',
      component: () => import('../../views/Health.vue')
    }
  ]
})
