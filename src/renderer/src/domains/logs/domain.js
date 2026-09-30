import { registerDomain } from '../registry'

registerDomain({
  id: 'logs',
  label: '操作日志',
  icon: 'List',
  group: '系统',
  routes: [
    {
      path: '/logs',
      name: 'Logs',
      component: () => import('../../views/Logs.vue')
    }
  ]
})
