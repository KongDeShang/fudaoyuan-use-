import { registerDomain } from '../registry'

registerDomain({
  id: 'pcontact',
  label: '家长联系',
  icon: 'ChatDotRound',
  group: '学生事务',
  routes: [
    {
      path: '/pcontact',
      name: 'Pcontact',
      component: () => import('../../views/Pcontact.vue')
    }
  ]
})
