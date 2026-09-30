import { registerDomain } from '../registry'

registerDomain({
  id: 'ai',
  label: 'AI 助手',
  icon: 'MagicStick',
  group: '系统',
  routes: [
    {
      path: '/ai',
      name: 'Ai',
      component: () => import('../../views/Ai.vue')
    }
  ]
})
