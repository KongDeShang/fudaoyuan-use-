import { registerDomain } from '../registry'

registerDomain({
  id: 'students',
  label: '学生档案',
  icon: 'User',
  group: '工作台',
  order: 3,
  routes: [
    {
      path: '/students',
      name: 'Students',
      component: () => import('../../views/Students.vue')
    }
  ]
})