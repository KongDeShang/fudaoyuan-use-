# 2026Q4 收尾清扫执行计划（B6-1 / B6-2 / B6-3 / B5-2）

- 状态：已完成（2026-10-27 全部落地并提交）
- 日期：2026-10-27
- 基线：v4.1.0 已发布；S3–S6 活跃深度优化项均已落地
- 关联：AGENTS.md、docs/plans/active/2026Q4-deep-optimization-remaining-plan.md

## 0. 当前准确基线

- `npm run typecheck:strict`：受检 395 个，干净 263 个，存量待修 133 个文件 / 4786 条错误。
- 按目录：utils/ 62、ai-core/ 32、ai/ 7、main/llm/ 5、stores/ 4、features/ 2、apps/ 2、main/diag/ 2、main/ 根约 15、shared/ 1。
- 错误构成：约九成是 noImplicitAny（缺 @param / 隐式 any 局部变量），其余是 Array 裸泛型、typed object 索引（TS7053）、{} 属性访问（TS2339）、可空收窄等机械可修项。

## 1. 任务总清单

| ID | 任务 | 范围 | 验收 | 工作量 |
|---|---|---|---|---|
| B6-1 | strict 存量清零 | 剩余 133 文件 / 4786 错误 | ✅ 棘轮 396/396 覆盖全部受检文件、存量归零 | L（最大） |
| B3-1 收口 | 附件分块下载编排 | CadreSyncCenter / syncIpc 用 chunk 循环替代整读 | ✅ 大附件中断可续传、sha256 一致 | M |
| B6-2 | E2E 转硬门禁 | 26 条 Playwright + CI 门禁 | ✅ 39/39 全绿；硬门禁落到本地 release | M |
| B6-3 | 口径清理 | 各页过滤/排序/统计收敛单一来源 | ✅ 学号排序收敛 + 一致性测试 | M |
| B5-2 | 崩溃符号化 | 崩溃报告关联版本/提交/运行环境 | ✅ 提交号/Chrome/人话摘要已接入 | S |

## 完成记录（2026-10-27）

- B6-1：strict 棘轮从 263 干净清到 396/396（含新增 src/shared 与 src/main/gitHead.js），
  `typecheck:strict:all` 报 0，`npm run verify` 全绿。
- B3-1：纯分块逻辑下沉 src/shared/attachmentChunk.js（主/渲染共用），
  syncIpc 新增 stat/chunk 桥接，CadreSyncCenter 分块下载 + 整读回退，
  补断点续传与 sha256 不符的单测。
- B6-2：修复 2 条完整备份 E2E（根因是「加密完整备份」确认框未被点掉），
  39/39 全绿；E2E 硬门禁接入 scripts/release.js（本机可启动 Electron）。
- B6-3：审计确认及格线/termOf/isAbsent/出勤口径已收敛单一来源，
  仅两处学号排序未走 studentSort，已收敛并补花名册排序一致性测试。
- B5-2：src/main/gitHead.js 解析提交号（打包读 resources/git-head.json、dev 读 git），
  崩溃报告与诊断包带 gitHead/Chrome；新增 summarizeCrashReport 人话摘要。

> 执行纪律（每批一致）：改完 → `npm run typecheck:strict:update` 锁新干净文件 → `npm run test:run` 全绿 → `npx eslint` 目标文件 → 提交并 push。只 add 明确文件，不 git add -A（用户并行改落地页）。

## 2. B6-1：strict 清零分批执行

按「先小后大、按目录收敛」，每批 8–15 个文件。

### 阶段 A · 小文件（单文件 ≤19 错误，约 82 个）

按目录依次清：ai/（7）→ main/llm（5）→ stores/（4）→ features/（2）→ apps/（2）→ main/diag（2）→ shared/（1）→ main/ 根（约 15）→ utils/ 小文件 → ai-core/ 小文件。

每批先跑 `npm run typecheck:strict`（verify 模式）再 `--update`，顺手收敛同文件二次冒头的回归。

### 阶段 B · 中文件（20–49 错误，约 30 个）

classArchiveSheets、backupArchive、modelQuery、rag、appIpc、workSummary、answer、studentExport、agentLoop、fetcher、readTools、compareScore、docParser、autoUpdater、failureGuide、query、importScope、timetableQuery、writeOps、writeConfirm、backup、studentTags、lockStore、operationLog、moduleExport、lifecycle、useDashboard 等。

### 阶段 C · 大文件（≥50 错误，约 21 个）

studentProfile(160)、dataSheets(154)、demo(136)、answerShape(136)、answerBuilders(130)、alertRules(128)、scoreBoard(107)、queryFilters(103)、writeTools(96)、conversation(93)、llmEngine(90)、classArchive(88)、htmlReport(69)、policy(68)、answerFilters(68)、modelManager(67)、riskRadar(64)、importRows(59)、ebridge(58)、queryShape(52)、dataQuality(52)。

大文件单批 1–3 个，先拿全量错误清单按 TS 错误码分组批量补 JSDoc，每文件清完立即 --update 锁入棘轮。

### 阶段 D · 收尾

`npm run typecheck:strict:all` 应报 0 错误；`typecheck:strict:update` 全量并入 strict-files.json；最后全量 `npm run verify`。

## 3. B3-1 收口：附件分块下载编排

传输层已就绪（stat/readChunk、/attachments/stat|chunk、attachmentResume.js 纯逻辑）。剩余：

1. 渲染端拉取循环：stat → chunkOffsets 计划 → 逐块 getAttachmentChunk → 断点从 nextMissingOffset 续 → assembleChunked 拼装 → sha256 校验 → 落盘；
2. syncIpc 暴露 cadre-sync:get-attachment-chunk / stat 桥接；
3. CadreSyncCenter 改用分块下载，保留整读回退；
4. 补单测/E2E：中断续传、sha256 不符拒绝。

验收：大附件中断后从断点续、校验一致；旧整读路径不回归。

## 4. B6-2：E2E 转硬门禁

现状：CI 已有 26 条 Playwright，但 continue-on-error: true（runner 沙箱无法启动 Electron）。目标：

1. 本机 `npm run test:e2e` 全量跑，修复所有不稳定用例；
2. CI 在能启动 Electron 的 runner 上把 E2E 设为硬门禁；
3. 若沙箱确无法启动 Electron，把 E2E 硬门禁落到本地 release 检查，CI 以「失败即红」的 job 表达。

验收：E2E 全绿；CI 或 release 门禁任一 E2E 失败即阻断发布。

## 5. B6-3：口径清理

先做只读审计（rg 扫描），列出「同口径多处实现」清单，再逐项收敛到 utils/ 单一来源并删冗余：

1. 盘点过滤/排序/统计口径（sortStudentsByNo、sortClasses、filterSpecs、computeScoreStats、termOf、出勤口径等是否有散落副本）；
2. 确认重复的以 utils/ 为唯一来源，改调用点、删副本；
3. 补「同口径一致性」抽样测试。

验收：rg 扫描无同类重复实现；涉及口径的既有测试全绿。

## 6. B5-2：崩溃符号化

JS/Electron 应用无原生符号，落点：

1. 崩溃报告补 appVersion + gitHead + electron/node/chrome + platform/arch；
2. 崩溃日志（crashGuard.js / diagnosticPackage）统一带上元数据并可在诊断包/设置页查看；
3. 提供崩溃日志人话解析（版本、时间、关键调用点摘要）。

验收：崩溃包能定位到版本与提交；诊断包含版本/运行环境元数据。

## 7. 完成定义

- 每批：typecheck:strict 通过 + 全量 test:run 通过 + 目标文件 lint 通过 + 提交推送；
- 全部完成后：npm run verify 全绿；typecheck:strict:all 报 0；E2E 全绿；双端构建通过；本计划标记「已完成」并归档。

## 8. 待确认点

- B6-2 硬门禁落点：CI 硬门禁 还是 本地 release 门禁（取决于 runner 能否启动 Electron）。
- B6-3 若审计发现口径已基本收敛，可降级为「记录结论 + 补一致性测试」，不强行改。
