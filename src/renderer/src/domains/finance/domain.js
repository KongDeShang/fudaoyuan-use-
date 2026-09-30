import { registerDomain } from '../registry'

registerDomain({
  id: 'finance',
  label: '家庭困难',
  icon: 'Coin',
  group: '学业与资助',
  routes: [
    {
      path: '/finance',
      name: 'Finance',
      component: () => import('../../views/Finance.vue')
    }
  ]
})
