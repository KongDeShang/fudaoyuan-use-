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
import './domains/policy/domain'
import './domains/material/domain'
import './domains/node/domain'
import './domains/learning/domain'
import './domains/settings/domain'
import './domains/ai/domain'
import './domains/backup/domain'
import './domains/logs/domain'

import App from './App.vue'
import router from './router'

const app = createApp(App)

app.use(createPinia())
app.use(router)
app.config.globalProperties.$ELEMENT = { locale: zhCn }

app.mount('#app')