import { registerDomain } from '../registry'

registerDomain({
  id: 'dorm',
  label: '宿舍管理',
  icon: 'House',
  group: '学生事务',
  policyCategory: '学生管理',
  routes: [
    {
      path: '/dorm',
      name: 'Dorm',
      component: () => import('../../views/Dorm.vue')
    }
  ]
})
