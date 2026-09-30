import { registerDomain } from '../registry'

registerDomain({
  id: 'honor',
  label: '评优榜样',
  icon: 'Trophy',
  group: '学业与资助',
  routes: [
    {
      path: '/honor',
      name: 'Honor',
      component: () => import('../../views/Honor.vue')
    }
  ]
})
