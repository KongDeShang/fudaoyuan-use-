import { createApp } from 'vue'
import { createPinia } from 'pinia'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
// 样式层叠顺序：EP 默认色 < tokens.css 主题覆盖 < 业务组件内联样式
import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import './styles/tokens.css'
import 'element-plus/theme-chalk/el-message.css'
import 'element-plus/theme-chalk/el-message-box.css'
// 外壳布局样式放最后：`.app-main` / `.app-header` 与 EP 的 `.el-main` / `.el-header`
// 特异性相同，靠源码顺序取胜，必须排在 EP 全部样式之后。
import './styles/layout.css'
// 全局对话框/反馈样式补丁（无对应组件的 ElMessageBox 内容），同样要压在 EP 之后
import './styles/feedback.css'

// 域注册（side-effect import 触发 registerDomain）
import './domains/home/domain'
import './domains/tasks/domain'
import './domains/students/domain'
import './domains/talks/domain'
import './domains/attendance/domain'
import './domains/dorm/domain'
import './domains/leave/domain'
import './domains/pcontact/domain'
import './domains/stay/domain'
import './domains/discipline/domain'
import './domains/warnhelp/domain'
import './domains/scores/domain'
import './domains/timetable/domain'
import './domains/finance/domain'
import './domains/honor/domain'
import './domains/comp/domain'
import './domains/party/domain'
import './domains/org/domain'
import './domains/meeting/domain'
import './domains/focus/domain'
import './domains/psych/domain'
import './domains/safety/domain'
import './domains/graduate/domain'
import './domains/alumni/domain'
import './domains/policy/domain'
// 信息采集（批次八）：与政策智库相邻 —— 采回来的条目最终就归档进政策库
import './domains/feeds/domain'
import './domains/material/domain'
import './domains/docs/domain'
import './domains/learning/domain'
import './domains/settings/domain'
import './domains/health/domain'
import './domains/ai/domain'
import './domains/logs/domain'
import './domains/models/domain'

import App from './App.vue'
import router from './router'
import * as ElementPlusIcons from '@element-plus/icons-vue'
import { installRendererErrorHandlers, recordVueError } from './utils/rendererErrors'
import { vActivate } from './utils/a11y'

const app = createApp(App)

// 运行期错误收集（诊断导出时带走）。装在 mount 之前 —— 挂载本身就会跑一遍
// 所有组件的 setup 与模板，装晚了恰好错过最集中的一段报错。
// Vue 的组件错误不会冒泡到 window.error，所以必须同时挂 app.config.errorHandler：
// 只勾 window 的话，模板与生命周期里的报错一条都收不到，而那是最常见的一类。
installRendererErrorHandlers()
app.config.errorHandler = (error, instance, info) => {
  recordVueError(error, instance, info)
  // 记录之外仍然打到控制台：开发时该看见的还得看见，不要因为"已经记进缓冲"就静音
  console.error('[界面错误]', info, error)
}

// 图标组件必须显式全局注册。
//
// vite.config 里的 unplugin-vue-components 只配了 ElementPlusResolver，而它
// **只解析 `El` 开头的名字**（resolver 里有 /^El[A-Z]/ 的判断），
// <Search />、<Fold />、<Brush /> 这些裸图标名一个都解析不了。生产构建里 Vue
// 不报"Failed to resolve component"，而是把未知标签原样渲染成空元素——于是
// 侧边栏 30 个导航项的图标、顶栏两个按钮、各处 <el-icon><Plus /></el-icon>
// 全是空的。lint 绿、build 绿、逐像素对比也看不出来（前后一样空）。
//
// 注册全部 293 个而不是只注册用到的那批：域名菜单用
// `<component :is="item.icon">` 按**字符串**取图标（27 个名字，散在 30 个
// domain.js 里），白名单漏一个就是同一个 bug 静默复发。
for (const [name, icon] of Object.entries(ElementPlusIcons)) {
  app.component(name, icon)
}

app.use(createPinia())
app.use(router)

// 键盘可达性：把全项目的 `<div @click>` 卡片接进 tab 序列（说明见 utils/a11y.js）。
// 全局注册而不是在每个组件里 import —— 五十多个文件要用它，逐个 import 只会
// 让"哪几个文件支持键盘"变成一件要靠搜索才知道的事。
app.directive('activate', vActivate)
app.config.globalProperties.$ELEMENT = { locale: zhCn }

app.mount('#app')