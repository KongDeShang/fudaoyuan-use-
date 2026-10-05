import { registerDomain } from '../registry'

registerDomain({
  id: 'safety',
  label: '安全事件',
  icon: 'CircleClose',
  group: '党团与关怀',
  policyCategory: '安全稳定',
  routes: [
    {
      path: '/safety',
      name: 'Safety',
      component: () => import('../../views/Safety.vue')
    }
  ]
})
