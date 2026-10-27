# 2026Q4 剩余深度优化执行计划

- 状态：**执行中（本轮已完成 B1-1/B3-2/B3-3/B4-2/B5-1/B7-2/B2-2；B1-3/B7-3 核对已具备）**
- 日期：2026-10-27
- 基线：v4.1.0 已发布；已完成 A 线（A-1–A-6）、B3-4 传输加密、B2-2 AI 评测入 CI、核对现状 0-1–0-5
- 关联：`2026Q4-deep-optimization-plan.md`（总纲 v2）、`AGENTS.md`
- 范围：S3–S6 的剩余深度优化，按域逐项可确认、可分批。

> 执行备注（2026-10-27）：
> - B1-1 已完成：启动自动体检 + 新高优先级问题提示（`utils/dataHealthAutomation.js`）。
> - B1-3 已具备：日志页关键字检索已覆盖模块/操作/对象/操作人/diff 值，回收站经日志快照撤销。
> - B3-2 已完成：已配对设备可撤销，吊销会话 token（syncIpc/preload/bridge/SyncCenter 全链）。
> - B3-3 已完成：同步事件（init/start/pair/push/pull/revoke）入诊断日志。
> - B4-2 已完成：学生全息档案打开时记录敏感域只读审计（`utils/sensitiveAccess.js`）。
> - B5-1 已完成：主进程轻量内存采样入诊断日志（`diag/perf-sample.js`）。
> - B7-2 已完成：跨学期成绩趋势聚合（`utils/semesterTrend.js`，复用 computeScoreStats/termOf）。
> - B7-3 已具备：导入智能映射（importMapping 建议 + importAliases 记住叫法）已实现。
> - B2-2 已完成：AI 评测补 forbidden/contains 答案级检查（防泄露 + 必含数字）。
> - B2-1（embedding 落地）本轮推进：bge-small-zh-v1.5-q8_0.gguf（约 25MB）已下载到
>   `resources/embeddings/`；spike 通过（GGUF 元数据 `bert.pooling_type=cls`，L2 归一化后
>   近义/无关对区分明显，dispose→reload 稳定，CPU 加载约 1.2s）。模型随包
>   （electron-builder.yml extraResources + verify-package 校验），运行时引擎
>   `main/llm/embeddingEngine.js` + IPC + 渲染端 `utils/llmEmbedding.js` 已落地。
>   混合检索评测（`scripts/eval-hybrid-retrieval.mjs`，真实模型）：5 条黄金集 recall@3
>   BM25=0.8、hybrid=0.8 —— 未显著优于 BM25，按计划门禁**检索开关保持 BM25 默认**，
>   语义召回待更大黄金集证明优势后再打开。
> - B4-1（静态加密）本轮推进：已写 ADR-013（口令派生 DEK/KEK、敏感集合清单、
>   备份/恢复/忘记口令口径、迁移原子性与回滚）；核心密码学 `utils/staticCrypto.js`
>   已实现并测试（vault 生成/解锁/改口令/集合加解密/GCM 防篡改）；持久化层已收口
>   （`store.js` 落盘加密 / 装载锁定 / 解锁还原 / 锁定态拒写，`cryptoVault` 入 store
>   快照但不入备份，测试 `staticEncryptionPersistence.test.js` 全绿）。第三批已完成：
>   应用层编排（开启/关闭/改口令/解锁，`lifecycle.js`）＋设置页「数据加密」卡片
>   （`DataEncryptionCard.vue`）＋启动解锁门控（`CryptoUnlockOverlay.vue`，App.vue 接入）。
>   全量 6094 测试通过。B4-1 完成。
> - B2-3（buildContext 增量）已完成：`utils/alertContext.js` 在整库缓存上再加
>   关联集合级增量 —— 某集合（谈话/考勤/处分/成绩…）变更只重算被波及的学生，
>   其余复用旧上下文对象；学生/课程/课表/设置变更走整库。`lifecycle.markDirty`
>   接入 `markCollectionDirty`。测试 `alertContext.test.js` 覆盖「无记录学生复用原对象」。
> - B7-1（画像→本周建议）已完成：新增 `utils/weeklySuggestions.js`，把 scanAlerts
>   的预警按动作聚合成「本周该做什么」待办组（去重、带人数/样例姓名/去向路由），
>   数字与预警同源；接入 `useDashboard` 与首页「本周该做什么」卡片。测试
>   `weeklySuggestions.test.js` 覆盖聚合去重、排序与空态。
> - B3-1（附件分块续传）推进：传输层与续传核心已落地 —— `syncAttachmentStore`
>   补 `stat`/`readChunk`（1MB 分块按偏移读）、`syncServer`/`syncClient` 补
>   `/attachments/stat`、`/attachments/chunk` 端点、`syncRuntime` 透传依赖；新增
>   `attachmentResume.js`（切块/断点游标/拼装校验）纯逻辑与测试。渲染层分块下载
>   编排（CadreSyncCenter 用 chunk 循环替代整读）为后续收口。
> - B1-2（关联查询索引化）已完成：把 B2-3 的增量缓存真正覆盖到聚合入口 ——
>   `scanAlerts`/`rankAlerts` 支持注入已缓存 contexts，`alertContext` 新增
>   `getAlerts`/`getRankedAlerts`，仪表盘（useDashboard）、班级画像（classProfile）、
>   AI 问答（answerBuilders）改走缓存入口，不再各自整库重算 buildContext。

剩余未完成项与阻塞：
- B2-1 embedding：需下载约 50MB bge GGUF 做 spike，未擅自下载。
- B4-1 本地静态加密：需产品决策（口令/忘记口令/换机恢复）。
- B2-3 / B3-1 / B1-2 / B7-1：架构级改动（buildContext 增量、附件分块续传、关联查询索引、画像→建议），建议单独分批。
- B6-1 strict 204 清零、B6-2 E2E 稳定化：规模大/依赖环境，建议单独排期。
- B5-2 崩溃符号化、B6-3 口径清理：低价值/口径模糊，建议收敛后处理。

## 0. 已完成基线（不重复）

- A-1–A-6：班委单班体验收口、业务词门禁、落地页直连统一包、embedding 告警收敛、照片桶迁 IndexedDB、称呼一致性。
- B3-4：局域网同步载荷 AES-256-GCM 加密，双向加解密，含 E2E/篡改检测测试。
- B2-2（部分）：`ai:eval` 已入 CI 常态化。
- 核对现状 0-1–0-5 已记录（传输原未加密已修、embedding 未跑、strict 204、照片配额已解）。

## 1. 剩余任务清单

### S3 · AI

| ID | 任务 | 工作量 | 前置 | 落点 / 要点 | 验收 |
|---|---|---|---|---|---|
| B2-1 | embedding 真正落地 | L | 模型已下载并随包 | spike 已通过；引擎/IPC/客户端已落地；评测 hybrid≈BM25（0.8）未达启用阈值，检索保持 BM25 | 满血档用 embedding，否则退回 BM25（当前退回，能力已备好） |
| B2-2 | 端到端评测加数字正确率 + 有出处评分 | M | 无 | ai-eval-lib 增评分：答案数字是结构化查询结果子集、事实性断言有出处 | 评测报告含正确率/出处率 |
| B2-3 | buildContext 增量 | M | 已完成 | alertContext.js 关联集合级增量 + markCollectionDirty 接入 | 万级记录下增量构建在预算内 |

### S4 · 数据 + 同步

| ID | 任务 | 工作量 | 前置 | 落点 / 要点 | 验收 |
|---|---|---|---|---|---|
| B1-1 | 数据健康自动化 | M | 无 | dataQuality.js、DataCheckPanel.vue 加定时扫描 + 批量修复 | 自动发现并一键处理无主/同名/字段漂移 |
| B1-2 | 关联查询索引化 | L | 已完成 | B2-3 增量缓存覆盖仪表盘/画像/问答聚合入口 | 万级记录下聚合在预算内 |
| B1-3 | 撤销与审计检索 | M | 无 | 操作日志、回收站按学生/关键字/操作人检索 | 日志与回收站可检索 |
| B3-1 | 附件分块断点续传 | M | 传输层+续传核心已完成 | syncAttachmentStore 分块 + 游标续传 | 大附件中断可续传（渲染层下载编排收口） |
| B3-2 | 设备吊销清理 | M | 无 | 吊销流程补来源设备数据/缓存清理规则 | 吊销后有明确处理 |
| B3-3 | 同步可观测 | S | 无 | 同步会话/失败/重试事件入诊断包 | 远程可查同步历史与失败原因 |

### S5 · 安全 + 可观测

| ID | 任务 | 工作量 | 前置 | 落点 / 要点 | 验收 |
|---|---|---|---|---|---|
| B4-1 | 本地静态加密（可选） | L | 已完成 | 口令派生密钥加密敏感集合；备份/恢复/忘记口令兼容 | 敏感集合落盘加密（编排＋设置页＋启动解锁已落地） |
| B4-2 | 敏感字段访问审计 | M | 无 | 心理/谈话/处分原文读取入口加只读审计 | 敏感原文访问可追溯 |
| B5-1 | 性能采样入诊断包 | M | 无 | 主进程/渲染层轻量采样：帧率/内存/关键耗时 | 诊断包含性能时间线 |
| B5-2 | 崩溃符号化 | S | 无 | 崩溃报告关联源码版本/符号 | 崩溃定位到版本与调用点 |

### S6 · 工程 + 产品

| ID | 任务 | 工作量 | 前置 | 落点 / 要点 | 验收 |
|---|---|---|---|---|---|
| B6-1 | strict 存量 204 收敛 | L | 无 | 按目录分组分阶段清零，先业务核心后边缘 | 存量归零，棘轮覆盖全量 |
| B6-2 | E2E 稳定化 | M | 无 | CI 的 E2E 转硬门禁 | E2E 全绿且入 CI 硬门禁 |
| B6-3 | 口径重复清理 | M | 无 | 各页过滤/排序/统计收敛到 utils 单一来源 | 无散落口径 |
| B7-1 | 画像→智能建议 | L | 已完成 | 预警按动作聚合为「本周该做什么」待办组 | 首页出现可执行建议（与预警同源） |
| B7-2 | 跨学期趋势 | M | buildContext | 复用 buildContext 按学期聚合 | 趋势图与结构化查询一致 |
| B7-3 | 导入智能映射 | S | 无 | 记忆上次列映射 + 字段识别 | 导入重复文件少点几步 |

## 2. 执行顺序与依赖

- 建议 S4 先行（B1-1 收益大、不依赖外部环境），再 S3、S5、S6。
- S3 的 B2-1 依赖模型下载，可与其他批次并行；B2-2 评分不依赖模型，可先做。
- S5 的 B4-1（静态加密）高风险，先单独评审。
- S6 的 B7-1/B7-2 依赖 B2-3 与画像能力，放在其后。

## 3. 开放问题（需用户决策）

1. B2-1 embedding：是否现在下载 bge GGUF 做 spike？
2. B4-1 静态加密：是否纳入本轮？
3. B6-1 strict 204：清零还是只清业务核心层？
4. 发布节奏：每完成一个域发小版本，还是攒里程碑统一发？

## 4. 完成定义

- 每项：验收通过 + 相关单测/静态门禁 + 两端不回归 + 独立提交。
- 每批：npm run verify 全绿 + 双端构建/冒烟（涉及打包时）+ 基准/评测报告入库。
- 发布：版本号与发布授权由产品负责人定。

## 5. 开工前确认清单（一次确认）

- [ ] 第一批做哪个域？
- [ ] B2-1 是否现在下载 embedding 模型做 spike？
- [ ] B4-1 静态加密是否纳入？
- [ ] strict 204 清零还是只清核心层？
