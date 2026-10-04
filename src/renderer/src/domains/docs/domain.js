import { registerDomain } from '../registry'

registerDomain({
  id: 'docs',
  label: '资料库',
  icon: 'Files',
  group: '就业与资料',
  routes: [
    {
      path: '/docs',
      name: 'Docs',
      component: () => import('../../views/Docs.vue')
    }
  ]
})
