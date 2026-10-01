import { registerDomain } from '../registry'

registerDomain({
  id: 'timetable',
  label: '课表管理',
  icon: 'Calendar',
  group: '学业与资助',
  routes: [
    {
      path: '/timetable',
      name: 'Timetable',
      component: () => import('../../views/Timetable.vue')
    }
  ]
})
