# 辅导员工作平台 · 优化总计划（攒版 v2.3.4）

> 项目根：`D:\edu-workbench`
> 状态：**E/F/G/B/C/D 全部完成**（2026-10-12，v2.3.4 攒版待发布）
> 全量门禁基线：249 文件 / 4638 用例（保持全绿）
> 审查来源：主进程（45 文件逐一通读）/ 渲染层（views+components）/ 工程化三路并行审查，每条均有文件:行号证据

---

## ✅ A 批 · 已完成（已落地，门禁全绿）

| 编号 | 项 | 内容 | 状态 |
|---|---|---|---|
| A1 | 每日名言库 | 30 → 303 条：去重约 30 处、剔伪名言、补经典教育家原话；60 天不重复，有测试钉住（quotes.test.js） | ✅ 完成 |
| A2 | 晨间卡片合一 | 大日期色块 + 问候 + 名言合并一张卡，去 ❝/竖线/大标题 | ✅ 完成 |
| A3 | 反馈对话框收敛 | 桌面端隐藏「保存反馈包」按钮，保留自填邮箱 + 验证码 + 默认勾选诊断包 | ✅ 完成 |
| A4 | 设置页搜索框 | 12 张卡 id 锚点 + 关键词命中 + 高亮跳转 | ✅ 完成 |
| A5 | 即改即存 | 基本信息卡去「保存身份信息」按钮，500ms 防抖自动保存 | ✅ 完成 |
| A6 | AI 对话头像 | 动画人物：男/女按设置性别分区 + AI 助手固定形象（avatar-*.png） | ✅ 完成 |
| A7 | AI 气泡去竖线 | 权威结论块 3px 实线、润色块 3px 虚线全部移除；改淡蓝底 vs 灰底区分 | ✅ 完成 |

---

## ✅ E 批 · 已完成（2026-10-12，全量门禁 251 文件 / 4666 用例全绿，4 个 commit）

### E0 · 已完成（3 个 commit：f17d9bc avatar / ade3ac7 A批微调 / a264999 计划文档）
- avatar 完整功能（`avatar.js` + 3 张 PNG + `avatar.test.js`）源码+资源+测试齐全但**未跟踪**；另有 5 个 .vue + quotes.js + 测试已改未提交，工作区共 22 项。分两个 commit 提交（avatar 新功能 / 锁屏与引用微调），防丢失。

### 真 Bug（4 项）

| 编号 | 项 | 改法 | 涉及文件 |
|---|---|---|---|
| ✅ E1 | 纪律处分分页失效 | `page-size="200"` 缺 `:` 传成字符串，第 2 页起 `slice(200,"200200")` 全量渲染，v2.3.1 分页优化在此页翻页即失效；改绑定并给 RecordTable 加 pageSize 类型断言 | Discipline.vue:68、RecordTable.vue:93 |
| ✅ E2 | 虚拟滚动动态行高错位 | 行高测量用「窗口内相对索引」作 key 而 buildOffsets 按绝对索引取值，Logs.vue 万条日志滚动一屏后前缀和错位、行重叠；统一改 `range.start + i` 作 key 并补单测 | VirtualList.vue:12-16、utils/virtualList.js:24-28 |
| ✅ E3 | 学生导出两列恒空 | `s.dorm`/`s.homeAddress` 字段不存在（真实为 dormRoom/homeAddr），CSV/Excel/打印三种导出的「宿舍」「家庭住址」永远为空；改字段名并加导出列存在性单测 | Students.vue:754、normalize/student.js |
| ✅ E4 | 启动幽灵进程 | whenReady 整段无 catch，任一 IPC 模块注册抛错即"进程在、窗口无"；包 try/catch + 崩溃报告 + 原生 dialog + app.exit(1) | index.js:525-527 |

### 安全（2 项）

| 编号 | 项 | 改法 | 涉及文件 |
|---|---|---|---|
| ✅ E5 | SMTP 授权码明文随包分发 + 关闭 TLS 校验 | 授权码硬编码进安装包（可被盗用发信额度），`tls.rejectUnauthorized:false` 可被 MITM；**先恢复证书校验**（QQ 465 隐式 TLS 链正常）；中继改服务端 API 或用户首次使用时自填 SMTP——**需用户决策** | feedbackRelay.js:25、mailSender.js:37 |
| ✅ E6 | 界面锁整体绕过安全纪律 | 全项目唯一没过 assertTrusted 的 IPC 模块；clearPin 不验当前 PIN 即可清锁；verify 同步 scrypt 卡主进程且无尝试次数限制（可暴力猜 PIN）；接入 assertTrusted + clearPin 先验 PIN + 失败计数指数退避 + 换异步 crypto.scrypt | startup/lockStore.js:67-128 |

---

## ✅ F 批 · 已完成（2026-10-12，4 个 commit e469376/a3c9d96/89b6368/628eef8，全量门禁 4672 用例全绿；F5 的 nodemailer 惰性 require 已随 E5 落地）

| 编号 | 项 | 改法 | 涉及文件 |
|---|---|---|---|
| F1 | appStore 整库单 blob 写放大 | 0ms 防抖下每次按键全库读+双份全量序列化+全库写；按 part 拆 IDB 存储或至少加大 students 防抖合并窗口，localStorage 副本改关闭/隐藏时落 | stores/appStore.js:1131-1289 |
| F2 | 备份同步 IO 冻结主进程 | 备份写盘全同步且同一 payload 序列化+fsync 两遍；atomicWrite 提供 fs.promises 版本或挪 worker | backupIpc.js:197,238-243、atomicWrite.js |
| F3 | 旧数据检测卡死 | 同步读最多 20 份×64MB 备份；改异步读+setImmediate 让路，概况只遍历键不深解析 | recoverScan.js:170-185、backupFiles.js |
| F4 | 学生页动态全量重算 | recentDynamicsMap 每生跑完整 buildStudentProfile 只取 2 条；抽 timelineOnly 轻量函数（扫 3-4 个日期域、早停） | Students.vue:612-619、studentProfile.js |
| F5 | 启动链减负 | nodemailer（最低频功能）require 挪进 sendMail；llmEngine 模块加载期目录扫描推迟到首次 llm:* 调用 | mailSender.js:24、llmEngine.js:83 |
| F6 | 每 token 一次 IPC | qa 上限 1536 条消息事件风暴；按 30-50ms 或 N 字节聚合再 send | llmEngine.js:518-522、ModelSession.js:127-129 |
| F7 | 模型下载无法取消 | 误点 4.7GB 只能等完或杀进程；挂 AbortController + 新增 models:cancel | modelManager.js:478-517 |
| F8 | LLM mmap 泄漏 | createContext 中途失败时 loaded=false，切档不释放旧 GGUF（7B 约 4-5GB）；loaded 判 `model \|\| completion`，load catch 内即时 dispose | ModelSession.js:67-69 |
| F9 | 采集请求可被无限挂住 | 只有 socket 空闲超时，慢滴服务器可长期占用；加总时长 deadline | feeds/fetcher.js:84,662、modelManager.js:192 |

---

## ✅ G 批 · 已完成（2026-10-12，3 个 commit c57b485/3bd74a8/4f1ec4f，全量门禁 4666 用例全绿；G10 慢测试分层暂缓）

| 编号 | 项 | 改法 |
|---|---|---|
| G1 | verify-package 幻影依赖 | `scripts/verify-package.mjs:30` import 的 js-yaml 只是 electron-builder 传递依赖，显式 `npm i -D js-yaml` |
| G2 | 落地页唯一副本未入库 | 根 index.html（69KB）被 gitignore、`_landing-site/` 是空目录、生成源 landing.html 已不存在；收进仓库 `landing/` 目录 |
| G3 | AI 工作日志误入库 | `.workbuddy/memory/2026-10-04.md` 已跟踪且含其它项目内容；`git rm --cached` + gitignore 加 `.workbuddy/` |
| G4 | 根目录死资产清理 | git rm 6 张无引用的 lock_bg_*.png（2.2MB）；删与 public/lock_app_icon.png 逐字节重复的 app_icon.png；删无引用的 lock_screen.html；删 8 个日志文件 |
| G5 | .gitignore 编码损毁 | 中文注释已成字面 `?`（0x3F）；整个文件以 UTF-8 重写，顺带加 `.workbuddy/`、`_landing-site/` |
| G6 | rebuild.yml 注释与现实脱节 | electron-builder.rebuild.yml 自述"跑完即删（不提交）"但已提交且 release-rebuild/ 占 972MB；删目录+删配置，或改写注释承认长期存在——二选一 |
| G7 | 打包体积核实 | echarts 疑似全量引入（vendor chunk 1.2MB，改 echarts/core 按需注册）；tesseract 训练数据（几十 MB）疑重复进安装包（dependencies 但只有 renderer 用）——核对产物后处理 |
| G8 | 死代码与双实现 | 删零引用的 FeatureGate.vue；wordExport.js 与 zip.js 两份手写 ZIP+CRC32 合一；modelManager 与 diagnostics 两份 dirSize 合一；Students.vue:589 本地 classList 复活已修过的排序 bug（只用 .length，直接删） |
| G9 | 文档归档 | CODE_REVIEW.md（20KB 一次性评审）、UPGRADE_PLAN.md（142KB 旧计划）、docs/优化计划-v2.3.1.md 移入 docs-archive/，根目录只留当前有效计划 |
| G10 | 慢测试分层（可选） | 全量门禁约 15 分钟；10 个大 timeout 测试文件拆 `test:slow`，日常 verify 跑快集，release 前跑全量；coverage 加 html reporter |

---

## ✅ B 批 · 已完成（2026-10-12；B5 核查后确认 EditorModal 已有 guardClose，无需新增）

> 目标：解决"设置页东西多、不够简洁简便"。根因是**说明文字占面积一半 + 保存行为不一致 + 开发者向内容裸露**。

| 编号 | 项 | 改法 | 涉及文件 |
|---|---|---|---|
| B1 | 说明文字折叠 | 每张卡 2 段以上说明收敛为一行灰色小字或 ⓘ 悬停提示，卡面只留控件 | Settings.vue |
| B2 | 学期卡去按钮 | 「保存学期设置」→ 与基本信息一致改为即改即存（防抖自动保存） | Settings.vue |
| B3 | 帮助与反馈瘦身 | AI 回答反馈列表收进「更多」折叠（保留功能，标注"开发者用"）；反馈收件邮箱压成一行 | Settings.vue |
| B4 | 显示模式卡压缩 | 去掉整段 pref-desc 说明，只留三选一 + 启动动画开关 | Settings.vue |
| B5 | 对话框关闭确认 | 编辑表单有改动时，点取消/遮罩层前弹确认框，防误丢数据 | Students.vue 等编辑弹窗 |

**明确不做**：卡片合并、改 4 栏 tab 结构、删任何功能（防动测试守卫与导航心智）。

---

## ✅ C 批 · 已完成（2026-10-12；C1/C2/C4 落地，C3/C5 经核实不适用 —— 数据内存同步渲染无加载态，装载失败已有 dbError 弹窗+重试迁移，判定记在 tests/printAndTheme.test.js 文件头）

| 编号 | 项 | 改法 | 涉及文件 |
|---|---|---|---|
| C1 | 打印样式 | 全局 `@media print`：隐藏侧栏/顶栏/按钮，表格带边框，名单/谈话记录可直接打印 | 全局样式 + 列表页 |
| C2 | 空态引导 | EmptyState 加 `guide` prop，按模块显示 ①②③ 步骤引导 | EmptyState.vue + 使用处 |
| C3 | 骨架屏 | 学生/谈话/成绩列表加载态换 `el-skeleton`，替代"加载中…"文字 | Students.vue、Talks.vue 等 |
| C4 | 主题切换过渡 | 全局 0.2s background/color transition，消除深浅色切换闪烁 | 全局样式 |
| C5 | 错误重试 | 本地数据加载失败态加「重试」按钮 | 各列表页 |

---

## ✅ D 批 · 已完成（2026-10-12；Psych 摸排日期是表单字段非筛选器，不适用快捷项，判定写在 Talks.vue 的 D1 注释里）

| 编号 | 项 | 改法 |
|---|---|---|
| D1 | 日期快捷选项 | 谈话记录/摸排日期选择器加「今天/昨天/本周/本月」快捷项 |

---

## 🚫 明确不做（防误改）

来自外部 20 条清单，逐条核实后判定：

| 判定 | 条目 | 原因 |
|---|---|---|
| ❌ 误报 | #1 Home setInterval 扫 DOM | Home.vue 无此代码 |
| ❌ 误报 | #3 quickAdd 侧栏按钮 | App.vue 无此按钮，Students 已处理 import/profile/class/edit query |
| ❌ 误报 | #4 命令面板"开发中" | CommandPalette 已实现（Ctrl+K），快捷键帮助 ? / Ctrl+/ 已有 |
| ❌ 误报 | #5 顶部搜索框 | 无此控件，搜索已由命令面板承担 |
| ❌ 误报 | #15 快捷键说明 | 已实现（? 键呼出） |
| ❌ 不适用 | #7 移动端汉堡菜单 | 桌面端 Electron 定位，无 768px 断点需求 |
| ❌ 不应做 | #20 数字千分位 | 成绩是分数不是金额 |
| ❌ 大改不做 | #12 表单验证体系统一 | 现状可用，改动面大收益一般 |

---

## 🔄 执行顺序与验证

1. **E0**（提交 avatar）→ **E 批**（真 Bug + 安全）→ **G 批**（仓库卫生，多为准开箱即用动作，可与 E 并行）→ **F 批**（性能与健壮性）→ 回到原队列 **B 批** → **C 批** → **D 批**
2. 每批改完跑 `npm run verify`（lint + 249 测试文件全量），确保全绿再进下一批
3. 全部完成 → 用户预览满意 → 走发布链升 **v2.3.4**：
   - `npm run verify`（含 releaseChanges 登记 v2.3.4）
   - PowerShell `UTF8Encoding($false)` 升 package.json（禁 Set-Content，防 BOM）
   - 重写 RELEASE_NOTES.md
   - `npm run electron:build:win` → 固定名副本 + 双哈希校验
   - `gh release create v2.3.4` 带 4 资产 → gh-proxy 拉 latest.yml 验证 → `npm run smoke`

### 待用户决策

- **E5**：SMTP 授权码去硬编码后的方案——服务端中转 / 首次使用时用户自填 SMTP（涉及是否有服务端）

---

## 📋 交付物记录

- A 批改动文件：`Settings.vue`、`Home.vue`、`AiChatPanel.vue`、`quotes.js`、`avatar.js`、`avatar-{male,female,ai}.png`、`FeedbackDialog.vue`、测试 3 个
- 未提交、未升版（package.json 仍 2.3.3），攒版待发
- 2026-10-12 全仓三路审查（主进程/渲染层/工程化）结论并入本计划为 E/F/G 批；审查同时确认了健康区：发布校验脚本、electron-builder 主配置、测试体系（249 文件按需开 jsdom）、keep-alive 白名单、事件清理、路径安全闸门均无需动

*计划生成：2026-10-12（同日并入全仓审查）· E/F/G/B/C/D 六批全部完成，待用户预览后走发布链升 v2.3.4*
