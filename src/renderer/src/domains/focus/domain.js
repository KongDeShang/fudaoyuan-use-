import { registerDomain } from '../registry'

registerDomain({
  id: 'focus',
  label: '重点学生',
  icon: 'Lock',
  group: '党团与关怀',
  routes: [
    {
      path: '/focus',
      name: 'Focus',
      component: () => import('../../views/Focus.vue')
    }
  ]
})
