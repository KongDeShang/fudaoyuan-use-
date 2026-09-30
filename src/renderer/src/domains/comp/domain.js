import { registerDomain } from '../registry'

registerDomain({
  id: 'comp',
  label: '科创竞赛',
  icon: 'Medal',
  group: '学业与资助',
  routes: [
    {
      path: '/comp',
      name: 'Comp',
      component: () => import('../../views/Comp.vue')
    }
  ]
})
