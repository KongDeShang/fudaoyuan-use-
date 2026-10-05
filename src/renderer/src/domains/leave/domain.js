import { registerDomain } from '../registry'

registerDomain({
  id: 'leave',
  label: '假期动向',
  icon: 'Position',
  group: '学生事务',
  policyCategory: '学生管理',
  routes: [
    {
      path: '/leave',
      name: 'Leave',
      component: () => import('../../views/Leave.vue')
    }
  ]
})
