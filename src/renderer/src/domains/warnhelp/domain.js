import { registerDomain } from '../registry'

registerDomain({
  id: 'warnhelp',
  label: '学业预警',
  icon: 'Bell',
  group: '学业与资助',
  routes: [
    {
      path: '/warnhelp',
      name: 'Warnhelp',
      component: () => import('../../views/Warnhelp.vue')
    }
  ]
})
