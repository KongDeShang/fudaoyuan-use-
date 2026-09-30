import { registerDomain } from '../registry'

registerDomain({
  id: 'backup',
  label: '备份与迁移',
  icon: 'Upload',
  group: '系统',
  routes: [
    {
      path: '/backup',
      name: 'Backup',
      component: () => import('../../views/Backup.vue')
    }
  ]
})
