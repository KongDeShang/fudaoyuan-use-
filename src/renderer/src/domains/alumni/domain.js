import { registerDomain } from '../registry'

registerDomain({
  id: 'alumni',
  label: '往届毕业生',
  icon: 'FolderOpened',
  group: '学生事务',
  order: 12,
  routes: [
    {
      path: '/alumni',
      name: 'Alumni',
      component: () => import('../../views/Alumni.vue')
    }
  ]
})
