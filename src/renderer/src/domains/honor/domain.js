import { registerDomain } from '../registry'

registerDomain({
  id: 'honor',
  label: '评优榜样',
  icon: 'Trophy',
  group: '学业与资助',
  policyCategory: '学生管理',   // 评奖评优办法
  routes: [
    {
      path: '/honor',
      name: 'Honor',
      component: () => import('../../views/Honor.vue')
    }
  ]
})
