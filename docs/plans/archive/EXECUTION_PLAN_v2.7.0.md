# 辅导员工作平台 · AI 体验执行计划（v2.7.0）

> 状态：**待开工**（2026-10-19 生成）
> 主线：让「规则引擎 + PRA-lite + 本地小模型」的体验达到「领域内同样棒、同样智能」。
> 立场：**本地小模型是最大卖点**，不引入在线云档。智能感靠工程供给（路由 / RAG 证据 / PRA 编排 / 核对 / 进度 / 主动），模型只做它擅长的部分。
> 执行规则（沿用 `OPTIMIZATION_PLAN_v2.5.5` 惯例）：每批**先补测试/源码守卫 → 再实现**；批末 `npm run verify`（涉及模型链路/外壳时跑 `npm run smoke`）；全绿后**提交并推送**（`git commit` + `git push origin master`）；确认后再进下一批；直至全部批次完成才停止。

---

## 0. 背景与基线（代码事实，2026-10-19 核对）

**现状回答链路**（`src/renderer/src/utils/ai/chatSession.js` sendMessage，约 1448–1500 行）：
`answerQuestion` →（复杂问题→`tryAgent`）→ `tryAgent` → `tryModelPlan` → `tryModelQuery` → `tryRagAnswer` → `tryCasualChat` → `buildHelp`。串行、无总预算、无部分结果。

**已有能力（本计划不重做）**：

| 能力 | 位置 |
|---|---|
| 固定问答快速意图（你好/能力/班级数/时间，narratable:false） | `answer.js` / `answerBuilders.js` |
| 复合问题拆句、先答能答的 | `compoundQuestion.js` |
| 上下文归一化 + 单次追问（学生/班级） | `contextResolution.js`（`resolveQuestionContext` / `clarificationFor`） |
| 复杂问题判定 | `complexity.js`（跨域/比较/趋势/多条件） |
| 规则引擎作为工具白名单 | `readTools.js`：`student.lookup` / `class.score` / `class.attendance` / `class.talks` / `alert.scan` / `task.summary` |
| 确定性核对 | `verifier.js` + `agentBridge.js`（双轨 + `reconcileWithRuleAnswer` 第二份底稿） |
| 写操作确认卡 | `writeConfirm.js` / `writeProposals`（未确认不落库、可撤销） |
| 规则真实足迹 | `answerDraft.assembleAnswer` 的 `steps`；`chatSession` 落 `msg.trace` |
| 正文流式 | 3b 已完成（`chatSession.liveAnswer`） |
| 档位 | `agentRunner.js`：0.5B=0 轮（只润色）/ 4B=5 轮 / 8B=8 轮；agent 超时 `withDeadline` 30s |

**缺口（本计划要补）**：`routeDecision` 路由契约；LLM 补充意图解析；延迟预算与部分结果；真实进度上屏；Reflect-once；失败原因枚举；主动智能；路径埋点与评测。

**基线门禁**：`npm run verify` 全绿（235 测试文件 / ~4500 用例）。

---

## 1. 批次总览与顺序（按收益排序）

| 顺序 | 批次 | 主题 | 预估 | 收益 |
|---|---|---|---|---|
| 1 | **P0** | routeDecision 契约 + 快路径守卫 | 0.5 天 | 高（直接消除"不智能"主因之一） |
| 2 | **P1** | LLM 补充意图解析（intentReParse） | 1 天 | 高（口语/指代/槽位鲁棒性） |
| 3 | **P2** | 延迟预算硬门 + 部分结果先上屏 | 1.5 天 | 高（等待感→进度感） |
| 4 | **P6** | 主动智能（预警主动上门，0 模型） | 1.5~2 天 | **最高**（"它懂我"的 wow） |
| 5 | **P4** | PRA-lite 三件：reflect-once / 同参去重 / 单次重规划 | 1.5 天 | 高（复杂问题有章法） |
| 6 | **P3** | 真实进度替换装饰文案 | 0.5 天 | 中 |
| 7 | **P5** | 失败原因统一枚举出口 | 0.5~1 天 | 中 |
| 8 | **P7** | 路径埋点 + 评测问题集 + 指标看板 | 1~1.5 天 | 中（效果可度量，迭代有依据） |

> P7 的埋点建议 **P0 后先行铺设**（零成本，几行代码），其余批次跑完自然积累指标。
> P6 与 P0–P5 无强依赖，可在 P2 之后随时穿插。

---

## 2. 批次细节

### 批次 P0：routeDecision 契约 + 快路径守卫（0.5 天）

**解决的问题**：意图表命中即答，但出口没有"该不该交模型、缺什么条件、置信度多少"的显式判定；固定问答的"不调模型"没有守卫钉死。

**改动**：
- `answer.js` 的 `answerQuestion` 出口新增 `routeDecision` 结构：
  ```js
  {
    intent,          // 命中的意图 id（未命中为 null）
    objects,         // { student?, className?, semester?, timeRange? }
    confidence,      // 'high' | 'medium' | 'low'
    missing,         // 缺失的必要条件数组（如 ['className']）
    action,          // 'answer' | 'ask' | 'model' | 'plan'
    reasons          // 判定依据（可展示、可测试）
  }
  ```
- 快速意图（问候/能力/班级数/时间）强制 `action:'answer'`、`confidence:'high'`，**永不进模型分支**。
- `chatSession.sendMessage` 消费 `routeDecision`：`answer` 直接上屏；`ask` 走 `clarificationFor` 追问一个；`model` 才进模型路径；`plan` 才进 PRA。
- 新增源码守卫用例：固定问答断言 `routeDecision.action === 'answer'` 且全链路 0 模型调用。

**测试**：新 `tests/routeDecision.test.js`（快路径各问法、未命中、缺对象、置信度）。同步更新既有 `aiChatPanel.test.js` / `chatAuthority.test.js` 中可能依赖旧行为的断言。

**验收**：问候/能力/班级数/时间类问题秒回，且测试钉死"不调模型"。
**Checkpoint**：`feat(ai): routeDecision 路由契约与快路径守卫`

---

### 批次 P1：LLM 补充意图解析 intentReParse（1 天）

**解决的问题**：正则意图表对自然口语、复杂指代、槽位抽取不够鲁棒；"先让 LLM 理解意图"是成熟模式，但不能做必经前端（延迟/模型依赖）。

**改动**：
- 新文件 `src/renderer/src/utils/ai/intentReParse.js`：
  - `structured` 模式生成（**显式关 thinking**，短 prompt，输出几十 token）；
  - 输出契约 `{ intent: string|null, entities: { student?, className?, semester?, timeRange? } }`；
  - 输出过 schema 校验（`schema.js` 白名单），非法即丢弃。
- `chatSession` 接线：`routeDecision` 为 `low` / `missing` 非空 / 未命中且非 help 时，先调 `intentReParse`，把解析出的实体**回灌 `answerQuestion`** 重走规则路由；仍不命中再走原 help→模型链。
- **不阻塞原则**：`intentReParse` 失败/超时（复用 `withDeadline`，预算 1.5s）→ 原样走原链路，绝不因解析失败卡住。

**测试**：`tests/intentReParse.test.js`（schema 校验、非法输出丢弃、超时回退）+ `chatSession` 集成用例（"那个男生上次谈话说了啥"→ 解析出学生→ 规则命中）。**不放宽数据护栏**：解析结果只影响路由，数字照旧过 verifier。

**验收**：难句能路由到规则；简单句 0 模型调用不变。
**Checkpoint**：`feat(ai): 低置信问题 LLM 补充意图解析`

---

### 批次 P2：延迟预算硬门 + 部分结果先上屏（1.5 天）

**解决的问题**：串行兜底链无总预算，用户持续等待；复合问题要等全部完成才显示。

**改动**：
- `chatSession.sendMessage` 重构为三阶段：**回执（≤300ms）→ 路径执行 → 分段上屏**。
- 新增预算参数（集中在一处，可调）：
  | 路径 | 首次反馈 | 总时长上限 |
  |---|---|---|
  | 固定问答 | 300ms | 300ms |
  | 规则查询 | 即时 | 1s |
  | 单条 RAG | 3s | 5s |
  | 复合查询 | 3s（第一部分上屏） | 8s |
  | 复杂 PRA-lite | 8s（部分结论） | 20s |
- 超预算行为：**停止在途尝试（`llmCancel`），返回"已完成部分 + 具体原因"**，不回退到整条 help。
- 复合查询：规则子查询同步合并（构建器是纯函数，并行无收益）；模型子查询流式先上屏已出部分。
- `waitingStatus` 加"已用时长/剩余预算"信息（配合 P3）。

**测试**：`tests/latencyBudget.test.js`（各路径超时返回部分结果、部分结果形状、取消在途生成）+ 既有流式用例回归。

**验收**：任何问题 300ms 内有回执；复杂问题超时也给出部分结论而非"答不了"。
**Checkpoint**：`feat(ai): 延迟预算硬门与部分结果上屏`

---

### 批次 P6：主动智能（1.5~2 天，最高收益）

**解决的问题**：规则引擎每天都在算预警，但结果只等用户来问；"它懂我"来自主动，不来自模型大小。

**改动**：
- 新文件 `src/renderer/src/utils/ai/proactiveSuggest.js`：基于 `alertRules.js` 现算结果取 top3（连续缺勤 / 谈话逾期 / 成绩预警），**0 模型调用**；空库/无预警返回空。
- 接入三处：
  1. `AiChatPanel` 欢迎块：开场显示"今天值得关注：…"（点击即问）；
  2. 工作台（`Home.vue`）：一条 AI 建议卡片；
  3. `AiDock` 悬浮球：有待关注项时显示红点，点开即见。
- 每条建议可"不再提醒"，提供关闭入口（防打扰）。

**测试**：`tests/proactiveSuggest.test.js`（空库/有预警/时间变化/关闭后不再出现）+ 面板渲染用例。

**验收**：打开应用即见"今天值得关注"，全程 0 模型调用、秒出。
**Checkpoint**：`feat(ai): 预警主动上门与全局入口红点`

---

### 批次 P4：PRA-lite 三件（1.5 天）

**解决的问题**：`agentLoop` step-failed 立刻收口不重试（`agentLoop.js:157`）；同一工具可重复调用；无重规划边界。

**改动**（全部在 `agentLoop.js` / `agentRunner.js`，不动 `TIER_STEPS`）：
- **同参去重**：`duplicateGuard`——同一 `toolId` + 同一参数不得重复调用（第二次直接返回前一次结果或 step-failed）；
- **单次重规划**：`replanLimit: 1`——计划级失败可重规划一次，再失败收口；
- **Reflect-once**：核对失败时**只反思一次**，反思输入必须是结构化差异（如"答案中的 87% 不在工具结果中 / 提到了未返回的学生名"），**不把整段对话喂回去**；反思输出仍过 `reconcileWithRuleAnswer` 再核对，仍不通过就返回部分结果或具名失败原因。

**测试**：`tests/agentLoop.test.js` +6~8（去重命中、重规划一次即停、反思后通过、反思后仍失败收口、反思输入为结构化差异）。

**验收**：复杂问题失败时有"一次自救"，不自欺、不拖时间。
**Checkpoint**：`feat(ai): PRA-lite 反思一次与工具去重`

---

### 批次 P3：真实进度替换装饰文案（0.5 天）

**解决的问题**：`waitingStatus` 是阶段化文案（装饰性）；规则 `steps` 已真实但折叠。

**改动**：
- `waitingStatus.js`：从 `msg.trace` / `answer.steps` 取**最新一步**的 `action`/`observation` 作为进度文案（如"正在按本月筛选考勤记录 / 平均出勤率=88%"）；
- `AiChatPanel` 忙态气泡：真实进度行 + 已用时长；思考折叠保留（默认收起，进度行不折叠）；
- 删除装饰性阶段文案，测试钉死"不再出现固定阶段文案"。

**测试**：`tests/waitingStatus.test.js` 改造 + `aiLayout.test.js` 样式守卫同步。

**验收**：等待时看到的是真实执行步骤，不是"正在深度思考"。
**Checkpoint**：`polish(ai): 真实执行进度上屏`

---

### 批次 P5：失败原因统一枚举出口（0.5~1 天）

**解决的问题**：isEmpty / tierGap / corrected 徽标散落各处，没有统一"为什么答不了"。

**改动**：
- 新文件 `src/renderer/src/utils/ai/failureReason.js`：枚举 `UNPARSED / STUDENT_NOT_FOUND / CLASS_NOT_FOUND / TIME_RANGE_UNCLEAR / DATA_EMPTY / CAPABILITY_GAP / NEEDS_STRONGER_MODEL`，每项带界面文案与下一步动作；
- `answer.js` / `chatSession` 落 `msg.failure`（枚举值）；`AiChatPanel` 按枚举渲染对应提示与动作，替代散落文案；
- `buildHelp` 精简为 2~3 行 + 具体原因（沿用 v2.5.5 批次 4 的方向，已部分实现，统一出口）。

**测试**：`tests/failureReason.test.js`（枚举→文案→动作映射）+ 既有文案断言同步。

**验收**：答不上时用户看到"具体原因 + 下一步"，不再统一"答不了"。
**Checkpoint**：`feat(ai): 失败原因统一出口`

---

### 批次 P7：路径埋点 + 评测问题集 + 指标看板（1~1.5 天）

**解决的问题**：效果无法度量，优化无依据。

**改动**：
- `chatSession` 轻量埋点（每条消息记 `route / engine / 耗时 / 核对结果 / 是否追问`，写入 `operationLog` 或内存 ring buffer，不落敏感数据）；
- 新脚本 `scripts/ai-eval.mjs`：跑评测问题集 → 输出指标表（路由命中率 / 快速通道率 / P50·P95 耗时 / 模型兜底率 / 核对回滚率 / 编造数）；
- 评测问题集（固化到 `tests/aiEvalQuestions.js`）：
  1. 你好
  2. 你能干什么
  3. 我带了几个班
  4. 当前班级是谁
  5. 张伟的电话
  6. 机械2301班成绩怎么样
  7. 这个班考勤怎么样（指代）
  8. 成绩和考勤一起看（复合）
  9. 谁最需要重点关注（开放分析）
  10. 帮我记一次谈话（写操作）
  11. 对比两个班（复杂）
  12. 数据为空时怎么办（失败路径）
- 指标目标（硬门）：问候/能力/班级数 **100% 不调模型**；常见查询 **≥90%** 走规则或单次查询；普通问题 P95 **<5s**；复杂问题 P95 **<20s**；基础问题**不再出现**通用"答不了"文案。

**测试**：`tests/aiEvalQuestions.test.js`（问题集形状固化）+ 脚本可复现运行。
**Checkpoint**：`feat(ai): 路径埋点与评测问题集`

---

## 3. 不做清单（守住边界）

- ❌ 不引入在线云档（本地是卖点）；
- ❌ 不引入完整 PRA 框架（只做 PRA-lite 三件）；
- ❌ 不重写意图表 / 不建规则 DSL / 不做冲突检测引擎（维护放大器）；
- ❌ 不给 0.5B 开 Agent 主路径（能力撑不起，保持"纯规则+秒答"定位）；
- ❌ 不并行化规则构建器（同步纯函数，并行无收益）；
- ❌ 不推倒 `chatSession` 的 ②b/②c 分支（在其上接线）；
- ❌ 不放松"模型不编数字"底线（verifier / 双轨核对不变）。

## 4. 风险与对策

| 风险 | 对策 |
|---|---|
| LLM 意图解析误判 | 只作低置信补充；schema 校验输出；失败静默回退原链路；不参与数字 |
| 反思越改越错 | 反思输入限定为结构化差异；最多一次；输出再走 `reconcileWithRuleAnswer` |
| 延迟预算误杀慢机 | 预算参数集中一处，埋点看真实分布后再调；超时返回部分结果而非空 |
| 主动建议打扰 | 每条可"不再提醒"；空库/无预警不出；红点可关 |
| 快路径守卫误伤新意图 | `routeDecision` 带 `reasons`，误判由单测暴露，改动局部可回滚 |

## 5. 发布流程（v2.7.0）

```
1. 全部批次完成 → npm run verify
2. npm run smoke（模型链路）
3. npm run electron:build:win（自动跑 verify:package）
4. 重写 RELEASE_NOTES.md（含体验指标对照表）
5. 上传 Release（exe + latest.yml + .blockmap + SHA256SUMS.txt，勿删旧版）
6. git push origin master
```
