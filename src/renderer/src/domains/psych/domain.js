import { registerDomain } from '../registry'

registerDomain({
  id: 'psych',
  label: '心理摸排',
  icon: 'FirstAidKit',
  group: '党团与关怀',
  policyCategory: '心理教育',
  routes: [
    {
      path: '/psych',
      name: 'Psych',
      component: () => import('../../views/Psych.vue')
    }
  ]
})
