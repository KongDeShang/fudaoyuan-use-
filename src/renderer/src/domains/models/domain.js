import { registerDomain } from '../registry'

/**
 * 本地模型——刻意做成侧边栏里的**独立入口**，而不是塞进「设置」的一个分页。
 *
 * 理由是可发现性：模型有 470 MB 到 1.1 GB，下载要几分钟，档位切换会改变
 * AI 助手的回答质量。埋在设置页里，用户遇到"AI 没润色"时根本找不到该去哪儿看。
 * 徐工同样把它单列，这里沿用。
 *
 * 归到「系统」分组：这是运行环境，不是业务数据。
 */
registerDomain({
  id: 'models',
  label: '本地模型',
  icon: 'Cpu',
  group: '系统',
  routes: [
    {
      path: '/models',
      name: 'Models',
      component: () => import('../../views/ModelHub.vue')
    }
  ]
})
