import { registerDomain } from '../registry'

/**
 * 信息采集（批次八）。
 *
 * 放在「就业与资料」里、紧挨着政策智库：这条链的终点就是政策库
 * （10d 一键归档入政策库），两者是一件事的两端。图标用 Download 而不是
 * Link：用户在这个页面上做的事是"把页面上的东西取回来"，不是"收藏一个网址"。
 */
registerDomain({
  id: 'feeds',
  label: '信息采集',
  icon: 'Download',
  group: '就业与资料',
  routes: [
    {
      path: '/feeds',
      name: 'Feeds',
      component: () => import('../../views/Feeds.vue')
    }
  ]
})
