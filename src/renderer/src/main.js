/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { createApp, h } from 'vue'
import { createPinia } from 'pinia'
import { ElConfigProvider } from 'element-plus'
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
// 2026-10-06 用户要求：撤掉「工作素材」「学习助手」，这两个模块的域注册一并删除
// （domain.js 与视图都没了）。资料库（docs）保留 —— 它是文件柜，与政策附件、
// 竞赛通知文件共用主进程通道，不是同类东西。
import './domains/docs/domain'
import './domains/settings/domain'
import './domains/health/domain'
import './domains/ai/domain'
import './domains/logs/domain'
import './domains/models/domain'
import './domains/help/domain'
import './domains/import-center/domain'

import App from './App.vue'
import router from './router'
import { installRendererErrorHandlers, recordVueError } from './utils/rendererErrors'
import { vActivate } from './utils/a11y'
import { ICONS } from './utils/iconRegistry.generated'

/**
 * 界面语言（缺陷清单第 5 条）。
 *
 * 这里原先写的是 `app.config.globalProperties.$ELEMENT = { locale: zhCn }` ——
 * 那是 Element **1.x** 的约定。EP 2.x 全树已经没有 $ELEMENT 这个概念
 * （`element-plus/es/hooks/use-locale` 只认 provide 进来的 locale，认不到就回落到
 * `en_default`），于是"设了语言包"这件事在代码里看得见、在界面上却从没发生过：
 * 删除确认弹窗是 OK / Cancel，el-table 的空态是 "No Data"，日期选择器的月份是英文。
 * 那句死配置已删，换成真正生效的这一层。
 *
 * 为什么必须是**最外层**、而不是包在某个视图或 App.vue 的模板里：
 *   · 树内的组件（表格/选择器/日期）靠 provide 取 locale，包在哪一层就只影响
 *     哪一层往下 —— 挂在视图里等于换一页就变回英文；
 *   · ElMessage / ElMessageBox 这类**服务**是把 vnode 挂到 body 上的，它们在
 *     组件树之外，取的是 EP 模块级的那份全局 config。而 ConfigProvider 在 setup
 *     里调 provideGlobalConfig 时，只要那份全局 config 还是空的就会顺带写上它 ——
 *     也就是说"第一个挂载的 ConfigProvider 就是全局的那一份"。摆在根上，这条
 *     时序不用猜：它一定是最先挂载的那个。
 *
 * 没用 `app.use(ElementPlus, { locale })`：这是文档里的另一条路，但本项目的 EP
 * 组件是按需引入的（unplugin-vue-components），那样做会把整套组件全局注册一遍
 * 再打进包 —— 换个语言包的代价不该是几百 KB 用不上的代码。
 */
const Root = {
  name: 'AppRoot',
  render: () => h(ElConfigProvider, { locale: zhCn }, { default: () => h(App) })
}

const app = createApp(Root)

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
// 只注册"代码里真的用到的"那批（由 scripts/gen-icons.mjs 扫描生成）——
// `<component :is="item.icon">` 这类按字符串取图标的名字也在扫描口径里，
// 新增图标漏注册会被 tests/iconRegistry.test.js 拦住。
for (const [name, icon] of Object.entries(ICONS)) {
  app.component(name, icon)
}

app.use(createPinia())
app.use(router)

// 键盘可达性：把全项目的 `<div @click>` 卡片接进 tab 序列（说明见 utils/a11y.js）。
// 全局注册而不是在每个组件里 import —— 五十多个文件要用它，逐个 import 只会
// 让"哪几个文件支持键盘"变成一件要靠搜索才知道的事。
app.directive('activate', vActivate)

app.mount('#app')
