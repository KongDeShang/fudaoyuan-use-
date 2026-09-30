import { registerDomain } from '../registry'

registerDomain({
  id: 'node',
  label: '工作节点',
  icon: 'Calendar',
  group: '就业与资料',
  routes: [
    {
      path: '/node',
      name: 'Node',
      component: () => import('../../views/Node.vue')
    }
  ]
})
