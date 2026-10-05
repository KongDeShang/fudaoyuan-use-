import { registerDomain } from '../registry'

registerDomain({
  id: 'attendance',
  label: '考勤管理',
  icon: 'Clock',
  group: '学生事务',
  policyCategory: '学生管理',
  routes: [
    {
      path: '/attendance',
      name: 'Attendance',
      component: () => import('../../views/Attendance.vue')
    }
  ]
})
