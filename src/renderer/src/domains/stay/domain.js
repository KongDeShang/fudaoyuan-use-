import { registerDomain } from '../registry'

registerDomain({
  id: 'stay',
  label: '校外住宿',
  icon: 'HomeFilled',
  group: '学生事务',
  policyCategory: '学生管理',
  routes: [
    {
      path: '/stay',
      name: 'Stay',
      component: () => import('../../views/Stay.vue')
    }
  ]
})
