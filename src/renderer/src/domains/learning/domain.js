import { registerDomain } from '../registry'

registerDomain({
  id: 'learning',
  label: '学习助手',
  icon: 'Reading',
  group: '就业与资料',
  routes: [
    {
      path: '/learning',
      name: 'Learning',
      component: () => import('../../views/Learning.vue')
    }
  ]
})
