import { registerDomain } from '../registry'

/**
 * 政策智库。
 *
 * 单列在「政策与信息」里（审查 D4）：这一栏是"查依据"的地方，
 * 和「就业与资料」下的班务资料、毕业生就业不是一回事。同组的
 * 「信息采集」是它的上游 —— 采集到的通知可一键归档进来。
 */
registerDomain({
  id: 'policy',
  label: '政策智库',
  icon: 'Document',
  group: '政策与信息',
  routes: [
    {
      path: '/policy',
      name: 'Policy',
      component: () => import('../../views/Policy.vue')
    }
  ]
})
