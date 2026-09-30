import { registerDomain } from '../registry'

registerDomain({
  id: 'meeting',
  label: '主题班会',
  icon: 'Microphone',
  group: '党团与关怀',
  routes: [
    {
      path: '/meeting',
      name: 'Meeting',
      component: () => import('../../views/Meeting.vue')
    }
  ]
})
