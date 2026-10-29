# 2026Q4 优化升级补全计划（架构收口 · G 系列）

- 状态：**执行中（G-1 备份安全收口、G-10 同步状态原子写已完成；其余待排期确认）**
- 计划版本：v1.0
- 日期：2026-10-29
- 基线：v4.2.2（HEAD `67d608c7`）
- 分支：`codex/2026q4-batch-a-stabilization`
- 定位：**补全现有计划未覆盖的架构与数据安全项**，不重复已在执行的内容。
- 关联：
  - [优化升级建议（v4.2.2 现状版）](../../audits/2026-10-29-optimization-upgrade-proposal.md)
  - [双端优化执行规格（B 系列）](2026Q4-dual-edition-execution-spec.md) —— 签名（B8/X-3）、发布卫生（R-1/R-2/R-5/R-6）、性能/axe/flaky 门禁由它负责
  - [局域网同步 v2（LS 系列）](2026Q4-lan-sync-v2-optimization-plan.md) —— 同步控制面、附件、KDF 缓存、发现由它负责
  - [开源能力接入（OS 系列）](2026Q4-open-source-adoption-plan.md) —— 检索/OCR/表格/grammar/重排由它负责

## 0. 现状核对（2026-10-29 逐条核实）

| 项 | 现状 | 归属 |
|---|---|---|
| 锁定态自动备份覆盖唯一备份 | **仍存在**：`store.js:139-146` 锁定时敏感集合置空；`App.vue` 的 `maybeAutoBackup` 无 `cryptoLocked` 守卫；备份固定同名 `最新完整备份.zip` | 本计划 G-1 |
| 同步 KDF 每请求重算 | **已缓解**：`syncCrypto.createSessionKeyCache` 已落地（LAN v2 B2），需复核控制面是否全走缓存 | LS 计划收口 |
| `cadre-sync.json` 非原子写 | **仍存在**：`syncStore.js:96-99` 直接 `writeFileSync`，项目已有 `atomicWrite.js` | 本计划 G-10 |
| 4000 字符硬截断 | **仍存在**：`llmEngine.js:573` | 本计划 G-4 |
| 安装包 630MB / 未裁剪语言包 | **仍存在**：两个 `win-unpacked` 均 630MB，无 `electronLanguages` | 本计划 G-5 |
| 发布无签名 | **仍未签**：`release.yml` 无签名步骤；B8/X-3 已排期，等证书采购 | B8（本计划只补 feed 校验口径） |
| 更新源与统一包 feed | **仍存在**：gh-proxy 代理 + `latest/download` 导致差分关闭；`electron-builder.unified.yml` 未覆盖 `publish` | 本计划 G-6 |
| IDB/localStorage 双写源 | **仍存在**：`store.js:302-341` 两级都失败才报错；`idb.js:92-103` 不等 `tx.oncomplete` | 本计划 G-2 |
| outbox/changes 只增不删 | **仍存在**：`mutation.js:910-927` 只改状态 | 本计划 G-3 |
| 隐私字段与 prompt 脱敏 | **仍存在**：`schema.js` 未标 `phone`；`rag.js` 未在构造 prompt 前打码 | 本计划 G-7 |
| 可观测性 | 无 `crashReporter`、无 hidden sourcemap；无权限处理器；cadre IPC 在辅导员端也注册 | 本计划 G-8 |

## 1. 任务清单

| ID | 优先级 | 任务 | 落点 | 改法 | 验收 | 成本 |
|---|---|---|---|---|---|---|
| G-1 | P0 | 备份安全收口 | `App.vue`（`maybeAutoBackup`）、`utils/backupFlow.js`、`main/backupArchive.js`、设置页备份卡 | ① `cryptoLocked` 时跳过自动备份并显示「锁定态不备份」；② 自动备份改带日期轮换（至少留上一份），不再固定同名覆盖；③ 恢复页对「敏感集合为 0」的备份给告警；④ 备份清单显式声明是否含加密凭据 | 锁定态启动不产生新备份、旧备份不被覆盖；解锁后正常备份；恢复页能识别空敏感集合并提示；有单测覆盖三条路径 | S |
| G-2 | P1 | 持久化单写源 | `stores/persistence/store.js`、`persistence/idb.js` | IDB 为唯一权威；`await tx.oncomplete` 后才算成功；每个 part 存 `savedAt/checksum`，装载逐 part 校验；localStorage 降级为「需要修复」指针；首次升级做一次合并并保留回滚 | 人为让单集合 IDB 写失败时不再谎报成功；重启后读到最新值；旧数据可迁移、可回滚；相关测试更新 | M |
| G-3 | P1 | 日志与可撤销边界 | `stores/mutation.js`、`utils/importRows.js`、`views/Logs.vue` | outbox 按游标/状态裁剪；changes 按 `[collection, recordId]` 保留 N 条或 N 天；导入 `journals` 只在可撤销窗口内保留；幂等检查改 Set/索引 | 连续 1 万次编辑后 `syncState` 体积有上界；同步与撤销功能不回归；有压缩前后对比测试 | S–M |
| G-4 | P1 | 上下文预算 | `main/llm/llmEngine.js`、`ModelSession.js`、`ai-core/agentLoop.js` | 去掉 4000 字符硬截断，改用 `model.tokenize` 计算「上下文 − 输出 − 预留」预算；超长走摘要/分段；状态接口暴露 GPU 后端与 offload 层数 | 长 Agent 轨迹不再从尾部截断（JSON 结尾完整）；8B 上下文利用率提升；慢机超时可控 | S |
| G-5 | P1 | 安装包分层 | `electron-builder.yml`、`electron-builder.cadre.yml`、`electron-builder.unified.yml`、构建/验证脚本 | `electronLanguages: ['zh-CN']` 已完成；**班委端保留 AI，引擎分层取消**（llama/OCR/embeddings 两端一致随包）；剩余仅「模型与 OCR 改首次使用下载」（复用 `modelManager` 的 sha256/多源/断点），阻塞在托管位置决策 | 双端解包体积一致且可解释；班委端 AI/OCR/检索功能回归通过；改按需下载后离线手动放置路径可用 | S–M |
| G-6 | P1 | 更新源与统一包 feed | `electron-builder*.yml`、`scripts/release.js`、`autoUpdater.js`、`.github/workflows/release.yml` | 自有对象存储版本化目录（保留旧 blockmap，恢复差分）；统一包独立 feed 或显式 `no-source`；保留 `EDU_UPDATE_URL` 兜底；`app-update.yml` 写 `publisherName`（与 B8 签名联动） | 4.2.2 → 新版本走差分（下载量明显小于整包）；统一包不会被导向辅导员 feed；断源时提示明确 | M |
| G-7 | P1 | 隐私最小化 | `ai-core/schema.js`、`utils/ai/rag.js`、`ai-core/modelQuery.js`、`demoMask` 调用点 | 给 `phone/dorm/nativePlace` 等标 `sensitive`；demo 模式在构造 prompt 前打码；检索/工具输出字段 allowlist；测试扫描所有 prompt 构造点 | 演示模式下 prompt 不含真名/电话/身份证；正常模式字段与现在一致；新增测试覆盖 | S |
| G-8 | P2 | 可观测性与面收紧 | `main/index.js`、`trust.js`、`preload/index.js`、`vite.config.mjs`、CI | 本地 `crashReporter` minidump + `build.sourcemap: 'hidden'` 且 CI 存档；`setPermissionRequestHandler` 白名单；`cadre-sync:*` 按 edition 注册；`trust.js` 校验路径；preload 不再暴露绝对 `resourcesPath` | 崩溃能拿到本地 minidump；辅导员端无法调用 cadre-sync IPC；权限请求被拒并可观测 | S–M |
| G-9 | P2 | 功能升级（四项） | 见下 | ① 学生档案/班级报表 `webContents.printToPDF` 导出；② Excel 解析搬进 Web Worker（进度/取消）；③ 备份恢复前预览（变动记录数）；④ 全局搜索入口（依赖 OS-1 的 MiniSearch） | 每项单独验收：PDF 可打印且脱敏一致；大文件导入不卡 UI；恢复前可预览；全局搜索覆盖学生/政策/记录 | S–M ×4 |
| G-10 | P1 | 同步状态文件原子写 | `main/cadre/syncStore.js` | `save()` 改用 `main/atomicWrite.js`；与整文件加密（若做）同批；补半写/断电模拟测试 | 写入中断后文件仍可读或明确报错；无半截 JSON；与 LAN v2 的存储改动不冲突 | S |

## 2. 执行顺序与排期

| 周 | 本计划 | 并行 |
|---|---|---|
| 第 1 周 | G-1（备份守卫）、G-10（原子写）、G-4（上下文预算） | OS-1（MiniSearch）；B8 证书采购 |
| 第 2 周 | G-2（单写源）、G-7（隐私） | OS-1 评测、OS-3（长表） |
| 第 3 周 | G-3（日志边界）、G-5（包分层） | OS-4（grammar）、B8 签名接入 |
| 第 4 周 | G-6（更新源）、G-8（可观测性） | OS-2（OCR） |
| 第 5 周起 | G-9 四项功能升级（逐项） | OS-5（重排，评测达标后） |

依赖关系：

- G-5 依赖 G-6 的「组件下载源」确定后再做模型按需下载部分（先做裁剪与语言包）。
- G-6 的 `publisherName` 与 B8 签名同批验收。
- G-9 的全局搜索依赖 OS-1 完成。
- G-10 若与 LAN v2 的存储改动同文件，合并为一批提交。

## 3. 每批完成定义

- 定向测试 + `npm run lint && npm run typecheck && npm run typecheck:strict` + 全量 `npm run test:run`。
- UI 批次：双端视觉检查；涉及打包的批次跑 `npm run verify:package` + 双端冒烟。
- 性能/体积类：记录基线数字（首屏、搜索 p95、安装包解包体积、更新下载量），超阈值即失败。
- 回滚：每批写明回滚方式（开关、旧数据保留、旧 feed 保留一轮）。

## 4. 发布门槛

- G-1/G-4/G-10 可随 4.2.3 小版本发布；G-2/G-3 涉及存储，随 4.3.0 并做升级演练（4.2.2 数据目录覆盖安装）。
- G-5/G-6 必须同一次发布：包体积变化与更新源切换一起发，避免「新包走旧源」。
- 发布说明必须写清：备份行为变化、更新方式变化、包体积变化。

## 5. 风险与应对

- **G-1 轮换占磁盘**：默认保留 2 份，可在设置页调整；清理前先校验可读。
- **G-2 迁移分叉**：现有 IDB 与 localStorage 可能已不一致，迁移前先合并并落一份快照；保留旧路径一个版本。
- **G-5 按需组件**：断网机器需要「手动放置」路径（README 已有模型先例）；卸载不删 userData 的承诺要覆盖组件目录。
- **G-6 迁移期**：旧客户端仍指向 gh-proxy，至少保留一轮；校园网封镜像时切第二源。
- **G-7 过度打码**：演示模式与真实模式的边界要在界面上说明，避免用户误以为 AI 看不到数据。

## 6. 开放问题（需确认）

1. 自动备份保留策略：固定保留 2 份，还是「最近 7 天每天一份」？
2. 按需组件（模型/OCR）的托管位置：自有对象存储，还是继续 GitHub Release？
3. G-9 打印范围：学生档案、班级报表、评议材料，先做哪一个？
4. 全局搜索入口：顶栏搜索框，还是并入命令面板？

## 7. 执行记录

| 日期 | 任务 | 结果 |
|---|---|---|
| 2026-10-29 | G-1 | 锁定态自动备份直接跳过并在设置页说明原因；恢复页对“有学生但敏感集合为 0”的备份提示可能来自锁定态；完整备份 manifest 显式声明 `containsCryptoVault`。自动备份日期轮换此前已由 R2-2 落地，保留最近 5 份。 |
| 2026-10-29 | G-10 | `cadre-sync.json` 生产路径改走 `atomicWrite.js` 原子写；补真实临时目录回归测试，验证无残留 `.tmp` 且重启可读回。 |
| 2026-10-29 | G-4 | 新增 `promptBudget.js` 按 token 预算保留头尾，`ModelSession` 生成前套用；`llmEngine` 去掉 4000 字符硬截断，状态新增上下文大小与 GPU offload 层数；纯函数单测覆盖预算、超长与无 tokenizer 回退。 |
| 2026-10-29 | G-5 | 已落 `electronLanguages: ['zh-CN']`（静态测试钉住）。**决策：班委端保留 AI** —— 两端满血档一致，因此 llama 推理引擎、OCR 语言包、bge embedding 均两端一致随包，取消「剪掉 llama/OCR/embeddings 压到班委端 ≤120MB」子项。剩余 G-5 只剩「模型与 OCR 改首次使用下载」，且阻塞在托管位置决策（G-6 对象存储 / GitHub Release）。 |
| 2026-10-29 | G-3 | `mutation.pruneSyncState` 给 outbox/changes/batches 设上界（pending 永不裁剪、已同步按窗口保留），并修复剪枝导致的顺序错乱；补 `mutationSyncPrune` 与 `syncJournal` 回归。 |
| 2026-10-29 | G-8 | 本地 `crashReporter` minidump、权限白名单、`cadre-sync:*` 按 edition 注册、preload 只暴露 `ocrBase` 均已落；本轮补 `sourcemap: 'hidden'` + electron-builder 排除 `.map` + CI 单独存档 sourcemap，`verify-package` 反向比对跳过 `.map`。 |
| 2026-10-29 | G-9 | 四项全部完成：恢复前预览与全局搜索此前已具备；新增 Excel 解析 Web Worker（`xlsxTable.js` 纯函数核 + `readTable` 优先 Worker 回退主线程）；新增一键原生 PDF（`printPdf.js` 隐藏窗口 printToPDF + 系统保存框 + 原子写，学生页入口），并修复打印模板空表。 |
