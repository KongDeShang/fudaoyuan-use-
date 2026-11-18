# AI 两缺陷修复计划（2026-11-03 · v6.1.0 已发布 · 2026-11-18 补漏收口）

- 状态：**已完成**——批 1/批 2 于 2026-11-03 执行、随 **v6.1.0（2026-11-04）** 发布；批 2 遗留的 AI 面板读侧缺口于 **2026-11-18** 补漏并收口（见 §五）
- 基线：执行时 v6.0.0 → 发布基线 v6.1.0，`master`
- 来源：用户实测反馈两条：①「AI 很傻，感觉模型压根没用起来，全是规则引擎在回答」；②「班干部的 AI 助手会答到辅导员端的数据」
- 取证结论（2026-11-03，代码级）：
  - ① 直接成因是 **批 1 回归**：`modelCalls.js:30` 的 `HUMAN_PRIMARY_TIERS = ['plus', 'strong']` 漏了 `smart`——智能档机器上模型润色文本永远当不了正文（详见 §1）；
  - ② **架构级缺口**：班委端 AI 全链路（路由 `findClass` / 规则引擎 / 工具层 / 模型查询）零处感知单班作用域，跨班数据一旦存在即被跨班作答（详见 §2）。
- 约束：修复走既有护栏与回归体系；班委作用域用 `productContext.singleClass` 能力表达，**不在业务页散写产品判断**（AGENTS.md §3）；每批独立提交。

---

# 第一部分：批次 1——正文白名单补 `smart`（一行修复，我的回归）

## 1.1 现状与证据

- `src/renderer/src/ai/session/modelCalls.js:30`：`const HUMAN_PRIMARY_TIERS = ['plus', 'strong']`；
- 消费点：`narrateMessage.js:90`——`humanPrimaryTier(tierId)` 为真时，模型润色文本才替换正文（`msg.shown`），原文收进「看具体数字」；
- 批 1 加 `smart` 档时改了 `agentAutoTier` / `TIER_STEPS` / `temperatureByMode`，**漏改此白名单**——智能档（30B）机器的模型文本永远停在附块，正文恒为规则模板行，正是用户「全是规则引擎在回答」的直接观感。

## 1.2 修法

- `HUMAN_PRIMARY_TIERS` 补 `'smart'`（一行）；
- 顺带核查同文件 `HUMAN_PRIMARY_TIERS` 的其他引用（`casual` 路径的档位说明注释提到「与 HUMAN_PRIMARY_TIERS 同口径」——注释同步更新，不另写第二份名单）。

## 1.3 兼容性与回滚

- 纯白名单扩展：plus/strong 行为不变；smart 档从此享受与 8B 相同的正文替换策略（与批 1 的设计意图一致，本就是漏改）；
- 回滚 = 删一个字符串；无数据、无协议影响。

## 1.4 验收

- 单测：`humanPrimaryTier('smart') === true`（钉住，防再漏）；
- 叙述层替换逻辑回归（`narrateMessage` 相关既有用例）；
- `npm run verify` + AI 门禁。

## 1.5 遗留：用户机器上「模型是否真的就绪」——已由用户截图结案（2026-11-03）

用户提供了班委端「本地模型」页截图（OCR 提取）：**模型就绪 · GPU 加速已启用（37 层移入显存）· 当前档位 8B（strong）· 试玩区回答质量高**。结论：

- 模型**活着且工作正常**，「模型没起来」的假设排除；
- 该机器是 8B——8B 本就在 `HUMAN_PRIMARY_TIERS` 名单里，故批 1（补 smart）**不是**该用户体感问题的成因；「全是规则引擎在回答」的体感来自架构本身（润色只是附块、主问答流不让模型当作者），解药是**模型主笔计划**（`2026-11-03-ai-model-author-plan.md`）；
- 新数据点：该机模型启动准备时间 **92 秒**——主笔计划的未就绪期行为已据此补充（见主笔计划 §1.4 第 5 条）；
- 批 1 仍要修（smart 机器的同类问题），但定位改为「回归修复」，不再是该用户体感的主因。

---

# 第二部分：批次 2——班委端 AI 班级作用域（架构缺口，跨班红线）

## 2.1 现状与证据

- 班委端 UI 已锁单班：`Students.vue:477` 的 `scopedStudents` 以 `workspaceClass` 过滤 `store.students`，搜索/统计/导出同作用域（5.4.0 已落地）；
- **AI 全链路零过滤**：
  - `router.js` 的 `findClass` 扫全量 `store.students`，任何班级名都认；
  - `answerQuestion` 规则引擎、`utils/ai/query.js`、`ai-core/readTools.js`、`ai-core/modelQuery.js` 直查 `store[collection]`，无 classId/班级过滤；
  - `agentBridge` / `tryAgent` 传入的 `store` 与 `knownEntities`（全部学生名）同样未收窄；
- 后果：班委端库中只要存在跨班数据（历史导入、同步、下发记录），AI 即跨班作答——用户反馈「答到辅导员端的数据」吻合。违反 AGENTS.md §5（单班工作区是边界不是筛选器）与 §8（跨班查询禁止）。

## 2.2 修法：AI 数据层注入班级作用域

原则：**一次过滤、全局生效、不散写产品判断**。

1. 新增单一入口 `utils/ai/classScope.js`（或并入 `productContext` 的能力派生）：产出 `{ singleClass, boundClass }`——班委端恒为 `{ singleClass: true, boundClass: workspaceClass }`，辅导员端 `{ singleClass: false }`；`boundClass` 来源与 UI 的 `workspaceClass` 同一存储（`cadreWorkspace`），**不另建第二套口径**；
2. 规则引擎与查询原语（`query.js` / `answerBuilders` 的取数处）在 `singleClass` 时按 `boundClass` 过滤 `students` 与各业务集合的 `class` / `className` 字段——沿用 UI 的 `classKeyOf` 口径，避免「AI 一个班、页面一个班」的判定分叉；
3. 工具层（`readTools.js` 候选与执行）与 Agent 桥（`agentBridge` 的 `knownEntities` 与工具观察）同样收窄：名册/实体核对只认本班；
4. `modelQuery` 的 `buildQueryPrompt` 与执行层：班委端查询集合一律限定本班（提示词中明示或执行后按作用域过滤+自检，取「执行后过滤 + selfCheck 不变量」稳妥路线）；
5. 多轮上下文与长期记忆：班委端记忆抽取（`memoryExtract`）与上下文解析（`contextResolution`）不得写入/解析跨班实体。

**改动面预估**：新增 1 个小模块 + 约 6–8 个调用点接线；共享业务页面零改动；辅导员端行为不变（作用域恒为「不限」）。

## 2.3 兼容性与回滚

- 数据结构零改动：不动 schema、不动已存记录；过滤发生在查询层；
- 辅导员端：`singleClass=false` 分支等于现状，双端回归确认零差异；
- 班委端既有单班数据：过滤后结果与页面一致（本来就是单班），无可见变化；跨班存量数据**变得查不到**——这是修复目标本身，发布说明如实写「班委端 AI 自此只答本班」；
- 回滚：作用域入口一处开关（或该批整体 revert）；无数据迁移。

## 2.4 验收

- 单测：作用域过滤纯函数（单班时跨班学生/记录不可见）；`modelQuery` 提示词与结果在单班下不含跨班实体；`agentBridge` 的 `knownEntities` 只含本班；
- 回归：AI 325 单轮 + 180 多轮全绿（辅导员端路径不受影响）；班委 E2E 新增「问其他班级 → 明确拒绝/说只答本班」用例；
- 双端回归 + `npm run verify` + AI 门禁三脚本；
- 发布说明与 CHANGELOG 记录此修复（对班委用户是一次边界修正，必须明示）。

## 2.5 与 UX 计划的关系

本批与「最后一厘米」UX 计划（`2026-11-03-ux-last-centimeter-plan.md`）独立，优先级**高于** UX 计划全部条目（数据边界 > 体验收口）；建议执行顺序：缺陷批 1（一行）→ 缺陷批 2 → UX 六批。

---

# 第三部分：执行顺序

| 序 | 批次 | 内容 | 规模 |
|---|---|---|---|
| 1 | 缺陷批 1 | 白名单补 smart + 单测钉住 | S（半小时） |
| 2 | 缺陷批 2 | 班委 AI 班级作用域（入口 + 6–8 接线点 + 测试） | M（1–2 天） |
| 3 | UX 六批 | 按既有计划 | S 若干 |

# 第四部分：明确不做

- 不重做「规则优先 vs 模型优先」架构（那是既定产品设计，本次只修白名单遗漏与边界缺口）；
- 不清理班委端存量跨班数据（只屏蔽查询，不动用户数据——删数据需要用户确认，另议）；
- 用户机器模型未就绪的诊断/界面明示：待用户提供三读数后再决定是否立项（§1.5）。

# 第五部分：完成与遗留（待执行后填写）

## 批次 1（2026-11-03 执行，e528d1f5）

- `HUMAN_PRIMARY_TIERS` 补 `smart`；同口径补齐两处：`CASUAL_CHAT_TIERS`、`modelFallback` 的 casualEmpty 名单；
- **执行中扩大一处**：`modelAccess.MODEL_REQUIRES` 补 `smart: 'standard'`——缺 key 会被 `checkModelAccess` 默认放行，基础版也能下 17GB 智能档（批 1 同类回归，一并修复）；
- 钉测：`narrateWiring` 断言 `humanPrimaryTier('smart')===true`；`modelAccess` 断言三档要求表；verify 全绿。

## 批次 2（2026-11-03 执行）

**已完成**：

- 新模块 `ai-core/classScope.js`：`resolveClassScope`（班委端读 `settings.cadreWorkspace.name`，与 UI 的 workspaceClass 同源；辅导员端/未绑定班恒 null）、`buildScope`、`keepRecord`（class 字段严格等于绑定班含空串排除——与 `classKeyOf` 同口径；className 空值视为不特定班级保留；studentName 按本班名册，空姓名集体记录保留；无班级字段的记录不参与过滤）、`scopedStoreForAi`（读侧 Proxy + WeakMap 缓存，方法与 settings 透传）；
- 接线：`send.js`（analyzeRoles/routeQuestion/answerQuestion/runComplexAgent/runModelFallback/叙述层名册全部改用 aiStore）；`modelCalls.js` 五个模型函数（absorbIntoMemory/tryModelQuery/tryCasualChat/tryAgent/tryModelPlan）读侧走作用域 store——记忆抽取也不再记跨班实体；
- 测试：`tests/classScope.test.js`（12 用例，口径矩阵+代理透传+辅导员版 null）；`tests/aiCadreScope.test.js`（cadre 版 4 用例：本班照答/外班学生查无且无数据泄漏/外班班级不答/非班级数据完整）；辅导员回归（answer/eval/routeFastPath 等 146 用例）全绿。

**执行中的两个口径决策（已写进代码注释）**：

1. `class` 字段空串**排除**（未分班记录不进绑定班视图，与 Students.vue 的 classKeyOf 一致）；`className` 字段空串**保留**（课表类「不特定班级」的安排不误伤）——两个字段语义不同，分开处理；
2. 对「其他班级」提问的应答是规则层既有的「没有找到」/澄清话术，**不新造**「只答本班」提示——跨班数据不可见即正确行为；如需更明确的提示文案另立小批。

## 批次 2 补漏（2026-11-18 收口，master）

复查 v6.1.0 的发布代码时发现：问答链路已闭环，但 **AI 面板自己的三处非问答取数仍直读全量 store**——`AiChatPanel.vue` 的「今天值得关注」主动建议（`buildProactiveSuggestions(store, …)`）、智能推荐问法的数据可用性判断（`quickAsksFor(…, { store })`）、正文姓名链接索引（`buildNameIndex(store.studentNames, …)`）。班委端库里一旦有跨班存量数据（历史导入/同步/下发），建议卡会冒出外班学生，历史回答里的外班姓名也会被链成可点（点开即外班档案），问法推荐还会被外班记录撑出一条"点了必然查不到"的问法。

修法（复用批 2 的同一处作用域入口，不新增第二套口径）：

- 面板新增 `const aiStore = computed(() => scopedStoreForAi(store, resolveClassScope(store)))`；主动建议、问法数据依赖、姓名索引都改读 `aiStore.value`——辅导员端 `resolveClassScope` 恒为 null，代理原样返回原始 store，行为不变；
- `ai-core/studentRefs.js` 新增纯函数 `buildNameIndexFromRosters(students, alumni)`：与 store 的 `studentNameIndex` 同口径（学生在前、校友在后、同名先到先得、脏名字先 trim），名册由调用方按作用域给出；
- 测试：`tests/studentRefs.test.js`（+3 用例：先到先得/trim/单班作用域名册不含外班）、`tests/proactiveSuggest.test.js`（+2 用例：作用域建议只来自绑定班、辅导员端行为不变）、`tests/quickAsks.test.js`（+1 用例：外班记录不算"有数据"）、`tests/aiCadreScope.test.js`（+2 用例，cadre 构建下用真实 `resolveClassScope` 钉主动建议与姓名索引）、新增静态接线守卫 `tests/static/aiPanelClassScopeWiring.test.js`（防回退成直读全量 store）。

**遗留（明确不做）**：不动用户存量数据——面板不再**读**跨班数据，但不清理库里已有的跨班记录（删数据需用户确认，另议）；`contextStudent`（路由指向的学生）仍按 id/name 在原始 store 里查，班委端拿不到跨班学生的档案页入口，且问答取数已走作用域，不构成数据泄漏面。
