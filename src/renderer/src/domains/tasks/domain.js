import { registerDomain } from '../registry'

registerDomain({
  id: 'tasks',
  label: '工作任务',
  icon: 'List',
  group: '工作台',
  order: 2,
  routes: [
    {
      path: '/tasks',
      name: 'Tasks',
      component: () => import('../../views/Tasks.vue')
    }
  ]
})