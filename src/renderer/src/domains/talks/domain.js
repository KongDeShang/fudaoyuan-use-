import { registerDomain } from '../registry'

registerDomain({
  id: 'talks',
  label: '谈心谈话',
  icon: 'ChatDotRound',
  group: '学生事务',
  order: 0,
  routes: [
    {
      path: '/talks',
      name: 'Talks',
      component: () => import('../../views/Talks.vue')
    }
  ]
})
