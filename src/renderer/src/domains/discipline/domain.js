import { registerDomain } from '../registry'

registerDomain({
  id: 'discipline',
  label: '记过处分',
  icon: 'Warning',
  group: '学生事务',
  policyCategory: '学生管理',
  routes: [
    {
      path: '/discipline',
      name: 'Discipline',
      component: () => import('../../views/Discipline.vue')
    }
  ]
})
