import { registerDomain } from '../registry'

registerDomain({
  id: 'settings',
  label: '设置',
  icon: 'Setting',
  group: '系统',
  routes: [
    {
      path: '/settings',
      name: 'Settings',
      component: () => import('../../views/Settings.vue')
    }
  ]
})
