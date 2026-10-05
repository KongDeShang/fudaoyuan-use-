import { registerDomain } from '../registry'

registerDomain({
  id: 'party',
  label: '党团发展',
  icon: 'Flag',
  group: '党团与关怀',
  policyCategory: '党团建设',
  routes: [
    {
      path: '/party',
      name: 'Party',
      component: () => import('../../views/Party.vue')
    }
  ]
})
