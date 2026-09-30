import { registerDomain } from '../registry'

registerDomain({
  id: 'talks',
  label: '谈心谈话',
  icon: 'ChatDotRound',
  group: '工作台',
  order: 4,
  routes: [
    {
      path: '/talks',
      name: 'Talks',
      component: () => import('../../views/Talks.vue')
    }
  ]
})
