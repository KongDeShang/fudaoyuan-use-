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
