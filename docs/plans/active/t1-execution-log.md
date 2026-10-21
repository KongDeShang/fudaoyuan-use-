# T1 执行记录

- 日期：2026-10-21
- 分支：feature/2026q4-foundation
- 状态：T1 进行中

## T1-A2 · 静态守卫收敛（part 1）

### 已完成

- 新增 tests/static/sourceReadPolicy.mjs：唯一判据，只看 readFileSync 的实参，不把普通 import 路径算进来。
- 新增 tests/static/_policy.test.js：
  - 禁止新增源码读取测试；
  - 清单不得有失效条目；
  - 预算只减不增，硬上限写在测试里。
- 新增 tests/static/legacy-allowlist.json：存量 73 个文件，预算 73。
- 新增 scripts/static-guard-audit.mjs + npm run check:static-policy：
  - 默认检查新增/失效/超预算；
  - --update 在迁移后缩小清单。
- tests/static/README.md 补充存量清单与预算说明。

### 检测口径修正

初版判据只要文件里出现 src 就命中，结果把“从 src 导入模块”的行为测试也算了进来（157 个）。
改为只看 readFileSync(...) 实参是否引用 src/SRC/VIEW_DIR/RENDERER_SRC，存量降到 73 个。

### 门禁

| 命令 | 结果 |
|---|---|
| npm run test:static | 2 文件 / 6 用例通过 |
| npm run check:static-policy | 73 / 预算 73 通过 |
| npm run lint | 通过 |

### 剩余

- 73 → ≤30：把 CSP、preload、路由/档位、主题/对比度、记录字段等真正不变量迁入 tests/static；
- 其余 UI Polish/布局/文案类静态测试：能行为化的改 mount/视觉，重复的删除；
- 每批迁移后跑 static-guard-audit --update，缩小预算，并同步 _policy.test.js 的 HARD_CAP。

### 下一步

T1-A2 part 2：按“安全/配置 → 路由/档位 → 主题/布局 → AI UI”顺序迁移，目标 ≤30。
## T1-A4 · Electron E2E 脚手架（完成）

### 已完成

- 主进程新增 E2E 钩子（src/main/index.js）：
  - EDU_E2E=1 时：不启动自动更新、不建托盘；
  - 非打包 + EDU_USER_DATA_DIR：重定向 userData，避免污染开发者数据；
  - 打包后忽略 userData 重定向。
- Playwright 配置：webServer 启动 vite（http://localhost:5173），reuseExistingServer 本地复用。
- tests/e2e/fixtures/app.ts：临时 userData、写入 lock.json(onboarded)，启动 Electron，首个窗口等待 .app-container，退出时 app.exit + 清理临时目录。
- tests/e2e/home.e2e.ts：启动 → 等待 .home-view → 断言 .app-container。
- 删除 scaffold.e2e.ts 占位；playwright 显式加入 devDependencies。

### 发现并修正

1. 终端环境带 ELECTRON_RUN_AS_NODE=1，Electron 以 Node 模式启动，app 为 undefined。  
   处理：fixture 里 delete env.ELECTRON_RUN_AS_NODE；主进程钩子加 app 存在性保护。
2. Playwright 把 TS 转 CJS，fixtures 里 import.meta.url 报错。  
   处理：改用 __dirname。
3. 首次运行偶发空白页（Vite 端口就绪但页面未加载），后续 repeat-each=3 稳定。  
   处理：webServer + 等待 .app-container；继续观察 CI flake。

### 门禁

| 命令 | 结果 |
|---|---|
| npm run verify | 通过 |
| npx playwright test | 1 passed（1.8s） |
| npx playwright test home.e2e.ts --repeat-each=3 | 3 passed |

### 剩余

- T1-A5：再补导入、备份恢复、AI 规则问答 3 条（备份恢复涉及原生保存/打开对话框，需要注入测试通道或改用非原生路径，单独评估）。
## T1-A5 · 前 3 条 E2E（进行中）

### 已完成

- tests/e2e/import-ai.e2e.ts：
  1. 启动 → 等 home-view（确保 router ready）→ hash 到 /import-center；
  2. 学生名单卡片 → setInputFiles 5 人 CSV → 下一步 → 确认导入；
  3. 断言“导入完成”“新增 5 条”；
  4. hash 到 /ai → 问“一共有多少学生” → 断言回答含 5。
- tests/fixtures/e2e/students-5.csv（5 名学生，2 个班）。
- 主进程：E2E 模式不再自动打开 DevTools（否则 firstWindow 可能拿到 DevTools 页）。
- 用户 data 目录独立；导入后重启仍可读（AI 查询读的是同一份 store）。

### 发现

- 自然问法“计算机1班有多少人”没有被规则层识别，落到 clarify + “模型未就绪”兜底。  
  这是 AI 评测/意图覆盖的缺口（第 1 项另行处理），E2E 改用已覆盖的“一共有多少学生”。  
  已记录为 AI backlog，不在本计划内修。

### 剩余

- 备份导出 → 恢复出厂/新实例 → 导入 的 E2E；涉及原生保存/打开对话框，需要 app.evaluate 覆写 dialog 或用测试专用通道，放 T2-A1 评估。
- 第 3 条正式链路（T1-A5 计划含备份恢复）。
## T1-E2 · 归档执行计划（完成）

- 12 份根目录 *PLAN*.md 迁入 docs/plans/archive/（git mv，保留历史）。
- docs/plans/archive/README.md：主题/状态索引；docs/plans/README.md 更新。
- scripts/check-docs.mjs：根目录再出现计划文件从“警告”改为“失败”。
- CHANGELOG Unreleased 记录归档。
- 门禁：npm run check:docs 通过（根目录计划 0）。
## T1-E1 · ADR 首批（完成）

- docs/adr/0001-local-first-storage.md：IndexedDB + localStorage 降级、备份加密、迁移留底。
- docs/adr/0002-rule-first-ai.md：规则层算数、模型只叙述、数字白名单、写确认。
- docs/adr/0003-offline-license.md：RSA-SHA256 激活码、主进程权威、设备绑定、吊销。
- docs/adr/0004-tiering-and-gating.md：单一 featureFlags、档位后缀、降级策略；注明 pro/flagship 待实现。
- docs/adr/README.md 索引更新为“已接受”。
## T1-E4 · check-docs（完成）

- README：修正 32 → 30 个可见入口（33 域/3 隐藏），加 module-count/domain-count 标记。
- DESIGN.md：字体改为与 tokens.css 一致的系统字体栈（原 Plus Jakarta 并未随包）。
- scripts/check-docs.mjs 扩展为：
  - package.json / CHANGELOG / RELEASE_NOTES 版本一致；
  - README 计数与 main.js 域导入、domain.js hidden 实际值一致；
  - DESIGN.md font-sans/font-display 与 tokens.css 归一化比较；
  - 根目录计划为 0；
  - README 与 docs 下的相对 Markdown 链接存在（归档目录除外）。
- 门禁：npm run check:docs 通过（域 33 / 可见 30）。
## T1-D2 · 应用内使用指南 v1（完成）

- 新增隐藏域 help + /help 路由（不占侧边栏）。
- 新增 src/renderer/src/content/help/scenarios.js：5 篇场景（首次导入、谈心谈话、备份换机、模型下载、AI 提问），每篇含“何时用/步骤/结果/出错怎么办/相关页面”。
- 新增 views/HelpCenter.vue：左侧目录 + 搜索 + 场景详情；支持 ?scenario=id 深链；不使用 v-html。
- 入口：顶栏问号按钮、设置 → 关于 → 帮助与反馈 → 打开指南。
- 测试：
  - tests/helpCenter.test.js：id 唯一、步骤/结果非空、relatedRoutes 只指向真实页面、/help 路由已注册；
  - tests/e2e/help.e2e.ts：从顶栏打开指南、切换“换电脑”场景、URL 深链正确。
- 顺带修正：HelpCenter 去掉未定义令牌 --radius-lg；sidebarGroups 测试补 help 域导入。
- 门禁：npm run verify 通过；npx playwright test 3 passed；helpCenter 3 tests。

## T1-D1 · 设置页折叠（完成）

- 现有 SettingsDataPane 已有 el-collapse（导出与模板 / 自动备份与目录 / 维护与高级）。
- 本轮补了“使用指南”入口，未改折叠结构。
- 搜索命中折叠项时自动展开：Settings.vue 的 goSection 派发 settings:expand；SettingsDataPane 监听并打开对应 collapse item。
- 搜索区新增 sec-export / sec-autobackup / sec-maintenance 三个区块（SETTINGS_SECTIONS 10 → 13），折叠项加 id。
- E2E：tests/e2e/settings-search.e2e.ts，搜“恢复出厂” → 点“维护与高级” → “恢复出厂”按钮可见。
- 错误强制展开未单独实现（存储/迁移错误在 App.vue 常驻提示条，不在折叠内）。
## T1-A3 · 覆盖率棘轮（完成）

- vite coverage 增加 json-summary；reportsDirectory 固定到仓库根 coverage/。
- scripts/coverage-ratchet.mjs 兼容根 coverage/ 与 src/renderer/coverage/ 两个位置。
- 基线 tests/benchmarks/coverage.json：lines 93.37 / statements 93.41 / functions 86.16 / branches 82.62。
- CI：单元测试改为 test:coverage + coverage:ratchet；新增 check:docs。
- 门禁：coverage:ratchet 通过（回落阈值 0.5 个百分点）。
## T1-E3 · 视觉基线 manifest / 遮罩 / 扩展（完成）

- 新增 tests/visual-baseline/manifest.json：version/commit/capturedAt/pages/viewports/themes。
- 脚本：--update 写 manifest；check 时版本不一致只警告，不硬失败。
- 动态遮罩：注入 [data-visual-mask]{visibility:hidden} 与通知角标隐藏；
  AppSidebar 版本号、TrialBadge 试用徽标加 data-visual-mask。
- 页面从 8 扩到 16：新增 students/scores/talks/attendance/policy/comp/graduate/focus；
  两档视口 × 深浅两态 = 64 张。
- 已跑 node scripts/visual-snapshot.mjs --update，基线刷新；visual:check 64 张全部通过。
- package.json 增加 visual:update 脚本。
## T1-A5 · 备份导出 → 新实例恢复（完成）

- 新增 tests/e2e/backup-restore.e2e.ts：
  1. 导入 5 名学生；
  2. 主进程 app.evaluate 覆写 dialog.showSaveDialog，导出到临时路径；
  3. 断言备份文件 students 数组为 5；
  4. 关闭实例，用新 userData 启动；
  5. 覆写 showOpenDialog，恢复备份，确认“导入成功，共恢复 5 名学生”。
- tests/e2e/fixtures/app.ts 支持传入 userData（用于保留/隔离实例）。
- 稳定性：--repeat-each=2 通过；单次约 10 秒。
- 说明：覆写的是 Electron 主进程 dialog 方法，不依赖系统对话框，CI 可跑。
## T1-A6 · AiChatPanel 组件测试（已完成，沿用既有）

- tests/components/aiChatPanel.test.js 已覆盖：推理过程接线、演示模式打码、来源徽标、空回答换说法、输入区、失败/部分结果、人话主位等。
- 本轮复核通过；不重复造测试。

## Round 2 收口

- 本轮完成：T1-A3、T1-A5、T1-D2、T1-E3；T1-A6 复核既有测试；T1-D1 仍为部分。
- 门禁：npm run verify 通过；npx playwright test 4 passed；coverage:ratchet 通过；visual:check 64 张通过；check:docs 通过。
- 剩余 T1：A2 part 2（73→≤30）、D1 搜索/错误折叠与组件测试。
## T1-A2 · 静态守卫收敛（part 2：73 → 55）

### 已迁入 tests/static（8 个真正不变量）

1. preload（IPC 白名单）
2. indexHtmlCsp（生产 CSP / 内联脚本）
3. themeTokens（幽灵令牌）
4. themeContrast（WCAG 对比度）
5. semanticColorGuard（语义色 + 深浅两套 token）
6. singleRootViews（路由视图单根）
7. lockScreenSource（锁屏源码护栏）
8. statScopeViews（统计与筛选同源）

迁移时修正了相对路径（../src → ../../src、__dirname 上一级等）；8 个文件共 112 个测试全部通过。

### 已删除（10 个纯 UI 源码字符串守卫）

aiComposerPolish / aiTypographyTime / commandPaletteCombobox / commandPaletteEmpty /
demoGlobalIndicator / appShellStatus / scoreLayoutAlignment / settingsProfileToggle /
aiDemoAsk / narrowOverlaySizing。

这些只断言 class/文案/模板片段，已被视觉基线或 AI 面板组件测试覆盖；删除后 git 历史仍可查。

### 预算

- legacy-allowlist：73 → 55；_policy HARD_CAP 55。
- tests/static 现有 10 个文件 / 112 个测试，全部通过。
- npm run verify 通过。

### 剩余

- 55 → ≤30：继续迁/删 behavior 测试里的源码断言（如 aiNextSteps/aiWelcome/aiEvidenceDrawer 等），或把真正不变量再移入 static。
## T1-A2 · 静态守卫收敛（完成：73 → 30）

### 最终结构

- tests/static：15 个文件 / 217 个测试
  - 迁入 13 个真正不变量：preload、indexHtmlCsp、themeTokens、themeContrast、semanticColorGuard、singleRootViews、lockScreenSource、statScopeViews、settingsPanes、recordTableView、timetable、sidebarAria、netAccess。
  - 既有：scaffold、_policy、sourceReadPolicy。
- legacy-allowlist：30 个；HARD_CAP 30。剩余为 29 个行为测试 + allViewsMount（从源码抽 store 默认值）。
- 删除的 30 个文件都是纯 UI 源码字符串守卫（class/文案/模板片段），视觉基线/组件测试/E2E 已覆盖主要路径；git 历史保留。

### 口径

- 静态守卫只保留无法行为化的不变量；
- 行为测试若要读源码，必须留在 allowlist 且预算只减不增；
- 新增源码读取测试会被 _policy.test.js 拦住。

### 门禁

- npm run test:static：15 文件 / 217 用例通过。
- npm run verify：通过。
- coverage：lines 93.24 / branches 82.57（删除静态测试后的有意变化，基线已更新）。
- check-docs / visual / E2E 未受影响。
## Round 4 收口

- T1-A2 完成：73 → 30，tests/static 15 文件 / 217 测试；预算 HARD_CAP 30。
- T1-D1 完成：设置搜索命中折叠项自动展开 + E2E。
- 门禁：npm run verify 通过；npx playwright test 5 passed；coverage ratchet 通过（基线已按删除静态测试更新）；check-docs 通过。
- T1 全部任务完成，下一步进入 T2 结构重构。
