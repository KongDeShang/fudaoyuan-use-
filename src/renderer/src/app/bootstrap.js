/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { createApp, h } from 'vue'
import { createPinia } from 'pinia'
import { ElConfigProvider } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import '../styles/tokens.css'
import 'element-plus/theme-chalk/el-message.css'
import 'element-plus/theme-chalk/el-message-box.css'
import '../styles/layout.css'
import '../styles/feedback.css'
import '../registerDomains'
import router from '../router'
import { installRendererErrorHandlers, recordVueError } from '../utils/rendererErrors'
import { vActivate } from '../utils/a11y'
import { ICONS } from '../utils/iconRegistry.generated'

/**
 * 两个产品入口共用的 Vue 启动层。
 *
 * 只处理与产品无关的注册：Element Plus 语言包、Pinia、路由、错误收集、
 * 图标和键盘指令。产品外壳由调用方传入，产品判断不进入业务页面。
 */
export function bootstrapApp(RootComponent) {
  const Root = {
    name: 'AppRoot',
    render: () => h(ElConfigProvider, { locale: zhCn }, { default: () => h(RootComponent) })
  }

  const app = createApp(Root)
  installRendererErrorHandlers()
  app.config.errorHandler = (error, instance, info) => {
    recordVueError(error, instance, info)
    console.error('[界面错误]', info, error)
  }

  for (const [name, icon] of Object.entries(ICONS)) app.component(name, icon)

  app.use(createPinia())
  app.use(router)
  app.directive('activate', vActivate)
  app.mount('#app')
  return app
}
