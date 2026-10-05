import { registerDomain } from '../registry'

registerDomain({
  id: 'graduate',
  label: '毕业生就业',
  icon: 'School',
  group: '就业与资料',
  policyCategory: '就业政策',
  routes: [
    {
      path: '/graduate',
      name: 'Graduate',
      component: () => import('../../views/Graduate.vue')
    }
  ]
})
