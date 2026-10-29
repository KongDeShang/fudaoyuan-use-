# 优化升级建议（v4.2.2 现状版）

- 日期：2026-10-29
- 基线：v4.2.2（HEAD `795b706b`，三端安装包已产出）
- 分支：`codex/2026q4-batch-a-stabilization`
- 性质：**建议书**，不是执行计划；可执行批次另立计划。
- 与旧文档的关系：`2026-10-28-optimization-recommendations.md` 中班委协作、演示数据、辅导员低效项已被 4.2.2 前后的改版覆盖，**以本文为准**。

## 0. 摘要

1. **班委协作已完成大改版**：加入码入班、采用班长 `classId`、主进程持久化操作日志、工作区就绪自动启动同步、演示卡双端可见 —— 10-28 审计里的 D-1/D-2、DM-2/DM-3 基本关闭。
2. **工程与架构欠账没动**：锁定态自动备份覆盖、未签名发布、同步 KDF 每请求重算、班委包 630MB 白背引擎、4000 字符硬截断、检索未接生产。
3. **数据层两条仍在**：IDB/localStorage 双写源，以及 `outbox/changes` 只增不删。
4. **发布侧**：差分更新实际关闭，统一包未隔离更新源。
5. 建议按 P0（本周）→ P1（两周）→ P2（月度）推进，全部为 S–M 成本、可独立提交。

## 1. 已完成的升级（不重复提）

| 升级 | 证据 |
|---|---|
| 班委协作改版：加入码 + 采用班长班级 + 手动地址兜底 | `CadreCollab.vue` 的 `joinManual`（`cadreSyncHello` 取 `classId` 后 `cadreSyncPair`）；提交 `795b706b` |
| 持久化操作日志（不再只靠待发队列） | `main/cadre/syncStore.js` 的 `operations/appendOperations/operationsSince` |
| 工作区就绪即自动启动同步服务 | `CadreWorkspaceGate.vue` 的 `cadreSyncInit/cadreSyncStart` |
| 演示数据双端可见、单班演示 | `Home.vue` 的 `DemoWorkspaceCard`（`single-class`/`class-name`）；`demoState` 已纳入 `majorScores` |
| 换机迁移向导 | 提交 `e05822bd`（R2-3，复用完整备份/恢复链路） |
| B9–B12、Q/R 系列 | 计划已归档，HEAD 及 4.2.2 发布说明可查 |
| strict 396/396、E2E 39/39 | CI 与棘轮输出 |

## 2. 仍建议升级的项（2026-10-29 逐条核实）

### P0 · 本周

| # | 问题 | 证据 | 建议 |
|---|---|---|---|
| 1 | 锁定态自动备份把敏感集合写成空数组，覆盖唯一完整备份 | `persistence/store.js:139-146`（锁定时敏感集合置空）；`App.vue:607 → 770`（`maybeAutoBackup` 无 `cryptoLocked` 守卫）；`main/backupArchive.js:41`（固定同名） | 锁定时跳过备份并在设置页说明；自动备份改带日期轮换，至少留上一份；备份改从磁盘内容生成 |
| 2 | 发布链路没有签名 | `.github/workflows/release.yml` 只跑 `npm run release`；`electron-builder.yml:79` 自述「自签名即可」 | OV 云签名（Certum/SSL.com）+ RFC3161 时间戳 + `publisherName`，让 updater 校验发布者 |
| 3 | 同步 KDF 每请求、每条操作重算 | `syncCrypto.js:20` 的 `scryptSync`；`syncClient.js:37`、`syncServer.js:203`、`syncStore.js:63` 各自调用 | `hkdfSync` 一次派生 + 进程内缓存；或配对后走 Node `tls` |
| 4 | 同步状态文件非原子写 | `main/cadre/syncStore.js:96-99` 的 `writeFileSync` | 改用已有 `main/atomicWrite.js`；叠加整文件加密后尤其必要 |

### P1 · 两周

| # | 问题 | 证据 | 建议 |
|---|---|---|---|
| 5 | 4000 字符硬截断浪费 8B 上下文、切掉 Agent 轨迹 | `main/llm/llmEngine.js:573` | 用 `model.tokenize` 精算预算，超长显式摘要；状态接口暴露 GPU 后端/层数 |
| 6 | 检索栈未接生产、也不是真 BM25 | `utils/ai/policyIndex.js:66-86`（无 IDF/长度归一）；`hybridSearch` 仅评测脚本调用；生产 `rag.js` 直接扫 store；评测仅 5 条 | 真 Okapi BM25 或 MiniSearch，接进 `rag.js`；评测扩到 100–300 条并算 nDCG/MRR；按判据再开 embedding |
| 7 | 班委包 630MB 白背未用引擎 | 两个 `win-unpacked` 均 630MB；班委端无 tesseract/llama 引用；未设 `electronLanguages` | `electronLanguages: ['zh-CN']`；班委配置覆盖 `files/extraResources`；模型/OCR 改按需下载 |
| 8 | 差分更新实际关闭、统一包 feed 未隔离 | builder 注释自述跨版本退化为整包；`electron-builder.unified.yml` 只 `extends`，未覆盖 `publish` | 自有对象存储版本化目录（保留旧 blockmap）；统一包独立 feed 或显式 `no-source` |
| 9 | IDB/localStorage 双写源、提前判定成功 | `store.js:302-341`（两级都失败才报错）；`idb.js:92-103`（等 request 不等 `tx.oncomplete`） | 单写源 IDB；按 part 存 `savedAt/checksum`，装载逐 part 校验 |
| 10 | `outbox/changes` 只增不删 | `mutation.js:910-927` 只改 `status='synced'` | 按游标裁剪/压缩；导入 `journals` 设可撤销窗口 |

### P2 · 月度

| # | 问题 | 证据 | 建议 |
|---|---|---|---|
| 11 | 关联键是姓名、无索引 | `utils/studentProfile.js:25-30`；`pinyin.js:120-137` 缓存上限 2000 | 补 `studentId` 外键；每集合 `Map<id>`/`Map<class>`；拼音作为写入时派生字段 |
| 12 | 隐私字段标记不全、prompt 前不脱敏 | `ai-core/schema.js` 只标 `idCard`，`phone` 未标；`rag.js` 拼真实姓名进 prompt | 字段级 allowlist + demo 模式在构造 prompt 前打码 + 测试断言 |
| 13 | 单槽忙拒、无队列；结构化输出无 grammar | `llmEngine.js` 的 `BUSY_MESSAGE`；`ModelSession.generate` 无 `grammar` | 主进程单并发优先队列（user > agent-step > narration）；plan/query/agent 用 `createGrammarForJsonSchema` |
| 14 | 发现/权限/崩溃可观测 | 固定 41234 + 无防火墙规则；`cadre-sync:*` 在辅导员端也无条件注册；无权限处理器；无 `crashReporter`/sourcemap | mDNS（bonjour-service）+ NSIS 防火墙；IPC 按 edition 注册；权限白名单；本地 minidump + hidden sourcemap |
| 15 | 发布与仓库卫生 | `release*` 目录超 4GB；master 落后数百提交；台账未异地留痕 | 保留最新两版产物；按里程碑合并 master；台账快照异地留一份 |

## 3. 功能升级建议

1. **打印/归档**：学生档案、班级报表没有「导出 PDF」；Electron `webContents.printToPDF` 可直接复用现有 AI 报告模板。
2. **统一搜索**：学生 / 政策 / 记录 / 日志目前各搜各的；MiniSearch 之后可做全局搜索（含拼音首字母）。
3. **OCR**：扫描件仍走 tesseract.js，中文是弱项；RapidOCR（ONNX、无 AVX）替换，保留 tesseract 兜底。
4. **导入**：Excel 解析在主线程（`importer.js:342`），大文件卡界面；搬进 Worker 并补进度/取消。
5. **AI 可信度**：回答里的数字已同源，补「跳到那条记录」与范围限定（本班/某生）、明确拒答话术。
6. **长表**：记录类长表用 `el-table-v2` 虚拟滚动（目前仅 1 处使用）。
7. **备份**：补「恢复前预览」（列出会变动的记录数）与差异备份。
8. **同步**：改版后的协作页已有状态与冲突入口；继续补「冲突字段并排对比 + 一键采用」。

## 4. 可直接对照的开源项目

| 项目 | 用途 | 备注 |
|---|---|---|
| [MiniSearch](https://github.com/lucaong/minisearch) / [Orama](https://github.com/oramasearch/orama) | 替换自写检索；Orama 可一套做 hybrid | 中文需自定义 bigram 分词 |
| [RapidOCR](https://rapidai.github.io/RapidOCRDocs/) / [PaddleOCR-json](https://github.com/Gavin1937/PaddleOCR-json) | 中文 OCR 替换 tesseract | RapidOCR 无 AVX 要求 |
| [bonjour-service](https://github.com/node-opcua/bonjour-service) | 替换固定端口 UDP 广播 | 纯 JS，无原生依赖 |
| [node-llama-cpp grammar](https://node-llama-cpp.withcat.ai/guide/grammar) | JSON Schema 约束解码 | 项目已在用该库 |
| [node-llama-cpp RankingContext](https://github.com/withcatai/node-llama-cpp) | 本地重排，无需新依赖 | 排在「真 BM25 + 评测」之后 |
| [Element Plus el-table-v2](https://github.com/element-plus/element-plus/blob/48b0170c43991ddc5c8f8f5b3399441a030e5596/docs/en-US/component/table-v2.md) | 长表虚拟化 | 官方组件 |
| [Dexie](https://github.com/dexie/Dexie.js) / [better-sqlite3](https://github.com/WiseLibs/better-sqlite3/releases) | 只有到十万级/多窗口才考虑 | 当前不建议迁 |
| [sentry-electron](https://github.com/timfish/sentry-electron) | 崩溃上报 | 先本地 minidump，上报需用户同意 |

## 5. 建议路线

- **第 1 周**：P0 四条（备份守卫、签名、KDF、原子写）—— 前两条直接决定「数据安不安全、装不装得上」。
- **第 2–3 周**：P1 的 5/6/7/9 —— 体积与检索是用户可感知的升级；双写源是数据安全。
- **第 4 周起**：P2 与功能升级，按月分批，每批独立提交、独立验收。

## 6. 不建议做

换 Tauri、换 electron-vite/forge、CRDT（Yjs/Automerge）、PouchDB/Syncthing、LangChain/LlamaIndex、sqlite-vec/LanceDB、完整事件溯源/CQRS、为行数拆组件。理由统一：**收益主要来自签名、体积、传输实现、日志边界这些收口，而不是换壳或换模型。**
