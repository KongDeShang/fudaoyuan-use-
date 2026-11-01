# 2026Q4 剩余任务计划

- 状态：**待确认——批准后按 §7 总任务清单逐一执行，直到全部完成**
- 日期：2026-10-27
- 基线：v3.6.0（`package.json`），分支 `codex/2026q4-batch-a-stabilization`
- 关联：`docs/plans/active/2026Q4-master-implementation-plan-v2.md`（唯一执行文档）
- 本文件只列**还没做完**的部分；已完成项见下节基线，避免重复开工。

## 0. 已完成基线（不再重复做）

- Phase 0 治理收口（CI/分支/版本/单一事实源）
- Phase 1 信任合规（自签名、隐私政策、加密边界、诊断包、启动自检、两档收敛）
- Phase 2-1 classId + 统一写入收口（mutation/outbox/回收站）
- Phase 2-2 局域网同步主体：配对码 + 设备会话 + 撤销、UDP 发现、HTTP 传输、同步中心 UI、班长权威、字段级冲突检测、来源设备/操作人结构化留痕（originDeviceId/originActor/originRole）、多设备 HTTP 集成测试
- Phase 3 班级评议 C0–C8（详情入口、数据模型迁移、命令层状态机、参与学生、数据互通、评议包固定目录 + CSV 注入防护、双端适配、回归收口）
- Phase 5 单安装包（安装时选角色、独立更新/数据/Release、三产物）
- P3-1 预警引擎「按天不按条」出勤口径修正

## 1. 局域网同步收尾（B3 剩余）

| ID | 任务 | 内容 | 验收 |
|---|---|---|---|
| S-1 | 附件按 SHA256 去重传输 | 同步协议目前只传 JSON 操作，不传附件文件；补附件清单交换、缺哪个传哪个、断点续传、SHA256 去重 | 2 台设备附件往返一致、重复附件不重传、中断后续传 |
| S-2 | 交接批次结构化（模块 + 记录勾选） | 把 `.ewclass` 从「模块级导出」升级为「模块 + 记录勾选」的 `cadreHandoffBatch`（pending/accepted/declined） | 班委勾选记录上交、辅导员按批次接收/拒绝、幂等 |
| S-3 | 辅导员主动下发 | 辅导员把名单/审核结果/评议要求推回某班，班委端可查看 | 下发内容班委只读可见、留痕 |
| S-4 | 多设备完整 E2E | 现有 E2E 只到 HTTP 传输层；补 UDP 发现 + 真机多实例（2/4/8 台）编排 | B3 退出标准：2/4/8 台、断线续传、冲突人工、班长裁定、越界拒绝全过 |

## 2. Phase 4 能力增强（逐项确认）

| ID | 任务 | 内容 | 验收 |
|---|---|---|---|
| P3-1 | 预警引擎深度增强 | 整合 `docs/plans/archive/2026Q4-alert-engine-depth-plan.md`（归因 why / 时序 4 规则 / 组合 combo / 优先级 riskScore / 动作 autoActions），见下方「P3-1 整合」 | 按子计划 T1→T3 验收 |
| P3-2 | 语义检索（规则增强 + embedding） | 见下方「P3-2 完整链路」：路由 → 查询构造 → 混合检索 → 重排 → 上下文 → 千问 → 校验 | 端到端答案质量达标、数字走工具、三档降级、两端一致 |
| P3-3 | 班级画像 | 班级趋势看板，与预警引擎共用 buildContext | 看板数字与结构化查询一致 |
| P3-4 | 数据库 revisit | 十万级基准后再决定是否 SQLite | 基准报告 + 决策 ADR |
| P3-6 | 能力审计与性能常态化 | 双端回归 + bench/bundle 硬指标入 CI | 指标入 CI、不漂移 |
| P4-1 | 数据层优化 | 照片落盘防回写、flush 只序列化 dirty、统一虚拟滚动、keep-alive 内存量化 | 内存/写放大指标下降 |
| P4-2 | AI 与规则 | buildContext 索引缓存、口径 bug、embedding 选型、流式早停 | 评测与延迟基线 |
| P4-3 | 同步协议深化 | 附件 SHA256 复用（与 S-1 合并） | 与 Phase 2-2 协议一致 |
| P4-4 | 主进程可靠性 | 备份/导出流式、异常退出一致性、托盘模型释放 | 崩溃注入测试 |
| P4-5 | 工程质量 | fast-check 属性测试扩展、三类故障注入、十万级 + 内存 + TTI 基准 | 基准报告入库 |

### P3-1 预警引擎深度增强（整合 alert-engine-depth-plan）

来源：`docs/plans/archive/2026Q4-alert-engine-depth-plan.md`（已定稿未开工）。本计划不再另写 P3-1，以它为准。三个批次：

- **T1 归因与时序**：`buildContext` 加 11 个派生字段（`talkCount30/termGpa/gpaDrop/lastAbsentSpan` 等）、心理关键词 90 天窗口、每条规则加 `why`、新增 4 条时序规则（15→19）。
- **T2 组合与优先级**：`RULE_COMBOS` 4 组（替换成员、保留 `members`）、`rankAlerts` 输出 0–100「预警强度」（只在档案抽屉显示，不称「等级」、首页不展示）。
- **T3 动作与画像融合**：`autoActions`（仅 `createTalk`/`createTask`，走 `proposeWrite` 确认）、档案抽屉风险/行动段融合、主动建议按分数排序。

与本次已完成的「按天不按条」的关系：本次已加 `attendanceFields.absentDaysInMonth` + `monthAbsentDays`（雷达月度分档用）；子计划 T1.1 的 `lastAbsentSpan`（最近一次连续缺勤天数）应复用同一日期展开逻辑，不要另写一份。`consecutiveAbsent`（条数）在子计划 §10 明确不改，保持原口径。

已定口径（子计划 §9，不再讨论）：combo 替换成员、关键词 90 天、riskScore 只在档案抽屉、4 条新规则默认启用、不恢复规则开关 UI。实施顺序 C1（派生字段+why）→ C2（窗口+4 规则）→ C3（combo+rank）→ C4（动作+抽屉+建议），每步单独提交。

### P3-2 语义检索：完整链路与规则引擎增强

**现状（已有，不重写）**：`router.js` 七路路由（answer/clarify/rule-query/rag/pra/write/fallback）；`utils/ai/rag.js` 的 `retrieveRelevant`（规则检索）、`buildRagContext`（打包）、`guardRagNumbers`（数字溯源护栏）、`RAG_TIERS`（4B/8B 档位门控）；`verifier.js` / `answerGuard.js` / `numberAssertions.ts`（校验）。规则引擎已是地基，增强是「补找材料的下游」，不重写路由、算数、校验。

**完整链路（七步）**：

| 步 | 谁负责 | 干什么 |
|---|---|---|
| 0 路由 | `router.js`（已有） | 判定意图：结构化直达 / 检索问答 / 起草 / 混合 / 澄清 |
| 1 查询构造 | 规则引擎（扩 `query.js` + `entities.js` + `policySynonyms.js`） | 抽实体、同义展开、生成多路查询 + 元数据过滤 |
| 2 混合检索 | BM25/规则 + embedding 并行 | 精确词与改写各捞 top-k |
| 3 融合重排 | 规则引擎 | RR 融合 + 领域优先级重排 |
| 4 上下文组装 | 规则引擎 | 事实（工具算）+ 原文段（带出处）+ 硬指令 |
| 5 生成 | 千问（用户选的 4B/8B） | 组织回答 / 起草；无模型跳过 |
| 6 校验 | 规则引擎 | 数字溯源 → 声明级出处 |
| 7 写入 | 人 + mutation | AI 只建议，人确认后进统一写入层 |

**规则引擎四项增强 + 一处护栏升级**：

| 能力 | 现状缺口 | 落点 |
|---|---|---|
| 查询构造 | 只按关键词撞集合，不产出检索查询 | 扩 `query.js` + `entities.js` + `policySynonyms.js` |
| 语义召回 | `retrieveRelevant` 纯规则命中，无 embedding | 新增 `semanticRetriever`（本地向量 + 余弦），与规则检索并行 |
| 融合重排 | 无 | 新增 `hybridMerge`（RR 融合 + 领域重排） |
| 政策语料索引 | 现有 RAG 只捞学生记录，不捞政策/帮助原文 | 新增 `policyIndex`（非敏感文本索引） |
| 护栏升级 | `guardRagNumbers` 只到数字级 | 提到声明级：每个事实性断言都要有出处 |

**三档降级（永远离线可用，数字口径一致）**：

1. 满血：规则 + embedding + 千问
2. 无 embedding：规则 + BM25 + 千问
3. 无模型：规则 + BM25，直接返回事实 + 原文，不生成

**隐私与索引边界**：敏感文本（心理/谈话/处分/资助原文）不进向量索引，只索引政策/帮助/非敏感摘要；向量随备份、不进诊断包；删除同步清向量；辅导员端与班委端同一套链路。

**评测与 embedding 门槛**：评测分三层——检索层 recall@k（混合后）、上下文层证据覆盖、答案层事实正确率 + 无编数字 + 有出处。先建 50–100 条评测集跑 BM25 基线；embedding 只在「端到端答案质量」显著优于 BM25 时才启用。

**embedding 模型随包（用户已定）**：bge-small-zh GGUF（Q4/Q5，约 50MB）直接随包，不放模型下载清单。放 `extraResources` 的 `resources/embeddings/`，与 OCR 并列；主进程按需加载、用完卸载，不常驻；`verify-package.mjs` 增加「embedding GGUF 齐全」校验。随包 = 模型一直在，但检索是否走 embedding 仍由上面的评测开关决定（不值得就退回 BM25，只是那 50MB 白随包）。代价：安装包约 200MB → 250MB，每次自动更新多下 50MB。

**落地顺序**：

1. `policyIndex`（先建政策/帮助语料索引）
2. `query.js` 增强（结构化查询 + 同义展开）
3. `semanticRetriever` + `hybridMerge`（embedding 与规则并行、融合重排）
4. bge GGUF 随包（`resources/embeddings/`）+ `verify-package` 校验
5. `guardRagNumbers` → 声明级出处校验
6. 评测集 → 按端到端答案质量决定启用 embedding 或退回 BM25

## 3. 发布（需用户授权，不擅自执行）

| ID | 任务 | 内容 | 验收 |
|---|---|---|---|
| R-1 | 版本号决策 | 用户给定语义化版本（如 3.7.0 或 3.6.x） | package.json/CHANGELOG/RELEASE_NOTES 三处一致 |
| R-2 | 重新打包 + 双端冒烟 | 按最终版本号重打 counselor/cadre/unified 三产物 | verify:package 全过、双端冒烟通过 |
| R-3 | tag + Release | 打 tag、推 Release、上传双发布仓 latest.yml/blockmap/SHA256SUMS | 干净机器安装选两角色各自可用、更新源正确 |

## 4. 文档同步

| ID | 任务 | 内容 | 验收 |
|---|---|---|---|
| D-1 | docs 索引状态更新 | docs/README.md 当前状态段更新（局域网同步已落地、不再受 G1 门控） | 与代码现状一致 |
| D-2 | 已完成计划归档 | 把已完成的计划移入 docs/plans/archive/ | 根目录/active 不残留过期计划 |

## 5. 优化建议（评审新增，按优先级）

> 优先级：P0 直接影响用户观感/信任，先做；P1 影响工程纪律与后续合码质量；P2 长期。

| ID | 优先级 | 任务 | 具体落点 | 验收 |
|---|---|---|---|---|
| O-1 | P0 | 班干部专属首启流程 | `utils/startupFlow.js` + `components/startup/StartupGate.vue` 进入 cadre 专属介绍；新增 `apps/cadre/CadreOnboarding.vue`，先介绍单班工作区、局域网协作和交接边界，再进入 `CadreWorkspaceSetup` 绑定班级与本机身份；不出现学校、管理年级和装模型引导 | cadre 首启出现可跳过的三步介绍，随后完成固定班级绑定；辅导员端首启不变 |
| O-2 | P0 | 「出勤率」口径去误导 | `riskRadar.buildProfileMetrics`、`answerBuilders.js` 考勤问答、`alertRules.js` 注释与考勤相关文案：把「出勤率 %」改为「缺勤占比」或明示口径 | 界面与 AI 问答不再出现名不副实的「出勤率 %」；口径说明成文 |
| O-3 | P1 | 合码与发布纪律 | 加 husky + lint-staged 的 pre-commit hook（lint）；发布清单（RELEASE_GUIDE.md）补 `visual:update` + `check:docs` 步骤 | 带 lint 错误的提交被拦；发布清单文档化 |
| O-4 | P0 | 附件传输 + 交接批次合并做 | 合并 S-1 + S-2：附件清单交换（SHA256 去重 + 断点续传）+ `cadreHandoffBatch`（模块 + 记录勾选，pending/accepted/declined） | 与 S-1/S-2 验收同；记录与附件一次交接 |
| O-5 | P1 | buildContext 统一缓存入口 | `ai-core/alertRules.js` 或新 `utils/alertContext.js` 抽「按需构建 + 按 id 缓存」单一入口；风险雷达、预警、画像共用 | 一次数据变更内 buildContext 只算一次；各消费者数字一致 |
| O-6 | P2 | landing 纳入仓库纪律 | 新 `scripts/check-landing.mjs`（标题/描述/下载链接版本与 package.json 一致），并入 `check:docs` 或 `verify` | 版本/链接漂移时报错 |
| O-7 | P2 | 双产品边界回归门禁 | 新增静态测试：遍历两 edition 域/路由，断言共享业务页无散写 `isCadre`/产品名 | 新增散写判断即红 |
| O-8 | P1 | 文档状态段更新 | 与 D-1 合并 | 见 D-1 |

## 6. 口径与适配性说明

**缺勤口径四字段，别混**：

| 字段 | 单位 | 消费方 | 现状 |
|---|---|---|---|
| `monthAbsent` | 条数 | 出勤率（分母是异常条数） | 已有，保留 |
| `monthAbsentDays` | 天数 | 风险雷达月度分档 | 本次已加 |
| `consecutiveAbsent` | 条数 | `attendance-absent` 规则 | 已有，子计划 §10 明确不改 |
| `lastAbsentSpan` | 天数 | 子计划 T1.1 新时序规则 | 待做，复用 `absentDaysInMonth` |

**P3-2 embedding 的可行性 spike（先验后包）**：随包前先验证两件事——(1) node-llama-cpp 对 bge 是否能用 CLS 池化 + 归一化（bge 用 CLS，不是均值池化，池化错召回直接掉）；(2) embedding 模型与千问 4B/8B 按需加载/卸载是否真能不同时满负荷驻留。两项不过，50MB 随包就是白背，改为退回 BM25 或换池化/换模型。

**两端一致**：P3-1/P3-2 的规则增强、检索、embedding 全部落在共享核心，辅导员端与班委端同一套，不在业务页散写 edition 判断。

**依赖**：O-5（buildContext 统一缓存）先于 P3-1（预警深度）与 P3-3（班级画像）；S-4（多设备 E2E）依赖 S-1/S-2/S-3 完成；P3-2 的 `semanticRetriever` 依赖 `policyIndex` 与 `query.js` 增强。

## 7. 总任务清单（确认后逐一执行，直到全部完成）

> 这是唯一执行顺序。前面的 §1–§6 是详细参考，本节合并了重复项：`O-4` 并入 `S-1`、`P4-3` 并入 `S-1`、`O-8` 并入 `D-1`。

| # | 任务 | 说明 / 依赖 |
|---|---|---|
| 1 | O-3 合码纪律 | pre-commit lint hook + 发布清单补 visual:update / check:docs |
| 2 | O-1 班干部首启 | cadre 首启先看专属三步介绍，再绑定班级 + 本机身份，跳过学校/年级/装模型 |
| 3 | O-2 出勤率口径 | 「出勤率 %」改「缺勤占比」（或按确认改用真出勤率） |
| 4 | S-1 附件 + 交接批次 | 附件 SHA256 去重传输 + 模块/记录勾选交接（吸收 S-2、P4-3） |
| 5 | S-3 辅导员下发 | 辅导员把名单/审核结果/评议要求推回某班，班委只读可见 |
| 6 | S-4 多设备 E2E | UDP 发现 + 真机多实例（2/4/8 台）编排；依赖 4、5 |
| 7 | P3-1-C1 预警归因 | buildContext 派生字段 + 规则 why |
| 8 | P3-1-C2 预警时序 | 关键词 90 天窗口 + 4 条时序规则（15→19） |
| 9 | P3-1-C3 预警组合 | RULE_COMBOS + rankAlerts（0–100 预警强度） |
| 10 | P3-1-C4 预警动作 | autoActions + 档案抽屉融合 + 主动建议 |
| 11 | O-5 统一缓存 | buildContext 按需构建 + 按 id 缓存；依赖 P3-1、P3-3 之前 |
| 12 | P3-2-1 语料索引 | policyIndex 对政策/帮助/非敏感摘要建索引 |
| 13 | P3-2-2 查询构造 | query.js + entities + policySynonyms 输出结构化查询 |
| 14 | P3-2-3 混合检索 | semanticRetriever + hybridMerge（规则 + embedding 融合重排） |
| 15 | P3-2-4 随包 spike | bge GGUF 随包 + CLS 池化验证 + verify-package |
| 16 | P3-2-5 声明护栏 | guardRagNumbers 从数字级提到声明级出处 |
| 17 | P3-2-6 评测启用 | 端到端答案质量对比 BM25，决定启用 embedding 或退回 |
| 18 | P3-3 班级画像 | 班级趋势看板，共用 buildContext 缓存 |
| 19 | P3-4 数据库 revisit | 十万级基准 + SQLite 决策 ADR |
| 20 | P4-1 数据层 | 照片防回写、flush 只写 dirty、虚拟滚动、keep-alive 内存 |
| 21 | P4-2 AI 与规则 | 索引缓存、口径 bug、流式早停 |
| 22 | P4-4 主进程可靠性 | 备份/导出流式、异常退出一致性、托盘模型释放 |
| 23 | P4-5 工程质量 | fast-check 扩展、故障注入、十万级 + 内存 + TTI 基准 |
| 24 | P3-6 能力审计 | 双端回归 + bench/bundle 指标入 CI |
| 25 | O-6 landing 校验 | check-landing：标题/描述/下载链接版本一致 |
| 26 | O-7 边界门禁 | 断言共享业务页无散写 isCadre / 产品名 |
| 27 | R-1 版本号 | 用户给定版本；package.json/CHANGELOG/RELEASE_NOTES 一致 |
| 28 | R-2 打包冒烟 | 按版本重打三产物 + verify:package + 双端冒烟 |
| 29 | R-3 tag/Release | tag + 双发布仓上传 latest.yml/blockmap/SHA256SUMS |
| 30 | D-1 文档状态 | docs/README 当前状态更新（吸收 O-8） |
| 31 | D-2 计划归档 | 完成计划移入 docs/plans/archive/ |

## 8. 完成定义

- 每个任务：验收项通过、相关门禁通过（lint / typecheck / 相关单测 / 构建，UI 改动含视觉）、独立提交、辅导员端与班委端都不回归。
- 全部任务完成 = §7 清单 1–31 全部走完；`npm run verify` 全绿 + 双端冒烟通过。
- 遇到不可恢复失败、或需要用户决策（版本号、口径二选一、发布授权）时暂停汇报，等答复后继续，不停在无关紧要的确认上。

## 9. 开工前确认清单（一次确认）

- [ ] 执行顺序按 §7 清单 1–31
- [ ] O-2 出勤率口径：选「改名缺勤占比」（推荐，快）还是「补登记算真出勤率」（工作量大）
- [ ] P3-1 `consecutiveAbsent` 是否改日历天数（默认不改，按子计划 §10）
- [ ] P3-2 embedding 已定随包；spike（CLS 池化 / 双模型加载）不过则退回 BM25
- [ ] 发布版本号：R-1 前给（可到 27 步再定，不阻塞前面任务）
