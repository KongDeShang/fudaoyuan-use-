# A1 架构与静态测评报告

- 日期：2026-10-30
- 基线：`6ee590ee`
- 状态：完成
- 对应任务：A1-1～A1-8

## 1. 执行结果

### A1-1 双产品身份与构建边界

结论：**通过（E2）**

证据：

- `src/shared/product-editions.json` 包含辅导员/班委两套产品身份；
- `src/main/edition.js` 支持环境变量、安装标记和默认辅导员；
- `npm run test:static` 中 `productEditionBuilds.test.js`、`dualProductBoundary.test.js` 通过；
- 定向运行 `tests/productEdition.test.js`、`tests/edition.test.js` 通过。

未完成项：

- 干净机安装选角色仍需要 E4。

### A1-2 路由、菜单、域可见性

结论：**通过（E2）**

证据：

- 当前注册 38 个域，34 个可见；
- `cadre-collab`、`cadre-export` 显式 `editions: ['cadre']`；
- `alumni`、`class-profile`、`pcontact`、`talks` 等显式辅导员可见；
- registry 统一处理 edition 过滤；
- `cadreSingleClassStatic.test.js`、`dualProductBoundary.test.js` 通过。

风险：

- 仍需逐页面 E3 检查菜单、空态和命令面板是否一致。

### A1-3 产品判断散落与错误文案

结论：**共享业务页通过；共享外壳存在 P2 架构债**

证据：

- 业务 views/components 中未发现允许名单之外的 `isCadre` / `__APP_EDITION__` 扩展；
- `dualProductBoundary.test.js` 对允许列表之外的业务文件做强制扫描；
- 未发现 `productName ===` 或产品名字符串比较。

已登记问题：

- I-012：共享设置、启动兜底、锁屏、欢迎页、工作范围仍直接读取 edition。当前静态测试显式允许，属于收敛机会，不是立即阻断。

### A1-4 统一写入与审计旁路

结论：**通过（E2）**

证据：

- 业务视图/组件中未发现 `store.students.push/splice`、直接替换业务集合等写入；
- 发现 26 处 mutation 直接使用点；
- `mutationContract.test.js` 14 项通过；
- `useCrud` 等共享入口统一调用 mutation。

允许的直接写入：

- `store.settings = ...` 的设置持久化；
- `store.classFocus`、`profileRequest` 等纯 UI 协调状态；
- `store.logs` 清理等系统/设置动作。

后续：

- A3 仍需从真实页面操作反向验证每类业务写入都生成 change log。

### A1-5 IPC、preload、路径与权限

结论：**通过（E2）**

证据：

- preload 没有透传 `ipcRenderer` / `require` / `process`；
- 12 项 `preload.test.js` 通过；
- 主进程 IPC 注册约 130 个 `ipcMain.handle`；
- `trust.test.js` 13 项通过，验证可信来源和目录边界；
- 权限策略只放行 `clipboard-read`；
- BrowserWindow 使用 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；
- cadre sync IPC 仅在班委 edition 注册，`cadreIpcEditionGate.test.js` 通过。

后续：

- A7 仍需威胁模型专项和文件/导入攻击面测试。

### A1-6 复制代码、死代码、隐式依赖

结论：**未发现产品复制目录或 CadreApp/CadreSettings 副本**

证据：

- 仓库中只有一套 `views/`、`stores/`、`domains/`、`ai-core/`；
- 未发现 `CadreApp.vue`、`CadreSettings.vue`、`CadreHome.vue`、`CadreShell.vue`；
- 班委专属逻辑集中在 `apps/cadre/` 和 `main/cadre/`。

已登记问题：

- I-008：高行数页面/组件仍是维护风险。

### A1-7 文档与代码漂移

结论：**本轮已修复两处，仍保留 ADR 编号冲突**

已修复：

- 本地班干部计划失效路径已改为 archive 路径；
- `docs/README.md` 的“唯一执行文档”冲突已收敛到 `docs/plans/active/README.md`。

保留问题：

- I-005：两个 ADR 文件同为 0013，已在索引中说明，后续加编号守卫。

### A1-8 巨型文件与可维护性

结论：**存在持续风险，不立即拆**

高风险文件：

- `StudentProfileDrawer.vue` 1,612 行；
- `LockScreen.vue` 1,321 行；
- `ImportDialog.vue` 1,311 行；
- `Settings.vue` 1,253 行；
- `ModelPanel.vue` 1,155 行；
- `Tasks.vue` 1,128 行；
- `Home.vue` 1,049 行；
- `Scores.vue` 1,036 行；
- `Attendance.vue` 1,023 行；
- `AiChatPanel.vue` 984 行；
- `AiMessageList.vue` 969 行；
- `main/cadre/syncIpc.js` 868 行；
- `main/index.js` 759 行；
- `stores/mutation.js` 1,000+ 行。

结论：

- 不因行数本身直接拆分；
- 只有同时满足“存在明确职责边界、已有行为测试、拆分后减少变更耦合”才拆；
- 本轮先按 I-008 跟踪。

## 2. 执行的测试

```text
npm run test:static
→ 39 files / 324 tests passed

npx vitest run tests/trust.test.js tests/edition.test.js tests/mutationContract.test.js tests/syncProtocol.test.js tests/cadreSync.test.js
→ 7 files / 48 tests passed
```

## 3. 新增问题

| ID | 严重度 | 问题 |
|---|---|---|
| I-012 | P2 | 共享外壳仍有直接 edition 判断，未完全 capability 化 |
| I-013 | P2 | 文档中多个“唯一执行计划”冲突，已收敛索引 |

## 4. 结论

A1 静态测评通过。没有发现立即发布阻断的复制代码、无 preload 白名单或直接业务集合写入问题。

下一步进入 A2：全量测试质量、覆盖率、E2E 生产路径、属性和 Flaky 审计。

