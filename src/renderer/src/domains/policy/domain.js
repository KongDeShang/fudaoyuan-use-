import { registerDomain } from '../registry'

registerDomain({
  id: 'policy',
  label: '政策智库',
  icon: 'Document',
  group: '就业与资料',
  routes: [
    {
      path: '/policy',
      name: 'Policy',
      component: () => import('../../views/Policy.vue')
    }
  ]
})
