import { registerDomain } from '../registry'

registerDomain({
  id: 'scores',
  label: '成绩管理',
  icon: 'DataLine',
  group: '学业与资助',
  routes: [
    {
      path: '/scores',
      name: 'Scores',
      component: () => import('../../views/Scores.vue')
    }
  ]
})
