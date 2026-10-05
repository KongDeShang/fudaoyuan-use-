import { registerDomain } from '../registry'

registerDomain({
  id: 'warnhelp',
  label: '学业预警',
  icon: 'Bell',
  group: '学业与资助',
  policyCategory: '教学管理',   // 学业预警标准、补考重修规定
  routes: [
    {
      path: '/warnhelp',
      name: 'Warnhelp',
      component: () => import('../../views/Warnhelp.vue')
    }
  ]
})
