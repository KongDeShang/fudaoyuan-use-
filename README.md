# 教育工作台 (Edu Workbench)

融合辅导员工作台、矿山智工、班主任工作台三个项目精华的 Vue 3 全功能平台。

## 技术栈

- **前端框架**: Vue 3.5+ (Composition API + `<script setup>`)
- **UI 组件库**: Element Plus 2.14+
- **状态管理**: Pinia 4+
- **路由**: Vue Router 4 (Hash 模式)
- **图表**: ECharts 6 + vue-echarts
- **构建工具**: Vite 8
- **桌面框架**: Electron 44 (可选)
- **数据库**: sql.js (Electron) / IndexedDB + localStorage (Web)

## 快速开始

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 构建生产版本
npm run build

# 启动 Electron 桌面端
npm run electron:dev

# 打包桌面应用
npm run electron:build:win
```

## 项目结构

```
edu-workbench/
├── src/
│   ├── main/                    # Electron 主进程
│   ├── preload/                 # Electron 预加载
│   └── renderer/                # 渲染端（Vue 应用）
│       ├── index.html
│       ├── public/
│       └── src/
│           ├── main.js          # Vue 入口
│           ├── App.vue          # 主外壳
│           ├── router/          # 路由
│           ├── domains/         # 域注册中心
│           ├── views/           # 页面视图
│           ├── components/      # 复用组件
│           ├── stores/          # Pinia stores
│           ├── composables/     # 组合式函数
│           ├── styles/          # 设计系统
│           └── utils/           # 工具模块
├── scripts/                     # 构建/测试脚本
├── tests/                       # 测试
├── docs/                        # 文档
└── resources/                   # 资源文件
```

## 功能模块

### 工作台
- 今日概览 (Dashboard)
- 工作任务 (Tasks)
- 学生档案 (Students)
- 谈心谈话 (Talks)

### 学生事务
- 考勤管理 (Attendance)
- 宿舍管理 (Dorm)
- 假期动向 (Leave)
- 家长联系 (Pcontact)
- 校外住宿 (Stay)
- 记过处分 (Discipline)

### 学业与资助
- 学业预警 (Warnhelp)
- 成绩管理 (Scores)
- 家庭困难 (Finance)
- 评优榜样 (Honor)
- 科创竞赛 (Comp)

### 党团与关怀
- 党员发展 (Party)
- 班团组织 (Org)
- 主题班会 (Meeting)
- 重点学生 (Focus)
- 心理摸排 (Psych)
- 安全事件 (Safety)

### 就业与资料
- 毕业生就业 (Graduate)
- 政策智库 (Policy)
- 工作素材 (Material)
- 工作节点 (Node)
- 学习助手 (Learning)

### 系统与 AI
- 设置 (Settings)
- AI 助手 (AI)
- 备份与迁移 (Backup)
- 操作日志 (Logs)

## 主题

支持 4 套主题：
1. **深空玻璃** (glass) — 深色毛玻璃风格
2. **曜石蓝** (sapphire) — 深海军蓝侧栏
3. **暖色珊瑚** (coral) — 暖奶油色调
4. **薄荷绿** (mint) — 清新绿色

## License

UNLICENSED