# edu-workbench 可复用 AI 资产盘点（TeleAgent 技能包前置调研）

- 仓库：`D:\edu-workbench`（辅导员工作平台 / 班干部工作平台，Vue 3 + Electron，本地优先、离线 AI）
- 版本基线：`package.json` v6.0.0；AI 架构计划见 `docs/plans/active/2026-11-02-ai-local-smart-plan.md`
- 调研方式：只读代码 + 文档（read/grep），未修改 `src/` 任何文件，未跑构建/发布命令
- 产出日期：2026-11-18
- 关联任务：共享任务 task-2（repo-inventory）

> 本文回答四个问题：**现有哪些工具可以直接复用？三个子智能体各用什么？主管怎么汇总校验？数据外部怎么读、哪条路不违规？**

---

## 0. 结论摘要（12 条）

1. **AI 已经分三层，外部复用必须落在核心层**：`src/renderer/src/ai-core/`（61 个 headless 纯逻辑模块，10 个已 TS 化）→ `src/renderer/src/utils/ai/`（兼容层/胶水，多数是 `export * from ai-core`）→ `src/renderer/src/ai/session/`（会话状态机）→ `components/ai/`（界面）。**不得另写第二套 AI**（AGENTS.md §8）。
2. **读工具只有 12 个**（`ai-core/readTools.js`），全部返回统一信封 `{ok, toolId, text, numbers[], entities[], meta}`，失败是 `{ok:false, error, hint}`；`runTool` **永不抛**，为 ReAct 设计。候选工具两级路由 `candidatesFor(q, {max:5, complex})`，复杂问题给全表。
3. **写工具 12 个**（`ai-core/writeTools.js`），全部「只提案不落库」：模型不能调写工具，只能被 `detectWriteIntent` 识别成提案 → `writeConfirm.proposeWrite` 确认卡 → `confirmWrite` → `writeOps.applyWrite` → 统一 mutation 服务（operationId/revision/审计）。其中 4 个额外标敏感（处分/资助/改学生档案/改课程设置）。
4. **三个子智能体的白名单可以直接从 12+12 里裁，但每个都有硬缺口**：①日历/行程缺「按日期区间取任务与日程」的读工具、缺任务更新/完成/改期与日程新增写工具；②学情缺「学生级明细/趋势/班级对比/预警状态」；③撰写缺「可调用的汇总聚合、制度检索、记录检索、导出」工具。
5. **主管的汇总/校验链路是现成的，且是项目最强资产**：`router`（意图/预算）→ `complexity`（是否复杂）→ `agentLoop`+`agentRunner`（ReAct 骨架三道刹车）→ `readTools`（工具层）→ `verifier`+`numberAssertions`+`answerGuard`（数字/单位/方向/实体四核对）→ `answerDraft.assembleAnswer`（text/plain/numbers 同源契约）→ `answerBuilders`（跨域聚合）→ `narrate`（占位符化撰写）→ `moduleExport`/`htmlReport`（导出物）。
6. **现成跨域聚合器可直接当主管的权威底稿**：`buildBrief`（时段多域简报）、`buildWorkSummary`（工作总结，8 维，数字与面板同源）、`buildSummary`（本月）、`buildOverview`（班级概况）；底层是 `utils/workSummary.collectWorkData`。`answer.js` 意图表 34 个域。
7. **结构化查询 DSL 是「数字由工具算」的现成实现**（`ai-core/modelQuery.js` + `schema.js`）：`count / groupCount / topN / sum / avg / trend / queryByStudent`，schema 白名单 + 敏感字段剔除 + 结果 `selfCheck` 结构不变量。学情分析应优先走它，而不是让模型对导出文本加总。
8. **数据实际在渲染层**：Pinia store（内存工作副本）↔ IndexedDB `edu-workbench-store` / objectStore `data`（键 `col:<集合>` + `_meta` + 旧 `blob`）↔ localStorage 降级副本 `edu-workbench:data`；照片独立库 `edu-workbench-photos`。userData 目录：`%APPDATA%\edu-workbench`（辅导员）/ `%APPDATA%\class-cadre-workbench`（班委），见 `src/shared/product-editions.json`。
9. **加密是分层的、默认关闭**：心理/谈话/处分/资助/家长联系 5 个集合可整集合静态加密（ADR-013，用户口令开启）；备份可另选 AES-256-GCM + PBKDF2（600k）加密；学生敏感字段（身份证/电话/宿舍/籍贯）在 schema 里标 `sensitive`，**不进模型可查询字段**。
10. **导出/备份能力成熟且都走用户主动操作**：完整备份 JSON（schemaVersion 9，39 集合 + 5 对象 + photos + localPreferences）、完整归档 ZIP（manifest v2 + backup.json + attachments/documents/photos/reports/exports/logs）、`.ewclass` 班级交接包（manifest + 30 个模块 JSON + 附件 sha256，主进程 ZIP）、班级花名册档案 ZIP（xlsx + 记录 sheet + 照片 + 说明）、模块 CSV（25 个模块）、Excel、报告 HTML、Word/Markdown、AI 会话 Markdown、诊断包（**无业务数据**，只有计数与脱敏日志）。
11. **目前外部进程没有读取入口**：全仓 0 处 `modelcontextprotocol`/MCP；`contextIsolation:true` + `sandbox:true` + preload 只暴露白名单 + 主进程 `assertTrusted` 只认 `file:`（打包）/dev origin，外部进程拿不到 store。唯一本地服务器是**班委局域网同步 HTTP**（`main/cadre/syncServer.js`，默认端口 41234，classId+token+撤销校验），协议是「同步操作」不是「查询」，不能直接当读 API 用。
12. **两条路判断**：A「导出文件给技能读」= 今天就能做、零 src 改造、非实时、需用户手动导出且敏感数据出机需授权；B「本地 MCP 实时读」= 可行但需新增主进程桥+渲染层数据桥+权限与班级作用域，成本中高，**且必须先落地班委端 AI 班级作用域修复**（`docs/plans/active/2026-11-03-ai-defect-fixes-plan.md` §2，当前未动工），否则把 `readTools` 直接暴露给外部即构成跨班违规。另有一个**产品级决策冲突**：项目路线是「本地封顶、云端后置」，把主管/子智能体编排交给 TeleAgent（外部平台）意味着外部模型参与，需用户明确拍板（见 §8）。

---

## 1. 架构分层与复用边界

| 层 | 位置 | 职责 | 能否被外部技能直接复用 |
|---|---|---|---|
| 纯核心 | `src/renderer/src/ai-core/` | 工具注册表、ReAct 循环、路由、复杂度、schema、查询 DSL、核对器、聚合构建器、导出/报告、叙述、进度、trace | **能**（纯函数、无 Vue/Electron 依赖，README 明确 61 模块边界） |
| 兼容层 | `src/renderer/src/utils/ai/` | 多数文件是 `export * from '../../ai-core/xxx'`；少数是带状态/依赖注入的胶水（`agentRunner`、`agentBridge`、`writeConfirm`、`planning`、`narrate`、`rag`、`latencyBudget`） | 能，但注意 imported 依赖（llmClient、Vue ref） |
| 会话层 | `src/renderer/src/ai/session/` | `send.js` 一轮管线、`modelCalls` 模型调用、`persistence` 会话、`narrateMessage`、`writes` 确认队列 | 不建议外部直接复用（绑定 store/UI 生命周期） |
| 界面层 | `src/renderer/src/components/ai/` | `AiChatPanel.vue`（整页+抽屉共用）、`AiMessageList.vue`、`AgentTracePanel.vue`、`AiEvidencePanel.vue` | 仅作交互参考 |

**复用原则（AGENTS.md §8 + §2）**：外部技能应当**复用 `ai-core` 的注册表与校验链**，自己只做「编排 + 提示词 + 渠道适配」，不得复制工具表/统计口径到技能包维护第二份。

---

## 2. 读工具全清单（`ai-core/readTools.js`，共 12 个）

统一返回信封（`ai-core/toolResult.js`）：

```text
成功 { ok:true, toolId, text, numbers:[{value,unit,raw,label}], entities:[名字], meta }
失败 { ok:false, toolId, error, hint }        // hint 给模型「下一步」，不是给用户的报错
观察序列化 toObservation() 后截断到 500 字（截断会写明原长）；数字/实体同一次计算带出
```

### 2.1 学生 / 课程成绩

| id | label | 入参 | 返回要点 | 数据集合与口径来源 |
|---|---|---|---|---|
| `student.lookup` | 查学生 | `name`（必填） | text「姓名：班级，性别，状态」；entities=[姓名,班级]；meta.id；查不到 fail+hint | `store.students`，按完整姓名精确匹配 |
| `class.score` | 班级成绩 | `className`（必填） | text+numbers：参与统计科次 / 平均得分率% / 及格率% / 不及格科次 | `students`（按 class 取姓名集合）+ `scores`（按 `studentName` 关联）；**每生每科取最新一条**再 `aggregateRates`（`utils/scoreStats`） |
| `course.summary` | 课程概览 | `course`（必填，名或代码） | numbers：学分 / 平均分 / 及格率 / 不及格人数 / 待补分人数 | `courses`+`scores`+`students` 经 `utils/courseIndex` 的 `buildCourseWorkspace/Rows/Detail` |
| `course.student` | 学生课程成绩 | `studentName` + `course`（均必填） | text+numbers：总评/平时/期末；未出成绩如实说 | 同上；按 `courseIndex` 课程行找学生行 |
| `course.credits` | 课程学分汇总 | `className?`、`term?`（className 不填=全部班级；term 不填=当前学期 `settings.semesterLabel`） | numbers：课程数门 / 总学分 | `courses`（status=active）+ `settings.semesterLabel` |

### 2.2 考勤 / 谈话 / 预警

| id | label | 入参 | 返回要点 | 数据集合与口径来源 |
|---|---|---|---|---|
| `class.attendance` | 班级考勤 | `className`（必填） | text+numbers：异常总人次 + 按类型（缺勤/迟到/请假）分项 | `students`（取 id 集合）+ `attendance`（按 `studentId` 关联）；类型判定 `utils/attendanceFields.attType` |
| `class.talks` | 班级谈话 | `className`（必填） | numbers：总数 / 本月 / 待回访 / 逾期回访 / 涉及学生数 | `students`（姓名集合）+ `talks`（按 `studentName` 关联）；`utils/talksStats.talkStats` |
| `alert.scan` | 预警扫描 | `className?`（缺省=全校） | numbers：预警总数 + 按 severity 分项；entities 含前 3 名学生 | `ai-core/alertRules.scanAlerts(store)`（`DEFAULT_RULES` 19 条 + `RULE_COMBOS` 4 条组合规则，覆盖心理/学业预警/绩点/不及格/考勤/谈话/处分/安全/活动/就业等）；按班级名过滤 |

### 2.3 任务 / 课表

| id | label | 入参 | 返回要点 | 数据集合与口径来源 |
|---|---|---|---|---|
| `task.summary` | 任务总览 | **无参** | numbers：总数/待办/进行中/已完成/完成率/逾期/高优先级逾期 | `store.tasks`；`utils/taskStats.taskOverview`（逾期口径 = `isTaskOverdue`，与任务页一致） |
| `timetable.day` | 当天课表 | `className?`、`day?`(1~7)、`part?`(morning/afternoon/evening)、`term?` | lessons 文本（节次/课程/地点/教师/学分）；numbers：节次数 | `store.timetable`；`utils/timetableQuery` 的 `resolveTimetableContext/dayLessons`（含单双周/周次区间匹配） |
| `timetable.course` | 课程地点 | `course`（必填）、`className?`、`term?` | 多班/多时段分组文本；entities=班级名 | `timetable`；`courseLessons` |
| `timetable.credits` | 课表学分 | `className?`、`term?` | numbers：总学分 / 课程数；冲突未计入会写明 | `timetable`；`courseCredits` |

**读工具只暴露的 store 切面**（`ToolStore` typedef）：`students / courses / scores / attendance / talks / tasks / timetable / settings / classList`。工具内部不自己算平均分、不自己判缺勤——全部转调既有统计函数，防止第二套口径。

**注意两个关联键差异**：`scores / talks / honor / discipline / finance / leave / stay / pcontact / focus` 等记录按 **`studentName`** 关联；`attendance` 按 **`studentId`** 关联。写工具与 `class.*` 读工具已按此实现，新工具必须沿用。

---

## 3. 写工具清单（`ai-core/writeTools.js`，共 12 个）

铁律：**只写登记过的工具、字段白名单、参数提不出就如实说**（文件头三条）。执行链：`detectWriteIntent`（规则提取，不依赖模型）→ `proposeWrite`（`writeConfirm.js`，入队+确认卡）→ 用户点确认 → `confirmWrite`（**重新** `validateWrite`）→ `writeOps.applyWrite` → 统一 mutation（operationId/revision/审计；`applyWrite` 只交补丁/新记录）。

| id | 标题 | 集合 | 必填字段 | 是否需确认 |
|---|---|---|---|---|
| `createTalk` | 新建谈话记录 | `talks` | studentName, content | **必须**（全部写工具都走确认卡） |
| `createTask` | 新建待办任务 | `tasks` | title | 必须 |
| `createAttendance` | 记录考勤 | `attendance` | studentName, type, date | 必须 |
| `updateStudentField` | 修改学生档案 | `students` | studentName（+field/value 或 dorm） | 必须 + **敏感**（额外风险提示） |
| `updateCourseSetting` | 修改课程设置 | `courses` | courseName | 必须 + **敏感** |
| `createHonor` | 记录荣誉奖励 | `honor` | studentName, title | 必须 |
| `createDiscipline` | 记录处分 | `discipline` | studentName, type | 必须 + **敏感** |
| `createFinance` | 记录资助帮扶 | `finance` | studentName, level | 必须 + **敏感** |
| `createLeave` | 记录假期动向 | `leave` | studentName, status | 必须 |
| `createStay` | 记录校外住宿 | `stay` | studentName, address | 必须 |
| `createPcontact` | 记录家长联系 | `pcontact` | studentName, content | 必须 |
| `createFocus` | 记录重点关注 | `focus` | studentName, level（L1/L2/L3） | 必须 |

补充事实：
- 敏感集合（`SENSITIVE_TOOLS`，额外的 「敏感记录，确认前请核对」）：`createDiscipline / createFinance / updateStudentField / updateCourseSetting`。
- 确认队列是模块级 `pendingWrites` ref；提案 id 用 `uid('w')`（跨重启唯一，防旧卡片错位）。回滚只认日志 `origin=ai-write` 且有 `undo` 的条目。
- **写工具不在 `READ_TOOLS` 里，也不进 ReAct 循环**：模型只能「提议写」，不能直接调。这是 §8「AI 写入先生成待确认变更」的实现。
- **缺失的写能力**（对三个子智能体都有影响）：`updateTask`（改期/状态/优先级）、`completeTask`、`deleteTask`、`createNode`（新增日程）、`updateNode`、`createWorkSummary`（保存撰写成果）。`workSummaries` 集合目前只有 UI 写入，AI 无写入工具。

---

## 4. 三个子智能体的工具白名单建议 + 缺口

> 原则：白名单只放**该领域够用且最小**的工具；跨领域一律交主管调度；写工具只保留「提案 → 确认」链路，不授予直写。

### 4.1 子智能体 A：任务/行程/日历安排

| 类别 | 现有工具 | 用途 |
|---|---|---|
| 读 | `task.summary` | 任务总量/状态/逾期总览 |
| 读 | `timetable.day` | 某天课表（按星期 + 上午/下午/晚上，含单双周） |
| 读 | `timetable.course` / `timetable.credits` | 课程地点/学分辅助排期 |
| 读 | `student.lookup` | 任务涉及人确认 |
| 写（提案） | `createTask` | 新建待办（AI 自动带 source='AI 助手'、status='todo'） |

**缺口（核实结论：确实缺，且是最大的一块）**：
1. **没有按日期区间聚合的读工具**：`task.summary` 无参数、只给全库总览；`timetable.*` 以「星期几」为轴，不映射到具体日期/周次区间（内部 `weekOfDate`/`weekMatches` 已有能力，但没暴露成「某日期区间有什么课」）。
2. **完全没有「日程」`store.node` 的读工具**：`node`（日程名称/分类/开始结束日期/备注）已登记在 schema（`ai-core/schema.js` 的 `UNREGISTERED_FIELDS.node`），页面侧也有 `utils/scheduleNode.js`（`nodeStart/nodeEnd/nodeWithinRange/nodeState`）与 `utils/calendarGrid.monthCells(nodes, tasks)`、`utils/taskAgenda.taskAgenda()`（选中日/未来 7 天/更远/未排期四桶），但**一个都没注册成读工具**。
3. **缺「今天/未来 N 天要办什么」的组合工具**：现有能力分散在 `taskStats.memoOnDay`（截止日→今天的悬挂规则）与 `taskAgenda`，未合成单一工具。
4. **写侧缺任务生命周期工具**：无改期、改优先级、标记完成、删除；无日程新增/修改。
5. 无冲突/时间重叠检测（日程区间 × 课表 × 任务截止日）。

**建议新增工具（基于现有函数包装，禁止重算）**：
- `task.list`（status/priority/dueFrom/dueTo/overdue 过滤）→ 包装 `isTaskOverdue` + `memoOnDay`
- `task.today` / `task.upcoming`（N 天）→ `taskAgenda` + `memoOnDay`
- `node.byRange`（日程按区间）→ `scheduleNode.nodeStart/nodeEnd/nodeWithinRange`
- `calendar.month`（月视图 42 格事件）→ `calendarGrid.monthCells`
- `schedule.todaySummary`（今日课程+日程+到期任务）→ 组合 `timetableQuery.dayLessons` + `nodeWithinRange` + `memoOnDay`
- 写：`updateTask` / `createNode`（仍走确认卡）

### 4.2 子智能体 B：班级学情分析

| 类别 | 现有工具 | 用途 |
|---|---|---|
| 读 | `class.score` | 班级成绩概览（平均得分率/及格率/不及格科次） |
| 读 | `course.summary` / `course.student` / `course.credits` | 课程维度/学生课程明细/学分 |
| 读 | `class.attendance` | 考勤异常汇总 |
| 读 | `class.talks` | 谈话/回访汇总 |
| 读 | `alert.scan` | 规则预警（含心理一级、学业预警、绩点、不及格、考勤、谈话间隔等 19 条规则 + 4 条组合规则） |
| 读 | `student.lookup` | 学生基本信息 |
| 读 | `task.summary`（辅助） | 与学情无直接关系，可选 |

**缺口**：
1. **无学生级明细工具**：`student.lookup` 只给班级/性别/状态；「张伟挂了哪几科、绩点多少、什么时候缺勤」没有工具（规则层有 `answerBuilders.buildStudentRecordsAnswer/buildStudentInfoAnswer`，但没注册进 READ_TOOLS）。`buildStudentRecordsAnswer` 是现成实现。
2. **无趋势/对比工具**：跨学期趋势（`utils/semesterTrend.js`）、班级对比、排名/分组（`modelQuery` 的 `trend/topN/groupCount` 可覆盖，但要以工具形式暴露）。
3. **无学业预警状态工具**：`warnhelp` 集合（预警中/已帮扶/已解除、红黄级别）只在 `schema.METRICS.warnhelpByStatus` 与规则告警里间接出现；`alert.scan` 只给规则告警，不是预警台账。
4. **无综合测评/就业/心理/重点关注读数**：`zongce`、`graduate`、`psych`、`focus` 有集合与统计（`utils/zongceRank.js`、`graduateStats.js`、`psych.js`）但无 AI 工具；心理/谈话/处分/资助/家长联系属敏感集合，**应默认排除**（见 §7）。
5. **考勤只有异常计数，没有分母**：「缺勤率/出勤率」口径在 `schema.METRICS.attendanceAvgAbsence` 里明确写「不叫出勤率，因为写入方只登记异常」——工具不得自造出勤率。
6. **无指标目录工具**：`schema.METRICS`（平均得分率/及格率/优秀率/不及格/绩点/心理高危/缺勤占比/谈话/任务/重点/预警/告警/就业率…）是现成「口径唯一真相」，但模型看不到清单。

**建议新增工具**：`student.records`（包装 `buildStudentRecordsAnswer`）、`class.warnhelp`（`warnhelpByStatus` 口径）、`class.failing`（不及格学生/科目名单，来自 `scores` 每生每科最新）、`class.attendanceDetail`（区间内异常明细）、`class.compare`（辅导员端多班；班委端禁止）、`score.trend`（`semesterTrend`）、`metrics.catalog`（`schema.METRICS`）、`query.run`（`modelQuery` 的受控 DSL：count/groupCount/topN/sum/avg/trend/queryByStudent）。

### 4.3 子智能体 C：文本撰写

| 类别 | 现有能力（注意：不是 READ_TOOLS） | 用途 |
|---|---|---|
| 汇总 | `answerBuilders.buildBrief / buildWorkSummary / buildSummary / buildOverview` | 时段多域简报 / 工作总结 / 本月总结 / 班级概况 |
| 聚合 | `utils/workSummary.collectWorkData`（8 维：考勤/谈话/奖惩/班会/心理/资助/预警/宿舍） | 撰写的事实底稿 |
| 撰写 | `utils/workSummary.composeNarrativeVersion`（薄封装叙述层，模型撰写版与模板并列展示） | 现有「本地模型撰写版」 |
| 叙述 | `utils/ai/narrate.js`：`anonymizeNames/restoreNames/applyPlaceholders/narrateConclusion/narrateConclusionStream/outputCharBudget` | 占位符化 + 数字/实体守卫的生成 |
| 制度 | `utils/ai/policyLibrary.js` + `utils/ai/policy.js`（`buildPolicyLibraryAnswer`） | 制度/政策问答与出处 |
| 检索 | `utils/ai/rag.js`（`retrieveRelevant/buildRagContext/guardRagNumbers/guardRagClaims`） | 记录检索兜底（含数字/主张守卫） |
| 导出 | `ai-core/moduleExport.js`（25 模块 CSV）、`ai-core/htmlReport.js`（HTML 报告）、`report:exportDoc`（docx/md） | 成稿导出 |
| AI 意图 | `answer.js` 的 `worksummary` / `brief` / `summary` / `moduleexport` / `datahealth` 意图 | 现有规则入口 |

**缺口**：
1. **没有可调用的「汇总」工具**：撰写子智能体拿不到 `buildWorkSummary`/`collectWorkData` 的结构化结果（它们只在 `answerQuestion` 内部用）。需要 `summary.collect(range)` 工具返回 8 维数字 + 口径说明。
2. **没有检索工具**：`rag.retrieveRelevant`、`policyLibrary` 不是 READ_TOOLS，撰写时无法按主题取素材。
3. **没有成稿落库/导出工具**：`workSummaries` 集合无 AI 写工具；`moduleExport`/`htmlReport` 只能由规则层在回答里生成卡片，外部技能拿不到结构化导出 API。
4. **没有「写作规范/风格」工具**：`persona.ts`/`styleGuard.js`/`narrateValidators.ts`/`expressionDensity.js` 是提示词与校验层，可复用但要由技能包显式引入（不允许复制）。
5. 字数/结构/格式（通知、总结、汇报、倡议书）无现成模板注册表；`utils/workSummary.summaryToMarkdown/summaryToText` 可用于工作总结格式。

**建议新增工具**：`summary.collect`（`collectWorkData` 包装，只返回数字与口径）、`policy.search`（制度库检索）、`records.search`（RAG 检索，带 `sources`）、`module.exportCsv`（`buildModuleCsv`）、`report.buildHtml`（`buildHtmlReport`）、`workSummary.save`（写 `workSummaries`，需确认卡）。

### 4.4 主管智能体（汇总编排）

主管**不需要新增业务工具**，需要的是「把子智能体当成工具」：

| 主管能力 | 复用 |
|---|---|
| 判定走哪条路/要不要拆 | `ai-core/router.routeQuestion`（8 条路由 + 预算 + 安全拒绝 + 澄清）、`ai-core/complexity.detectComplexity` |
| 编排循环 | `ai-core/agentLoop.runAgentLoop`（JSON 单步契约、重复动作刹车、观察预算、失败即 Observation）、`utils/ai/agentRunner`（`TIER_STEPS`：plus 5 / strong 8 / smart 8 步；观察预算 2000/6000/8000；`withDeadline` 墙钟超时；可恢复失败重规划 1 次） |
| 子智能体结果信封 | `ai-core/toolResult`（统一 ok/fail + numbers + entities + text 截断），子智能体结果必须转成同一信封才能进核对器 |
| 汇总校验 | `ai-core/verifier.buildAuthority/verifyNarration` + `ai-core/numberAssertions` + `ai-core/answerGuard.guardNarration`（policy.unknownNumber 可选 rollback/suspect）+ `utils/ai/agentBridge.reconcileWithRuleAnswer` |
| 汇总答案装配 | `ai-core/answerDraft.assembleAnswer`（text/plain/numbers/refs/cards/steps 同源，narratable 闸门） |
| 事实底稿 | `answerBuilders` 的 `buildBrief/buildWorkSummary/buildSummary/buildOverview` + `schema.METRICS` |
| 最终输出 | `narrate`（占位符化撰写）、`moduleExport`（CSV）、`htmlReport`（报告）、`progress` + `agentTrace`（过程展示） |

### 4.5 缺口总表（按优先级）

| 优先级 | 缺口 | 建议工具 id | 包装的现有实现 | 数据集合 |
|---|---|---|---|---|
| P0 | 班委端 AI 无班级作用域（跨班红线） | （前置修复，不是工具） | `docs/plans/active/2026-11-03-ai-defect-fixes-plan.md` §2 的 `classScope` 方案 | 全部 |
| P0 | 日期区间任务/日程读 | `task.list` / `task.today` / `node.byRange` | `taskStats`、`taskAgenda`、`scheduleNode`、`calendarGrid` | tasks, node, timetable |
| P0 | 学生级明细 | `student.records` | `answerBuilders.buildStudentRecordsAnswer/buildStudentInfoAnswer` | students + 各记录域 |
| P1 | 学业预警台账 | `class.warnhelp` | `schema.METRICS.warnhelpByStatus` | warnhelp |
| P1 | 不及格明细 | `class.failing` | `scoreStats`（每生每科最新） | scores, courses |
| P1 | 汇总素材 | `summary.collect` | `workSummary.collectWorkData` | 8 域集合 |
| P1 | 制度/记录检索 | `policy.search` / `records.search` | `policyLibrary`、`rag.retrieveRelevant` | policy, 各记录域 |
| P1 | 任务/日程写 | `updateTask` / `createNode` | `writeTools` + `writeConfirm` | tasks, node |
| P2 | 趋势/对比/排名 | `query.run`（modelQuery DSL） | `ai-core/modelQuery` | 全 schema 集合 |
| P2 | 指标目录 | `metrics.catalog` | `schema.METRICS` | 派生 |
| P2 | 导出/报告 | `module.exportCsv` / `report.buildHtml` | `moduleExport`、`htmlReport` | 全集合 |
| P2 | 进度文案覆盖 | 扩展 `progress.js` 的 `TOOL_LABELS/TOOL_START/TOOL_DONE` | 现只覆盖 6 个工具，`course.*`/`timetable.*` 会显示「正在调用工具」 | — |

---

## 5. 汇总/校验链路：主管可直接复用的模块（逐个「复用点 + 为什么」）

| 模块（相对路径） | 关键接口 | 主管汇总复用点 | 为什么能直接复用 |
|---|---|---|---|
| `ai-core/router.js` | `routeQuestion`, `ROUTES`, `BUDGETS` | ① 先判问题属于哪类（answer/clarify/rule-query/rag/pra/write/fallback）；② 生成「缺什么关键信息」；③ 安全请求拒绝；④ 给一轮总预算 | 纯规则、快（300ms 级）、不产生业务数字；安全边界（`SECURITY_RE`）与澄清策略已经过评测；主管在调用任何模型前先过它，可避免把「跨班/越权/编造」请求带进编排 |
| `ai-core/complexity.ts` | `detectComplexity`, `countConditions` | 判断是否需要拆给多个子智能体（比较/趋势/跨域/≥3 条件） | 纯函数可复算，命中理由可解释（review 时说清「为什么想了这么久」） |
| `ai-core/agentLoop.js` | `buildAgentStepPrompt`, `parseAgentStep`, `runAgentLoop` | 主管的编排循环骨架；子智能体作为「工具」注册进 `candidates` | 单步 JSON 契约明确；三道刹车（步数上限/同参重复/观察预算）专为小模型防绕圈；失败是 Observation 可让模型换路；观察只读不改写（防伪造事实） |
| `utils/ai/agentRunner.js` | `TIER_STEPS`, `observationBudgetFor`, `withDeadline`, `runAgent` | 按模型档位给步数/观察预算；单步+整轮超时；可恢复失败重规划一次 | 数字算过账（中文≈1.5 字/token），失败返回具名 reason 不抛；`AGENT_MODE='structured'` 保证指令不被叙述系统提示压住 |
| `ai-core/readTools.js` | `READ_TOOLS`, `findTool`, `candidatesFor`, `runTool` | 主管/子智能体的工具注册与两级路由；外部 MCP 暴露的**唯一**工具来源 | 工具只翻译参数、不重算口径；`runTool` 永不抛；`complex:true` 一次给全表支撑跨域比较 |
| `ai-core/modelQuery.js` + `schema.js` | `validateQuery/parseQuery/runModelQuery/selfCheck`、`COLLECTIONS/METRICS/sensitive` | 学情类数字查询的 DSL；主管汇总多个子结果时可再用它复核/补查 | 模型输出当不可信输入：集合/操作/字段过 schema 白名单、敏感字段拒绝、结果结构不变量自检；数字全部本机算 |
| `utils/ai/planning.js` | `buildPlanPrompt/parsePlan/reconcileEntities/validatePlan/executePlan` | 需要「一次给出多查+写」计划时（查询链 + 写提案） | 实体对账（模型写的学生名必须与档案一致，用真名替换）；每条都过算法层；失败回退规则层 |
| `ai-core/answer.js` + `answerBuilders.js` | `answerQuestion(question, store, opts)`、34 个意图构建器、`buildBrief/buildWorkSummary/buildSummary/buildOverview` | 主管的确定性事实底稿（跨域聚合、时段口径、与页面同源） | 输出契约 `text/plain/numbers` 同源，数字白名单由构造保证；空数据如实说；与各页面共用 `scoreStats/taskStats/alertRules` 口径 |
| `ai-core/answerDraft.js` | `assembleAnswer`, `pickSuggest`, `maskName` | 主管把多子智能体结论拼成一条答案时的装配口 | `narratable`/`containsNames` 闸门、`numbers=extractNumbers(plain)`、`cards/steps/refs` 一次成型，不会出现「图上与字里两个数」 |
| `ai-core/verifier.js` + `numberAssertions.ts` + `answerGuard.js` | `buildAuthority`, `verifyNarration`, `extractAssertions`, `directionIn`, `guardNarration` | 主管汇总后的最终核对：①新数字（unknown-number）②单位错（unit-mismatch）③方向反（direction-conflict）④编造实体（entity-violation）⑤不变量（invariant） | 权威底稿来自子智能体工具观察原文；`unknownNumber` 策略可配（叙述路径 rollback，Agent 路径 suspect）；问题分类清晰，处置与核对分离 |
| `utils/ai/agentBridge.js` | `runAgentAnswer`, `reconcileWithRuleAnswer`, `buildReflectPrompt` | ① Agent 答案 vs 工具观察原文核对；② 对账不过时用工具观察原文兜底；③ 主管答案 vs 规则答案的**第二份底稿**核对（明确「以规则答案为准」） | 这是「模型只负责想、算法对结果负责」的落地；回滚不是「没有答案」，而是把工具事实交出去；反思只喂问题+事实，不灌整段对话 |
| `utils/ai/narrate.js` | `buildNarratePrompt`, `anonymizeNames/restoreNames`, `applyPlaceholders`, `narrateConclusion(Stream)`, `isNarrationEnabled`, `outputCharBudget` | 主管最终成文（基于事实撰写，不是复述）；含姓名的结论先占位符化，真名不进 prompt | 数字/姓名守卫 + 占位符回填把「可能写错」变成「不可能写错」；失败有具名原因并回退；长答案有 `outputCharBudget` 防截断 |
| `ai-core/answerShape.js` + `answerLayout.js` | `renderShape`, `cardRowCount`, `bubbleBars`, `displayText`, `displayLines` | 汇总答案的结构化卡片（bars/trend）与上屏排版 | 卡片与正文是同一批数字的两种摆法；报告页/气泡共用同一形状，避免反解 |
| `ai-core/htmlReport.js` | `buildHtmlReport({title,authority,cards,refs,time,question,shapeMode,demoNames})` | 主管产出的最终报告（HTML，可归档/发送） | 自包含 HTML（离线、无外部资源）；演示模式可打码；卡片形状不认识会明说而不是静默少一块 |
| `ai-core/moduleExport.js` | `MODULE_EXPORT_SPECS`（25 模块）、`buildModuleCsv`, `buildModuleExport`, `expandCsvCard` | 主管/撰写子智能体的数据导出通道（CSV，带学生标识列） | 字段以 `schema.editorFields` 为唯一来源；只读 store；CSV 按 RFC4180 转义；卡片刻意不存 CSV 正文（防备份膨胀），报告打开时现生成 |
| `ai-core/progress.js` | `progressFromEvent` | 编排过程进度（工具 id → 人话步骤），不保留 observation 正文 | 隐私（不带学生正文）；事件契约与 `agentLoop.onEvent` 一致 |
| `ai-core/agentTrace.ts` | `formatAgentTrace`, `traceForAnswer`, `TRACE_STEP_MS`, `TraceStep` | 证据面板：想→调→看的过程展示 | transcript 与规则层「真实足迹」同构；超长丢最早、保留最后动作；英文 toolId 说人话 |
| `utils/ai/latencyBudget.js` | `createTurnBudget(route, budget)` | 主管一轮的总时间预算（模型多步共享），区分超时与失败 | 超时会取消在途生成并保留部分结果；与 `withDeadline` 分工明确 |
| `ai-core/aiTelemetry.js` | `beginAiTurn().finish({route,engine,outcome,...})` | 主管/子智能体埋点（路由、引擎、失败原因、是否取消、部分结果） | 统一字段，评测与诊断可读 |
| `utils/workSummary.js` | `collectWorkData(range)`（8 维）、`buildSummary(data,mode)`、`summaryToMarkdown/Text`、`composeNarrativeVersion` | 撰写子智能体/主管的事实底稿与成稿 | 纯函数、口径引用各域唯一判定（psych/warnhelp/scoreStats），与面板同源 |
| `ai/session/persistence.js` | `persistConversation`, `exportConversation`（Markdown） | 主管会话落盘/导出（现有会话导出格式） | 会话是 backup 集合之一；导出为 Markdown（非机器可读，外部技能要用需另定 JSON 契约） |

**汇总的最短合规链路（建议）**：

```text
主管：router.routeQuestion（分类/预算）
   → complexity.detectComplexity（是否拆）
   → agentLoop.runAgentLoop（把三个子智能体当工具，tools=子智能体信封）
       → 每个子智能体内部仍走 READ_TOOLS（只读、数字来自工具）
   → buildAuthority(所有子智能体 observation) + guardNarration(unknownNumber='suspect')
   → 若合不拢：reconcileWithRuleAnswer（以规则答案为准）或回退工具观察原文
   → assembleAnswer（text/plain/numbers/refs/cards 同源）
   → narrate（占位符化撰写；失败保留权威文本）
   → moduleExport / buildHtmlReport（导出物）
   → progress + agentTrace（过程可见）
```

---

## 6. 数据可达性

### 6.1 数据实际存在哪里

| 数据 | 位置 | 说明 |
|---|---|---|
| 业务数据（运行时） | 渲染层 Pinia store（`stores/appStore.js`） | 页面/AI 的读写都在这一层；写必须经 mutation 服务（`stores/mutation.js`） |
| 业务数据（持久化） | IndexedDB `edu-workbench-store`，database 的 objectStore `data` | 键 `col:<part>`（每个集合一份）、`_meta`（version/savedAt/parts）、旧 `blob`（整库快照，回滚用）；`stores/persistence/idb.js` |
| 降级副本 | localStorage 键 `edu-workbench:data`（上限 4MB，60s 节流） | IDB 坏时兜底；装载时与 IDB 取较新（`_savedAt`） |
| 照片 | IndexedDB `edu-workbench-photos` / objectStore `photos` / 键 `wb:photos`（`utils/photoDb.js`）；localStorage `wb:photos` 为旧版兜底 | 学生照片 256×256 JPEG dataURL，备份时经 `exportPhotoBucket()` 进备份 payload |
| 附件/材料二进制 | userData 下 `attachments/ documents/ comp-files/ policy-files/ photos/ reports/ exports/ logs/`（完整归档 `ARCHIVE_DIRS`） | 元数据在 `store.attachments`；主进程 `attachmentsIpc.js` |
| 静态加密 | `store.cryptoVault`（口令包裹的 DEK 信封，AES-GCM）；敏感集合落盘为 `{__eduEnc}` 信封 | ADR-013；默认关闭；加密时启动需口令解锁，锁定态返回 `{locked:true}` 且不返敏感明文 |
| userData 根目录 | `app.getPath('appData') + userDataName`：辅导员 `edu-workbench` / 班委 `class-cadre-workbench`（`src/shared/product-editions.json`；`main/index.js`） | 内含 Chromium profile（IDB/localStorage 实际落盘处）、`backups/`、`attachments/`、`models/`（模型，不进备份包）等；`app:userDataPath` IPC 可取路径 |
| 备份文件 | `backups/最新备份.json`（固定入口）+ `辅导员工作平台-自动备份-<时间戳>.json`（保留 20 份）；完整归档 `最新完整备份.zip` + `自动备份-*.zip`（保留 5 份） | `main/backupIpc.js`、`main/backupFiles.js`、`main/backupArchive.js` |
| 报告/文档 | `reports/*.html`（保留 50 份）、`exports/*.docx|*.md`（保留 50 份） | `main/reportIpc.js`（`report:open` / `report:exportDoc`） |
| AI 会话 | `store.conversations`（随业务数据持久化，属于备份集合） | Markdown 导出走 `ai/session/persistence.exportConversation` |

### 6.2 现有导出 / 备份 / 班级档案能力盘点

| 能力 | 入口 | 格式与内容 | 是否含敏感数据 |
|---|---|---|---|
| 完整备份（JSON） | 设置页 → 导出备份；IPC `backup:export` / `backup:autoExport` | `{version:'1.0.0', schemaVersion:9, exportedAt, 39 个集合, settings/custom/seatPlan/syncState/cryptoVault, photos, localPreferences}`；可勾选口令加密（AES-256-GCM + PBKDF2-SHA256 600k，信封 magic `edu-workbench-encrypted`） | 明文导出含全部业务数据（含敏感集合）；加密导出需口令 |
| 完整归档（ZIP） | IPC `backup:exportArchive` / `backup:autoExportArchive` / `backup:importArchive`（渲染层入口 `utils/backupFlow.exportArchiveFlow/importArchiveFlow`；`main/backupArchive.js`） | `manifest.json`（format `edu-workbench-archive` v2，files[{name,bytes,sha256}]，encrypted/encryptionScope/containsCryptoVault，excluded=[models,backups,attachments-trash,diagnostics,cache-runtime]）+ `backup.json` + 附件/照片/报告/导出/日志文件 | 口令加密**仅作用于 backup.json**（encryptionScope='data-only'，附件仍原文件） |
| `.ewclass` 班级交接包 | 班委端；IPC `class-package:save/open`（`main/cadre/classPackageIpc.js` + `classPackage.js`） | ZIP：`manifest.json`（schemaVersion 1，moduleList，recordCounts，recordIds，timeRange，attachments）+ `SHA256SUMS` + `data/<module>.json`（30 个允许模块）+ `attachments/<sha256>`；禁模型/授信/可执行文件；有方向 up/down | 含学生与记录数据（交接用途） |
| 班级花名册档案包 | 班级页；IPC `class-archive:save`（`main/classArchiveIpc.js` + `utils/classArchive.js`） | ZIP：`花名册.xlsx`（含敏感列开关 `includeSensitive`）、记录 sheet、学生照片、`说明.txt`（manifest 摘要）；`classArchiveSheets.js` 生成分表 | 默认不含敏感列，可按需开启 |
| 模块 CSV | AI 回答内「模块导出」（`ai-core/moduleExport.js`） | 25 个模块（成绩/考勤/宿舍/假期/家长/校外/处分/预警/谈话/荣誉/竞赛/党团/组织/心理/班会/资助/安全/任务/日程/课表/重点/就业/校友），行带「姓名·班级·性别」；报告页可展开完整 CSV | 含记录正文（心理等敏感域也含），受演示模式打码 |
| Excel 导出 | `utils/dataSheets.buildExport`（模板/导出）、`utils/exportSheets.exportXLS` | 栏目 Excel 模板与导出 | 由 `includeSensitive` 控制 |
| 学生档案导出 | `utils/studentExport`（Markdown/JSON/单生 ZIP） | 单个学生的档案与关联记录 | 有演示打码参数 |
| 报告 HTML / Word | `report:open`（写 `userData/reports/*.html` 并 shell.openPath）、`report:exportDoc`（docx/md 写 `userData/exports`） | 报告页由 `buildHtmlReport` 生成；docx 由 `main/wordExport.buildDocx` | 含正文/姓名（演示模式可打码） |
| AI 会话导出 | `exportConversation()` | Markdown 文件（浏览器下载） | 含对话原文 |
| 诊断包 | `app:exportDiagnosticPackage` | ZIP：环境 + 脱敏日志 + 界面报错 + 条数统计 + 配置摘要；**不含业务数据正文** | 低 |
| 照片桶 | `exportPhotoBucket` / `importPhotoBucket` | 随备份 payload 走 | 学生照片 |

### 6.3 外部进程（本地 MCP server）要读数据，现有什么入口？

- **没有现成入口**：
  - `src/preload/index.js` 只向渲染层暴露白名单 `window.electronAPI.*`；渲染层 `contextIsolation:true`、`sandbox:true`、`nodeIntegration:false`（`main/index.js`）。
  - 所有 IPC handler 都过 `assertTrusted`：打包后只认 `file:` 来源、开发只认 vite origin（`main/trust.js`），外部进程伪造不了。
  - 权限策略只允许 `clipboard-read`（`main/permissionPolicy.js`）。
  - 全仓无 `@modelcontextprotocol` 依赖、无 MCP server（`package.json` / `src/` 检索 0 命中）。
- **数据物理上「能摸到」但不可靠**：IndexedDB 的 LevelDB 文件就在 userData 的 Chromium profile 下，但它不是本项目的读取契约（schema/编码/加密会变），且开启静态加密后敏感集合是密文；直接读等于绕过 PIN/加密边界，违反 §6/ADR-013 的精神。
- **唯一的本地服务器先例**：班委局域网同步 `main/cadre/syncServer.js`（`createServer`，默认端口 `DEFAULT_CADRE_SYNC_PORT=41234`，`/health`、`/hello`、`/pair`、`/push`、`/pull`；每次交换校验 classId + token + 撤销状态；只绑局域网）。它证明「主进程开本地 HTTP + token 鉴权」在工程上可行，但**协议是同步操作、有写语义**，不能直接当只读查询 API 暴露，需要新端点/新协议。

### 6.4 两条路：可行性与改造成本判断

#### 路线 A：导出文件 → 技能读文件（离线交接）

- **可行性：高（今天就能做，无需改 `src/`）**
- 数据源（按推荐顺序）：
  1. **完整备份 JSON**（`backup:export`）：一份文件包含全部集合，技能侧用 JSON 解析即可；不加密时零门槛；加密时技能需口令（不建议把口令交给外部平台）。
  2. **模块 CSV**（`buildModuleCsv`）：按域细分、带学生标识列，适合做表格式分析；可由用户在 AI 里说「导出成绩数据」得到。
  3. **`.ewclass` / 班级档案 ZIP**：结构化 + manifest + 哈希，适合「班级档案」场景；读 ZIP 需要技能侧支持。
  4. **报告 HTML/Word / 会话 Markdown**：适合给外部平台当上下文，不适合做统计。
- **优点**：零改动、离线可审计、用户手动触发（数据出机有明确同意动作）、不改同步/导入协议。
- **缺点/风险**：非实时（数据截止=导出时刻）、需用户操作、明文文件落盘（敏感集合需用户显式确认或技能侧排除）、文件可能进网盘/微信（与 ADR-013 的威胁模型一致，需提示）。
- **改造成本**：**0 个文件**；若要「一键导出给技能」的 JSON 精简包，建议新增 1 个渲染层导出入口 + 1 个主进程保存对话框（复用 `backup:export` 模式），约 2 个文件 + 设置项 + 文档，1 人日级。

#### 路线 B：本地 MCP server 实时只读（推荐形态：本机 stdio/loopback，只读）

- **可行性：中高（工程可行，但有前置条件）**。数据在渲染层，主进程不能直接读 IDB，因此必须由**渲染层执行查询**再把结果交给主进程/外部，或每轮把快照落到文件。
- **推荐架构（文件清单级，不写代码）**：
  1. `src/main/mcp/bridge.js`（新，主进程）：MCP JSON-RPC（stdio 子进程 或 127.0.0.1 随机端口 HTTP）；工具清单来自 `ai-core/readTools` 的**子集白名单**；每次请求带 turnId/classScope/数据截止时间；**只读**，不提供任何写工具。
  2. `src/main/mcp/toolHandlers.js`（新）：把 MCP 请求转成 IPC 询问渲染层（`mcp:invokeTool`），超时/取消/大小上限（复用 `toolResult` 的截断）。
  3. `src/renderer/src/ai/mcpBridge.js`（新，渲染层）：收到主进程请求 → `runTool(id, store, args)`（**复用现有工具层，不另写查询**）→ 结果回传；在此处统一加**班级作用域**过滤与敏感集合屏蔽。
  4. `src/preload/index.js`（改）：新增 `mcp.invoke` 通道（白名单）。
  5. `src/main/index.js`（改）：注册 bridge 生命周期（随窗口启停；退出时关闭）。
  6. 鉴权：一次性 token 写入 `userData/mcp-token`（或应用内展示配对码），外部连接需带 token；只允许 loopback/本机子进程；**必须由用户在设置页显式开启**，默认关闭。
  7. 测试：新增 `tests/mcpBridge.test.js`（工具白名单、只读拒绝、跨班拒绝、超时/取消、敏感集合不出现在工具清单）。
  8. 文档：`docs/architecture/` 新增 MCP 边界说明（只读、工具子集、数据截止、班级作用域、敏感排除）。
- **前置条件（硬性）**：
  - 先落地「班委端 AI 班级作用域」（`docs/plans/active/2026-11-03-ai-defect-fixes-plan.md` §2），否则 `readTools` 在班委端会跨班作答；
  - 敏感集合（`psych/talks/discipline/finance/pcontact`）默认不进 MCP 工具清单；`students` 的 `sensitive` 字段（身份证/电话/宿舍/籍贯）不可查；
  - 所有返回必须带「数据截至」与（班委端）待同步状态，对齐 §8；
  - MCP 侧**不提供写**；若未来要写，只能转成「提案」回应用内确认卡，不能直连 mutation。
- **改造成本**：约 **6–8 个文件**（新增 4 + 修改 3 + 测试/文档 1–2），不含班级作用域修复；估算 3–5 人日 + 安全评审；无数据模型/协议改动，回滚=设置项关闭 + 移除模块。
- **风险**：本机任意进程可尝试连接（必须 token + loopback + 用户开启）；杀软对「本地监听」敏感（优先 stdio 子进程模式，避免开端口）；MCP 结果进入外部平台后数据离开本机（需用户授权与最小字段化）。

#### 路线对比小结

| 维度 | A 导出文件 | B 本地 MCP 实时读 |
|---|---|---|
| 实时性 | 无（快照） | 有（查询时点） |
| 改动量 | 0（或 2 文件做一键导出） | 6–8 文件 + 前置换班作用域 |
| 用户操作 | 手动导出 | 首次授权，之后自动 |
| 敏感数据控制 | 靠用户+技能侧排除 | 网关侧白名单/字段拒绝 |
| 违规风险 | 低（既有导出能力，不新增 AI） | 中（必须复用 readTools、只读、班级作用域、不得另写 AI） |
| 建议 | **第一阶段先做**，验证 TeleAgent 技能闭环 | 第二阶段做，先修班级作用域 |

---

## 7. 违规红线（对照 AGENTS.md §8，以及 §5/§6/§7/§9 与双产品边界）

| # | 诱人做法 | 为什么违规 | 正确做法 |
|---|---|---|---|
| 1 | TeleAgent 侧「另写一套 AI」：直接调外部模型 + 自己读 JSON 算数/写提示词查询 | §8「必须复用现有会话、规则层、查询工具、模型管理和流式输出，不得另写第二套 AI」；双产品边界 §9「禁止另写 AI 客户端」 | 外部编排只当「主管」，工具调用走 `readTools`/`modelQuery`/`answerQuestion` 的既有实现；技能包只放编排与提示词 |
| 2 | 把导出的记录交给模型，让模型加总/算率/比较（心算数字） | §8「数字由结构化查询工具计算」「禁止模型心算统计数字」；ADR-0002 | 数字一律由 `readTools` 或 `modelQuery`（count/groupCount/topN/sum/avg/trend）算出，模型只组织语言；汇总时 `numbers` 必须来自工具信封 |
| 3 | 给 MCP/技能提供写工具（createTask 等），或技能直接改备份 JSON 再导入 | §8「AI 写入先生成待确认变更，用户确认后才进入 mutation」「禁止 AI 直接写业务数据」；§6 mutation 唯一写入；§7 禁止整库覆盖 | 写只能生成提案 → 应用内确认卡 → `writeOps.applyWrite` → mutation；外部技能不直写 |
| 4 | 把 `readTools` 原样暴露（含班委端），或让技能按班级名查任意班 | §5 单班工作区是边界；§8「班委端固定当前班级上下文」「禁止跨班查询」；缺陷计划 §2 已确认当前 AI 零作用域 | 先落地 `classScope`（singleClass+boundClass），工具执行层统一过滤；班委端拒绝跨班参数 |
| 5 | 为了「技能包体积小/响应快」引入 0.5B 模型 | §8「禁止为了 AI 能力引入 0.5B 模型」；计划 §2.2 | 本地档位固定 plus(4B)/strong(8B)/smart(30B-A3B)，外部平台用自己的模型能力不属于本项目模型管理，需显式产品决策 |
| 6 | 把 AI 对话/技能结果写入班级同步 outbox 或作为同步数据 | §7「同步单位是不可变操作」；§8「AI 对话不参与班级同步」；双产品边界 §9 禁止 | 技能结果只落在会话/导出物，不进 `syncState`/outbox |
| 7 | 复制 `ai-core`/`readTools`/统计口径到技能包维护第二份 | §1/§2 禁止复制 AI 核心；§9「不得复制第二套字段映射」的同类原则 | 技能包引用/调用本仓工具层，口径只有一份；版本不匹配就显式报错，不回退到自算 |
| 8 | 把 `psych/talks/discipline/finance/pcontact` 或学生身份证/电话/宿舍明文交给外部平台 | §6「敏感信息不进入日志/诊断包」；ADR-013；`schema` 已把这些标 sensitive；§13 自检 | MCP 工具清单/导出默认排除敏感集合与敏感字段；确需时用户显式授权 + 脱敏（可复用 `demoMask`），并说明数据出机 |
| 9 | 用导出文件「整库覆盖」导入回应用 | §7/§9 禁止整库快照覆盖；导入必须备份/预览/去重/冲突/撤销 | 技能只读；若要回写必须走导入中心（`utils/importer`/`dataSheets`/`backupFlow`）并保留批次与撤销 |
| 10 | 外部进程直接读 userData/IndexedDB 绕过界面锁或静态加密 | §6 数据安全；ADR-013 威胁模型明确「绕过界面锁拷走 userData」是敌人 | 走应用授权通道（MCP 令牌 + 用户开启 + 渲染层执行），锁定态拒绝 |
| 11 | 为了接 TeleAgent 在业务页面散写 `if (isTeleAgent)`/产品判断 | §3「产品判断禁止散落」；双产品边界 §11 拒绝条件 | 通过 capability/上下文/独立模块表达，共享页面保持产品中立 |
| 12 | 技能把长答案截断，或只给「完整报告」二次入口 | §8「长答案完整输出，避免无意义的『完整报告』二次入口」 | 回答正文完整输出；导出物另给文件，不替代正文 |
| 13 | 无数据时给 0 或编造 | §8「无数据时明确说明没有记录」；工具层 `fmt` 已用「—」 | 如实说「暂无记录」，空结果 `isEmpty` 与失败分开 |
| 14 | AI 写提案未确认就显示「已写入」 | §8 待确认变更；§6 审计 | 状态必须 pending/done/cancelled 如实展示；不点确认不落库 |
| 15 | 用外部平台的「主管智能体」取代本项目的路由/校验，直接编排（跳过 `router`/`verifier`） | §8 复用现有规则层/查询工具是硬约束；跳过校验等于放弃数字可追溯 | 主管可以外部化，但**校验链必须留在本机**（或至少用本机工具结果做 authority），否则违反可审计 AI 的立身之本 |

---

## 8. 待决策 / 待核实（交给 Lead）

1. **产品级方向冲突**：本项目 AI 路线是「本地封顶、云端后置」（`2026-11-02-ai-local-smart-plan.md` §2.2、`2026-11-03-ai-model-author-plan.md` §5）。把「主管智能体 + 三个子智能体」交给中国电信 TeleAgent（外部平台）意味着模型在外部；技术上可行，但**这是产品决策**，需要用户明确「外部平台只做编排、数据读取走本机只读通道」还是「允许数据出机」。
2. **TeleAgent 侧能力未知**：其自定义技能规范是否支持本地文件读取 / 本地 MCP 连接 / 多智能体编排，需 `teleagent-spec` 队友的结论对齐（本报告只从本仓视角给可行性与成本）。
3. **班级作用域修复的排期**：`2026-11-03-ai-defect-fixes-plan.md` §2 仍是「待确认·未动工」；任何把读工具暴露给外部平台的方案都必须排在它之后。
4. **敏感集合边界**：需要产品确认「心理/谈话/处分/资助/家长联系」是否永久排除在技能可读范围；`students` 的敏感字段（身份证/电话/宿舍/籍贯）按 schema 已排除，建议保持一致。
5. **数据截止与待同步状态**：§8 要求回答可显示数据截止时间与待同步状态；现有 `message.dataAt`（工具执行时刻）与班委端 `syncSignal.pending` 可复用，但 MCP 返回契约需要显式定义。
6. **MCP 托管方式**：本机 stdio 子进程（不开端口，推荐）vs loopback HTTP（更通用但增加攻击面）。需要发布/法务/用户授权文案一起定。
7. **写回是否在范围内**：当前结论是「外部只读」；若将来要写，必须回到应用内确认卡，建议明确写进范围外。

---

## 附录 A：关键文件索引（相对仓库根）

- 规则与约束：`AGENTS.md`（§8 AI 规则）、`DESIGN.md`、`docs/architecture/dual-product-boundaries.md`（§9 AI 边界）、`docs/adr/0002-rule-first-ai.md`、`docs/adr/0013-static-encryption-at-rest.md`
- AI 核心：`src/renderer/src/ai-core/`（`readTools.js`、`writeTools.js`、`writeOps.js`、`toolResult.js`、`agentLoop.js`、`router.js`、`complexity.ts`、`modelQuery.js`、`schema.js`、`answer.js`、`answerBuilders.js`、`answerDraft.js`、`verifier.js`、`numberAssertions.ts`、`answerGuard.js`、`htmlReport.js`、`moduleExport.js`、`progress.js`、`agentTrace.ts`）、`ai-core/README.md`
- AI 胶水：`src/renderer/src/utils/ai/`（`agentRunner.js`、`agentBridge.js`、`planning.js`、`narrate.js`、`rag.js`、`writeConfirm.js`、`latencyBudget.js`、`toolResult.js` 等；多数是 ai-core 的兼容 re-export）
- AI 会话：`src/renderer/src/ai/session/`（`send.js`、`modelCalls.js`、`complexAgent.js`、`modelFallback.js`、`finalize.js`、`narrateMessage.js`、`persistence.js`、`message.js`）
- AI 界面：`src/renderer/src/components/ai/`（`AiChatPanel.vue`、`AiMessageList.vue`、`AgentTracePanel.vue`、`AiEvidencePanel.vue`）
- 数据层：`src/renderer/src/stores/`（`appStore.js`、`mutation.js`、`persistence/store.js`、`persistence/idb.js`、`snapshot.js`）
- 统计/查询工具：`src/renderer/src/utils/`（`scoreStats.js`、`talksStats.js`、`attendanceFields.js`、`taskStats.js`、`workSummary.js`、`courseIndex.js`、`timetableQuery.js`、`scheduleNode.js`、`taskAgenda.js`、`calendarGrid.js`、`semesterTrend.js`、`alertRules.js`（兼容层→`ai-core/alertRules.js`）、`psych.js`、`warnhelp.js`）
- 导出/备份：`src/renderer/src/utils/`（`backup.js`、`backupFlow.js`、`classArchive.js`、`classArchiveSheets.js`、`dataSheets.js`、`exportSheets.js`、`studentExport.js`、`crypto.js`、`staticCrypto.js`、`photoStore.js`、`photoDb.js`）+ `src/main/`（`backupIpc.js`、`backupFiles.js`、`backupArchive.js`、`backupCrypto.js`、`classArchiveIpc.js`、`cadre/classPackageIpc.js`、`cadre/classPackage.js`、`reportIpc.js`、`wordExport.js`、`appIpc.js`）
- 进程边界：`src/preload/index.js`、`src/main/index.js`、`src/main/trust.js`、`src/main/permissionPolicy.js`、`src/main/cadre/syncServer.js`
- 产品配置：`src/shared/product-editions.json`
- 计划：`docs/plans/active/2026-11-02-ai-local-smart-plan.md`、`2026-11-03-ai-model-author-plan.md`、`2026-11-03-ai-defect-fixes-plan.md`
- 测试：`tests/readTools.test.js`（工具契约：统一信封、永不抛、两级路由限流）

## 附录 B：现成统计/查询函数索引（新工具应包装它们，禁止重算）

| 领域 | 函数 | 文件 |
|---|---|---|
| 成绩 | `latestOf`、`aggregateRates`、`computeScoreStats`、`isRecordFailed`、`creditOf` | `utils/scoreStats.js` |
| 谈话 | `talkStats` | `utils/talksStats.js` |
| 考勤 | `attType`、`attStartDate/attEndDate`、`attCovers`、`attRecordsOf`、`absentDaysInMonth` | `utils/attendanceFields.js` |
| 任务 | `taskOverview`、`isTaskOverdue`、`memoOnDay`、`TASK_STATUS_LABELS` | `utils/taskStats.js` |
| 课表 | `resolveTimetableContext`、`dayLessons`、`courseLessons`、`courseCredits`、`formatLesson` | `utils/timetableQuery.js` |
| 日程 | `nodeStart/nodeEnd/nodeWithinRange/nodeState/nodeRangeLabel` | `utils/scheduleNode.js` |
| 日历/议程 | `monthCells`、`taskAgenda` | `utils/calendarGrid.js`、`utils/taskAgenda.js` |
| 预警 | `scanAlerts`、`buildContext`、`rankAlerts`、`DEFAULT_RULES`、`RISK_WEIGHTS` | `ai-core/alertRules.js` |
| 汇总 | `collectWorkData`（8 维）、`buildSummary`、`summaryToMarkdown/Text` | `utils/workSummary.js` |
| 查询 DSL | `validateQuery`、`parseQuery`、`runModelQuery`、`selfCheck`；`COLLECTIONS/METRICS/OPERATIONS` | `ai-core/modelQuery.js`、`ai-core/schema.js` |
| 课程 | `buildCourseWorkspace/buildCourseRows/buildCourseDetail` | `utils/courseIndex.js` |
| 就业 | `employmentStats` | `utils/graduateStats.js` |
| 综合测评 | `zongceRank` 相关 | `utils/zongceRank.js` |
| 趋势 | 学期趋势 | `utils/semesterTrend.js` |

---

*本文件为只读调研产出，未修改 `src/`、未运行构建/发布命令。*
