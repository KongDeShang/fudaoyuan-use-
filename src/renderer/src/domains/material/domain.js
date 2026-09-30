import { registerDomain } from '../registry'

registerDomain({
  id: 'material',
  label: '工作素材',
  icon: 'Folder',
  group: '就业与资料',
  routes: [
    {
      path: '/material',
      name: 'Material',
      component: () => import('../../views/Material.vue')
    }
  ]
})
