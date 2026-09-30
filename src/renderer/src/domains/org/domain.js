import { registerDomain } from '../registry'

registerDomain({
  id: 'org',
  label: '班团组织',
  icon: 'UserFilled',
  group: '党团与关怀',
  routes: [
    {
      path: '/org',
      name: 'Org',
      component: () => import('../../views/Org.vue')
    }
  ]
})
