# 教育工作台 (Edu Workbench)

面向高校辅导员的离线学生工作平台。Vue 3 单页应用 + 可选 Electron 桌面端，
数据只存本机，不依赖任何后端服务。

## 技术栈

- **前端框架**: Vue 3.5+ (Composition API + `<script setup>`)
- **UI 组件库**: Element Plus 2.14+
- **状态管理**: Pinia 4+
- **路由**: Vue Router 4 (Hash 模式)
- **图表**: ECharts 6 + vue-echarts
- **构建工具**: Vite 8
- **桌面框架**: Electron 44（可选）
- **数据存储**: IndexedDB（localStorage 兜底）
- **备份加密**: WebCrypto (AES-256-GCM + PBKDF2-SHA256)

## 快速开始

```bash
# 安装依赖
npm install

# 启动开发服务器（浏览器，http://localhost:5173）
npm run dev

# 启动 Electron 桌面端
npm run electron:dev

# 构建生产版本（仅前端产物到 dist/）
npm run build

# 打包 Windows 安装包到 release/（离线包，内置模型）
npm run electron:build:win

# 打包在线包（不含模型，装完在「本地模型」页下载）
npm run electron:build:online:win

# 校验与测试
npm run lint
npm run test:run

# 随包模型自检（离线打包前会自动跑一次）
npm run check:model

# 安装包内容自检（打完包后会自动跑一次）
npm run verify:package
```

### 打包之前：随包模型

**离线包**（`electron:build*`）会把 `resources/models/` 打进安装目录，而那个目录在
`.gitignore` 里 —— 470MB 的 GGUF 不进 git。于是刚 clone 下来的仓库里**没有模型**，
此时直接打包会产出一个"名字叫离线包、里面没有模型"的安装包：安装、启动都正常，
只有到「本地模型」页才发现一个档位都用不了，而离线环境连下载都没得下。

`npm run check:model` 就是拦这件事的：它按档位表与内置清单核对每个 `.gguf` 的
**文件名、字节数、SHA-256**，任一项不对就以退出码 1 结束，并打印该把哪个文件放到哪里。
三个离线构建 script 已经把它串在最前面，用 `npm run electron:build:win` 就不会漏。
只打在线包时用 `electron:build:online:win` —— 那条路刻意不需要模型。

放模型：把 `qwen2.5-0.5b-instruct-q4_k_m.gguf`（约 469MB）放到
`resources/models/light/`；或者启动一次**在线包**在「本地模型」页下载，再从
`%APPDATA%/教育工作台/models/light/` 拷过去。

期望值的唯一真相是 `src/main/llm/ModelRegistry.js` 的 `TIERS`（文件名、字节数）与
`modelManager.js` 内置清单的 `sha256`（用户下载那个档位时校验的也是同一个值），
`check:model` 不另抄一份 —— 抄一份的那天起两边就会不一致。

### 打包之后：包里装的是新代码吗

打包**成功**不等于包里是新代码：一条 `files` glob 写歪、或者 `vite build` 的产物没刷进去，
产出的仍是旧包，而安装界面、启动、页面全都正常，只有对着某个刚改的功能才会发现它没变。
这不是假设 —— 这个项目已经因此补做过两次重新打包。

`npm run verify:package` 把安装目录下 `resources/app.asar` 整个解出来，与工作副本
**逐字节比对**渲染层 `dist/`、`src/main/`、`src/preload/`，并查两个方向
（包里有而本地没有、本地有而包里没有），另外核对"离线包必须带 `models/`、在线包必须不带"。
两个 Windows 打包脚本已经把它串在末尾，用它们打包就不会漏：

```bash
npm run electron:build:win          # 离线包；结束前验 release/
npm run electron:build:online:win   # 在线包；结束前验 release-online/
```

两个 release 目录都还没构建时会跳过，不会误报失败。

## 项目结构

```
edu-workbench/
├── src/
│   ├── main/                    # Electron 主进程（IPC、CSP、窗口）
│   ├── preload/                 # contextBridge 白名单
│   └── renderer/
│       ├── index.html
│       ├── public/              # 首屏主题初始化等静态资源
│       └── src/
│           ├── main.js          # Vue 入口
│           ├── App.vue          # 主外壳（侧栏 / 顶栏 / 路由出口）
│           ├── router/          # 由域注册中心生成的哈希路由
│           ├── domains/         # 域注册中心：每个功能一个 domain.js
│           ├── views/           # 页面视图
│           ├── components/      # 复用组件
│           ├── stores/          # Pinia stores
│           ├── styles/          # 设计令牌与主题
│           └── utils/           # 工具模块
├── tests/                       # 单元测试（vitest）
├── scripts/                     # 打包自检脚本（随包模型 / 安装包内容）
├── build/                       # 打包用图标等构建资源
├── electron-builder.yml         # 打包配置 · 离线包（含模型）
├── electron-builder.online.yml  # 打包配置 · 在线包（不含模型）
└── vite.config.mjs              # Vite + vitest 配置
```

> 两份打包配置是**成对的两份独立文件**，故意不共用、也不 `extends` ——
> `extraResources` 在 electron-builder 里是数组拼接而非覆盖，子配置无法"少写一项"
> 来删掉父配置里的模型。改一处务必同步另一处，理由写在两份文件的顶部。

新增一个功能页面的方式：在 `src/renderer/src/domains/<id>/domain.js` 里
`registerDomain({ id, label, group, order, routes })`，并在 `main.js` 中
`import` 该文件即可。路由、侧栏菜单、分组排序都由注册中心推导。

## 功能模块

31 个功能页，按侧栏分组（与 `src/renderer/src/domains/` 下的域一一对应）：

**工作台** — 今日概览、工作任务、学生档案

**学生事务** — 考勤管理、宿舍管理、假期动向、家长联系、校外住宿、记过处分、谈心谈话、往届毕业生

**学业与资助** — 学业预警、成绩管理、课表管理、家庭困难、评优榜样、科创竞赛

**党团与关怀** — 党员发展、班团组织、主题班会、重点学生、心理摸排、安全事件

**就业与资料** — 毕业生就业、资料库、工作素材、学习助手

**政策与信息** — 政策智库、信息采集

**系统** — 设置、AI 助手、本地模型、操作日志

> 「备份与迁移」与「工作节点」两个页面已撤销：备份与迁移整合进「设置」的
> 数据管理区，工作节点的能力并入「工作任务」的日程表页签。

## 数据与备份

数据全部保存在本机 IndexedDB，浏览器与桌面端行为一致。
备份导出有两种形式：

- **完整备份（明文 JSON）** — 便于查看和二次处理。
- **加密备份** — AES-256-GCM + PBKDF2-SHA256（600k 迭代，随机盐与 IV）。
  适合经 U 盘、网盘、聊天工具流转，因为备份里含学号、身份证号、
  心理摸排、处分记录等学生个人敏感信息。

> 加密口令丢失后备份**无法恢复**，没有后门。口令请单独保存。

## 主题

只有**一套配色（纯白）**，加上**浅色 / 深色 / 跟随系统**三态，顶栏右上角或设置页都能切。

配色实现集中在 `src/renderer/src/styles/tokens.css`：`:root` 是浅色方案，
`:root.dark` 是深色方案，两者由 `<html>` 上的 `.dark` 类切换。首屏用
`public/theme-init.js` 在 Vue 挂载前套用偏好，避免闪烁；运行时的读写统一走
`src/renderer/src/utils/theme.js`。

> 这里曾经有六套配色，用 `[data-theme="X"]` 切换，并与深浅偏好**正交**。
> 那两根轴能组合出「深色配色 + 浅色偏好」这种非法状态：配色令牌声称文字是白的，
> 而 Element Plus 的填充色变量只在 `.dark` 下才被接回项目令牌，于是卡片和输入框
> 停在纯白 —— 整个应用白底白字。收敛成一套配色后该状态无法再生。

## 桌面端说明

Electron 主进程只开 `contextIsolation` + `sandbox`，关闭 `nodeIntegration`，
渲染层能调用的原生能力由 `src/preload/index.js` 显式白名单暴露。
所有 IPC 处理器都会校验调用来源，并对涉及文件系统的参数做路径越界检查。

## 依赖来源说明

`xlsx`（SheetJS）在 `package.json` 里指的是官方 CDN 的 tarball
（`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`），不是 npm registry 上的同名包。
这是有意的：SheetJS 已停止在 npm 发版，npm 上的 `xlsx` 停留在 0.18.5 且带已知漏洞。
`package-lock.json` 里记录了 `sha512` 完整性校验值，`npm ci` 会校验，所以换包会被发现。
**不要**为了"统一走 registry"把它改成 `"xlsx": "^0.18.5"`。

## License

UNLICENSED
