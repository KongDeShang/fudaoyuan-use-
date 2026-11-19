# 把教育工作台打包成 TeleAgent「超级智能体技能」——可行性评估与架构方案

- 状态：**待评审**（未动代码，未改 `src/`）
- 产出日期：2026-11-18
- 输入：平台侧调研 [teleagent-skill-spec.md](teleagent-skill-spec.md)（官方文档 9 篇，证据分级）、项目侧盘点 [repo-ai-inventory.md](repo-ai-inventory.md)（12 读工具 + 12 写工具 + 汇总校验链）
- 关联约束：`AGENTS.md` §8（AI 铁律）、§3（产品判断禁止散落）、§5（单班工作区）、`docs/architecture/dual-product-boundaries.md` §9、`docs/adr/0002-rule-first-ai.md`、`docs/adr/0013-static-encryption-at-rest.md`

---

## 0. 一页结论

**能，但要把「技能」的边界说准：技能是"编排 + 资料 + 脚本"的分发单元，不是运行时代码。**

用户要的形态——「一个技能 → 内部形成 3 个子智能体 → 按请求分派 → 汇总统管 → 输出」——在 TeleAgent 上**表达得出来**，因为它恰好具备四块能力：AgentSkills 标准技能包、`@技能` 引用（单任务可 @ 多个）、桌面端本地 stdio MCP、以及官方的「专家（Expert）」主管层与「任务委派-子智能体」机制。缺的不是表达力，而是**数据通道**与**汇总校验**——这两块必须留在你自己的项目里，且必须遵守 §8。

建议分三档落地，**先 L1 再 L2，L3 视实测结果决定**：

| 档位 | 形态 | 改动 | 工期 | 结论 |
|---|---|---|---|---|
| **L1 演示级** | 1 个技能 = `SKILL.md`（主管流程）+ 3 份角色卡 + 输出契约 + 样例数据；平台主智能体在同一任务内按角色卡顺序执行 | 0 个业务代码文件 | 1 天 | **今天就能做**，可完整演示「超级智能体」叙事 |
| **L2 可用级** | 技能 + 桌面端本地 **stdio MCP 只读工具**（复用 `ai-core/readTools`），数字全部来自工具 | 6–8 个文件（主进程桥 + 渲染层数据桥 + preload/IPC + 测试文档）+ 前置修复 | 3–5 人日 | **推荐目标形态**，数字可信、可审计 |
| **L3 多智能体** | 「专家（Expert）」调度多个技能 或 A2A 互调 | 待实测 | 不确定 | 平台能力未文档化，**先实测再决策，不要第一版就上** |

一句话：**核心工程量不在 TeleAgent 的提示词，在你项目侧的「统一结果信封 + 只读工具通道 + 汇总校验不外包」。**

---

## 1. 需求 → 平台概念映射（逐条对齐用户原话）

| 用户原话 | 平台对应能力 | 落地方式 | 证据级别 |
|---|---|---|---|
| 「打包成一个技能 skills」 | 自定义技能 = `{skill}/` + `SKILL.md`（YAML frontmatter + Markdown）+ `references/scripts/assets`，打包 `.zip/.skill` | 按 AgentSkills 标准产出技能包，客户端导入 | 文档写明 |
| 「该技能可以直接形成几个智能体」 | **没有**「技能内定义多智能体编排」的官方文档 | ①L1：技能内 3 份角色卡（同任务内分步扮演）②L2/L3：3 个技能 + 1 个「专家」 | 文档缺口（必须实测） |
| 「根据用户来调用相关智能体」 | `@` 统一引用菜单（文件/截图/技能/专家/应用连接），单任务可 @ 多个技能；不 @ 时自动选但更不准 | 主管角色卡写分派判据；关键任务显式 @ | 文档写明 |
| 「最后汇总到超级智能体」 | 主智能体自然语言收口；监控区有「任务委派-子智能体任务执行过程」 | 定义统一结果信封 + 固定汇总模板 | 文档写明 + 部分缺口 |
| 「最后输出」 | 自然语言答案 + 工作空间文件产物（xlsx/pdf/docx、批注）；对话侧无公开结构化 JSON 协议 | 正文完整输出；结构化结果让脚本写 `output/*.json` | 文档写明 |

> **准确说法**：不是"技能自己生成智能体"，而是"技能里写清楚角色分工与分派协议，超级智能体按协议执行"。官方「专家」是目前最接近"可配置主管层"的能力（可自然语言描述名称/领域/步骤/流程/使用的技能自动生成），但其内部格式与编排语义文档未写，属实测项。

---

## 2. 平台侧已确认事实（每条带证据级别）

| # | 事实 | 级别 | 来源 |
|---|---|---|---|
| 1 | 技能对齐 **AgentSkills 标准**（与 Claude Skills 同构：frontmatter `name`+`description` + 正文 + `references/` 渐进披露） | 文档写明 | [Skill 开发与规范](https://www.teleai.com.cn/doc/KMZYUyzQJxYeLzzvhjCW/x21KIBKuMCayc9lhK0gW) |
| 2 | 导入硬门槛：根目录必须有 `SKILL.md`，frontmatter 名称+描述；zip ≤10MB、单文件 ≤1MB、≤300 文件；开发者提交默认 ≤50MB、`SKILL.md` <500 行 / <5000 tokens | 文档写明 | [桌面端手册](https://www.teleai.com.cn/doc/7czHMDStGDQr1JsAMKcZ/Gik5VRTWAer7xDrqNBS7) |
| 3 | `@技能`：输入框 @ 弹菜单；单任务可 @ 多个技能；未 @ 时自动选；停用技能不可 @；同时启用上限 100 个 | 文档写明 | 同上 |
| 4 | 多智能体：监控区有「任务委派-子智能体任务执行过程」→ 主智能体确实会委派子智能体；「专家」是官方主管层（拆解任务、调度技能、完成工作） | 文档写明 | [网页端手册](https://www.teleai.com.cn/doc/IxaFWb5NsmbgdWG3lffl/Yk2rSh2YgON6Y5JHmoDz) 等 |
| 5 | A2A 协议（AgentCard + JSON-RPC，0.3.0/1.0，remote-only HTTPS）是**广场侧**多智能体互调标准；TeleAgent 客户端能否消费**未写** | 文档写明（范围）+ 待实测 | [A2A 规范](https://www.teleai.com.cn/doc/MLUQ2KYYzIVw2T48xEsp/06djmexqg94z3JwwVxyp) |
| 6 | MCP 两条通路：桌面端**本地 stdio**（设置→工具设置，JSON `mcpServers`：command/args/env）；广场 MCP 只支持远程 Streamable HTTP（禁 stdio/内网/回环、强制 HTTPS） | 文档写明 | 桌面端手册 / 广场指南 |
| 7 | 汇总 = 主智能体自然语言收口 + 工作空间文件产物；**无**对话侧结构化 JSON 输出协议 | 文档写明 + 推测 | 场景化指南 |
| 8 | 模型：任务中可切换模型（不同积分倍率），支持第三方 OpenAI 兼容模型（Base URL + API Key） | 文档写明 | 桌面端手册 |
| 9 | **未确认**：上下文长度、单任务超时/并发上限、技能能否绑定 MCP、网页端/云电脑 MCP 入口、专家内部格式、多技能合并机制 | 缺口 | spec §10 |

> 另一条重要事实（来自同一作者的 TeleAgent 桌面端插件生态，非官方文档，仅作旁证）：桌面端内核是本地 Go 进程，按账号作用域存 `users/<scope>/{任务记录/技能/记忆}`，即**技能在本机是文件形态**。这解释了为什么技能包可以直接放进工作目录被 @ 引用。

---

## 3. 项目侧可复用资产（决定改造成本）

### 3.1 三个子智能体的"燃料"已经现成

| 子智能体 | 现有工具白名单（`ai-core/readTools.js` 12 个中裁） | 数据来源 | 硬缺口 |
|---|---|---|---|
| **① 任务/行程/日历** | `task.summary`、`timetable.day`、`timetable.course`、`timetable.credits`、`student.lookup`；写提案 `createTask` | `tasks`、`node`（日程）、`timetable`、`students` | 无「按日期区间取任务/日程」读工具；`node` 一个工具都没有；无改期/完成/新建日程；无冲突检测 |
| **② 班级学情分析** | `class.score`、`course.summary`、`course.student`、`course.credits`、`class.attendance`、`class.talks`、`alert.scan`、`student.lookup` | `students/scores/courses/attendance/talks/warnhelp` + 12 条预警规则 | 无学生级明细、无趋势/对比、无预警台账、无指标目录；考勤只有异常计数无分母（不得自造出勤率） |
| **③ 文本撰写** | 无 `READ_TOOLS` 可直接用——能力在 `answerBuilders`、`workSummary.collectWorkData`（8 维）、`narrate`、`rag`、`policyLibrary`、`moduleExport`、`htmlReport` | 8 维记录集合、`policy`、`conversations` | 无 `summary.collect` 工具、无政策/记录检索工具、无成稿导出工具 |
| **主管（汇总）** | 不新增业务工具，把子智能体当工具：`router` → `complexity` → `agentLoop`+`agentRunner` → `readTools` → `verifier`/`numberAssertions`/`answerGuard` → `answerDraft.assembleAnswer` → `answerBuilders` → `narrate` → `moduleExport`/`htmlReport` | 全库 | 子结果需统一转 `toolResult` 信封；`progress.js` 只覆盖 6 个工具，新工具会显示「正在调用工具」 |

### 3.2 可以直接复用的三件"底牌"

1. **统一结果信封**（`ai-core/toolResult.js`）：`{ok, toolId, text, numbers[], entities[], meta}`，失败 `{ok:false, error, hint}`，`runTool` 永不抛——这正是"子智能体 → 主管"要的传输格式。
2. **数字校验链**（`verifier` + `numberAssertions` + `answerGuard` + `agentBridge.reconcileWithRuleAnswer`）：新数字/单位/方向/实体/不变量核对。**主管汇总可以外部化，校验链必须留在本机**。
3. **权威事实底稿**：`buildBrief`、`buildWorkSummary`（8 维，与面板同源）、`buildSummary`、`buildOverview` + `schema.METRICS`（口径唯一真相）+ `modelQuery` DSL（`count/groupCount/topN/sum/avg/trend`）。

### 3.3 三条不能碰的线

- 不复制统计口径到技能包（=维护第二套 AI，违 §8）。
- 不让外部模型心算数字（只组织语言）。
- 技能不提供写工具；写只能是「提案 → 应用内确认卡 → mutation」。

---

## 4. 推荐架构：技能包形态（L1/L2 共用一份定义）

### 4.1 目录骨架

```text
edu-workbench-super-agent/
├── SKILL.md                     # 主管：什么时候用、分派规则、汇总规则、失败降级、输出模板
├── references/
│   ├── agent-schedule.md        # 子智能体A 角色卡：职责/触发/工具白名单/输出契约/禁止事项
│   ├── agent-learning.md        # 子智能体B（同上）
│   ├── agent-writing.md         # 子智能体C（同上）
│   ├── data-dictionary.md       # 数据口径：集合/字段/指标定义（引用 schema.METRICS，不重抄）
│   ├── output-contracts.md      # 统一信封 + 三个子契约 + 汇总模板
│   └── examples.md              # 5 个标准问答：单域/跨域/无数据/写提案/失败降级
└── scripts/                     # 可选（L2+）：output/result.json 落盘、文件产物生成
```

体积预算：`SKILL.md` <500 行 / <5000 tokens；其余靠 `references/` 渐进披露（AgentSkills 标准，省上下文）。

### 4.2 `SKILL.md` frontmatter（决定"自动选中"的准确性）

```yaml
name: edu-workbench-super-agent
description: 面向高校辅导员/班干部的班级工作编排技能。当用户要求安排任务/日程/课表、分析班级学情（成绩、考勤、谈话、预警）、或起草通知/总结/汇报/倡议书时使用。可同时处理跨领域请求：先派对应子角色取数，再汇总成一份结论+依据+下一步的输出。
```

> 要点：`description` 写"什么时候用 + 覆盖哪些领域 + 跨域行为"，这是平台自动选技能的唯一依据；`@` 显式引用则绕过自动选。

### 4.3 主管流程（写进 `SKILL.md`，伪代码级）

```text
1. 解析请求 → 判定领域（schedule / learning / writing，可多个）
2. 取数：
   - L1：基于用户 @ 的文件/样例数据；无数据则明说"暂无记录"，禁止编数字
   - L2：调用 MCP 只读工具（task.* / class.* / course.* / alert.* / query.run）
3. 分派：单域 → 直派；跨域 → 按依赖串行（先取数后撰写）
4. 汇总：子结果只收统一信封；不重算数字；冲突/缺失显式标注
5. 输出：结论 → 依据（数据截至时间）→ 分项 → 下一步 → 待确认操作
6. 失败：子任务失败如实降级（给部分结果 + 原因 + 可选下一步），不假装成功
```

### 4.4 统一信封与汇总模板（最关键的技术约定）

```json
{
  "agent": "schedule|learning|writing",
  "ok": true,
  "facts": ["2026-11-20 前有 3 项任务到期"],
  "numbers": [{"value": 3, "unit": "项", "label": "逾期任务", "source": "task.summary"}],
  "refs": [{"tool": "task.summary", "at": "2026-11-18T10:00:00+08:00"}],
  "draft": "可选：撰写类产出正文",
  "actions": [{"type": "proposal", "tool": "updateTask", "params": {}, "status": "pending"}],
  "notes": "数据截至 2026-11-18 10:00；班委端待同步 2 条"
}
```

汇总模板固定为五段，任何子智能体都不得跳段：

```text
① 结论（一句话） ② 依据（数字 + 来源 + 数据截至） ③ 分项（按领域）
④ 下一步（可执行项） ⑤ 待确认（写操作提案，未确认 = 未执行）
```

### 4.5 三个子角色卡的关键约束（摘要）

| 角色 | 触发词示例 | 允许做什么 | 禁止做什么 |
|---|---|---|---|
| 任务/行程/日历 | "这周还有什么要做""下周课表""帮我排一下" | 读任务/课表；**提案**新建任务、改期、标记完成 | 直接改数据；凭记忆编日程；把课表星期映射成日期却不说明周次 |
| 班级学情分析 | "计算机1班这学期怎么样""谁挂科了""考勤和谈话跟上了吗" | 调 12 个读工具/`query.run`；给口径与数据截至 | 心算比率/排名；跨班对比（班委端）；把异常当出勤率；输出敏感集合明细 |
| 文本撰写 | "写一份本月工作总结""起草通知""整理成汇报" | 用事实底稿 + 结构模板成稿；引用制度出处 | 编造未发生的事；把未确认的写操作说成"已完成"；截断长答案 |

---

## 5. 数据通道：两条路，分两期

| 维度 | A 导出文件 → 技能读文件 | B 本地 stdio MCP 只读（推荐目标） |
|---|---|---|
| 实时性 | 无（快照） | 有（查询时点） |
| 改动 | **0 个业务代码文件**（可选 +2 文件做"一键导出精简 JSON"） | 6–8 文件（主进程桥、渲染层数据桥、preload/IPC、测试、文档）+ 前置修复 |
| 工期 | 1 天 | 3–5 人日 + 安全评审 |
| 数据控制 | 靠用户手动导出 + 技能侧排除 | 网关白名单/字段拒绝/班级作用域 |
| 违规风险 | 低（复用既有导出能力） | 中（必须复用 `readTools`、只读、班级作用域、不得另写 AI） |
| 前置条件 | 无 | **必须先落地班委端 AI 班级作用域**（`docs/plans/active/2026-11-03-ai-defect-fixes-plan.md` §2，目前未动工） |

B 方案架构（文件清单级，不写代码）：

1. `src/main/mcp/bridge.js`：MCP JSON-RPC（优先 **stdio 子进程**，不开端口；备选 127.0.0.1 随机端口），工具清单 = `ai-core/readTools` 的**子集白名单**，每次请求带 turnId / classScope / 数据截止。
2. `src/main/mcp/toolHandlers.js`：请求转 IPC 询问渲染层，带超时/取消/大小上限（复用 `toolResult` 截断）。
3. `src/renderer/src/ai/mcpBridge.js`：`runTool(id, store, args)` **复用现有工具层**，此处统一做班级作用域过滤与敏感集合屏蔽。
4. `src/preload/index.js`（改）：新增 `mcp.invoke` 白名单通道。
5. `src/main/index.js`（改）：桥生命周期随窗口启停。
6. 鉴权：一次性 token 落 `userData/mcp-token` 或应用内配对码；只允许本机；**默认关闭，用户显式开启**。
7. `tests/mcpBridge.test.js`：白名单、只读拒绝、跨班拒绝、超时/取消、敏感集合不出现在工具清单。
8. `docs/architecture/` 增加 MCP 边界说明。

**红线（摘要，完整 15 条见 repo-ai-inventory §7）**：只读；不提供写工具；班级作用域强制；`psych/talks/discipline/finance/pcontact` 与 `students` 敏感字段默认不出机；不绕过界面锁/静态加密；不整库覆盖导入；不把结果写进同步 outbox；不复制口径；不截断长答案；无数据不说 0。

---

## 6. 风险清单

| # | 风险 | 影响 | 缓解 |
|---|---|---|---|
| 1 | **产品方向冲突**：项目路线是「本地封顶、云端后置」，用 TeleAgent 意味着模型在外部 | 高（需产品拍板） | 明确"外部只做编排、数据走本机只读通道"或"允许数据出机"二选一，写进决策记录 |
| 2 | 数字可信：外部模型天然会编数字 | 高（毁掉"可审计 AI"叙事） | 数字只来自 MCP 工具信封；汇总禁止重算；保留本机校验链 |
| 3 | 平台能力不确定：技能能否绑定 MCP、专家内部格式、上下文/超时/并发 | 中 | P0 实测 5 项后定 L2/L3 范围，不用猜测做承诺 |
| 4 | 隐私合规：学生心理/谈话/处分/资助/家庭数据出机 | 高 | 敏感集合与敏感字段默认排除；确需时显式授权 + 脱敏（复用 `demoMask`） |
| 5 | 双产品边界：班委端单班作用域未修复前暴露读工具 = 跨班违规 | 高 | 先修 `classScope`，再放 MCP |
| 6 | 维护风险：技能包复制口径 = 第二套 AI | 中（架构违规） | 技能包只放编排/提示词/契约，口径引用本仓单一来源 |
| 7 | 积分成本：多子智能体串行调用会放大消耗（模型有倍率） | 中 | 单域直派、跨域才串行；长任务用轻档模型；给出成本预期 |
| 8 | 平台变动：技能规范/专家能力可能迭代 | 中 | 技能包保持"薄"（编排可替换），数据与校验在本机 |

---

## 7. 分期与验收

### P0 平台实测（半天，登录桌面端）

1. 导入最小/完整两种 `SKILL.md`，验证必填字段口径差异与 10MB 限制；
2. `@` 3 个技能跑同一任务，观察是否分派、如何汇总；
3. 自然语言创建「专家」，看是否真调度技能、监控区是否出现"任务委派"；
4. 配一个 stdio MCP 样例（如文档 math-server），再试远程形态；
5. 让脚本写 `output/result.json` + docx，验证文件产物链路。

### P1 技能包 v0（1 天，L1 形态）

- 交付：`SKILL.md` + 3 角色卡 + 契约 + 样例数据 + 5 个演示案例（单域 2、跨域 1、无数据 1、写提案 1）。
- 验收：单域答对；跨域汇总完整；无数据如实说；写操作只出提案；敏感数据不出示例。

### P2 只读 MCP（3–5 人日，L2 形态）

- 前置：班委端班级作用域修复落地。
- 交付：上述 8 项文件 + 安全评审 + 边界文档。
- 验收：数字 100% 来自工具；跨班请求被拒；敏感集合不在工具清单；超时/取消可用；锁定态拒绝；默认关闭可回滚。

### P3 专家/A2A（可选，先实测）

- 只在 P0 第 3 项证明「专家确实调度技能」后才投入；A2A 作为长期形态观察。

---

## 8. 待你拍板（3 条）

1. **产品方向**：接受"外部平台只做编排 + 本机只读通道"，还是允许数据出机？（决定 L2 是否做）
2. **第一版范围**：L1 技能包（演示优先）还是直接冲 L2（可用优先）？
3. **敏感边界**：心理/谈话/处分/资助/家长联系是否永久排除在技能可读范围（建议是）？

> 确认后，本文件可转为 `docs/plans/active/` 下的执行计划，并按 AGENTS.md §11 走"定向测试 → verify → smoke → 双端回归"。
