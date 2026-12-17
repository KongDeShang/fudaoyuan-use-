# 2026-12 · PC 端班级事务差距补齐实施计划

- 状态：**执行中**（B1 / B2 / B3 已落地，待发版前整包回归）
- 计划版本：v1.0
- 日期：2026-12-17
- 基线：`package.json` 6.2.0，`master`
- 需求来源：用户 52 条需求清单的逐条差距分析（已删除 51 低代码；37 弱网提交改判缺失；手机端挂起）
- 范围：PC 桌面端（辅导员端 + 班干部端），沿用现有 Electron + Vue3 本地优先架构
- 不在本计划：手机端、服务端/在线推送/统一认证（见 §6 挂起清单）

关联文档：

- `AGENTS.md`
- `DESIGN.md`
- `docs/architecture/dual-product-boundaries.md`
- `docs/architecture/cadre-access-control.md`
- `docs/architecture/cadre-accounts.md`

## 修订记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1.0 | 2026-12-17 | 基于 52 条需求的差距分析，建立 P0/P1/P2 三档优先级、B0–B3 批次与验收口径；手机端与服务端挂起 |
| v1.1 | 2026-12-17 | B0 四项口径由用户确认；B1 第一批落地：共享脱敏规则、职务矩阵收紧、默认脱敏展示、导出水印与导出留痕、查看留痕 |
| v1.2 | 2026-12-17 | 权限口径补充：**敏感信息原文仅辅导员可见**（班干部端任何职务只看到打码，无查看原文入口）；同步更新 D1、B1-1 验收与执行记录 |

## 0. 为什么先改这些

差距分析结论（51 条有效需求）：已覆盖 1 / 部分覆盖 34 / 缺失 15 / 运营 1。按风险与依赖排序：

1. **先补安全与隐私基线**（P0）：脱敏规则只在诊断包和演示模式使用、导出无二次确认/审计/水印、查看行为无留痕、时间显示不统一。改动小、风险高，且后续新功能都会复用这套底座。
2. **再补 MVP 核心业务**（P1）：公告通知、任务收集、申请审批、学生"我的"首页——这是需求 49 定义的 MVP 主体，也是 PC 端可独立完成的部分。
3. **最后补管理闭环**（P2）：批量回收权限、学期归档、二次确认与导入拦截、管理员角色方案、降级与联系人。
4. **手机端、服务端、在线推送、统一认证挂起**：属于产品形态变化，先写 ADR，不混在本计划里。

## 1. 硬约束（每批都适用）

- 复用共享核心：不复制页面/store/AI；业务页面不写产品判断；产品差异走 `editions` 声明、`ACCESS_MATRIX`、单班上下文。
- 所有业务写入走 `stores/mutation.js`，软删除进回收站，写操作留痕，敏感值不入日志。
- **跨端事实**：辅导员端与班干部端是独立数据目录，不共享数据库。PC 端不做实时在线审批；跨端"审核/下发"一律复用现有交接批次（`cadre-export` + 辅导员接收/拒绝）与局域网增量同步，不新增服务端。
- **学生角色现状**：`student`（学号进入，免密只读）只在班干部端生效，学生侧功能（我的、提交、申请）全部落在班干部端单班工作区内。
- 每批完成标准：定向测试 → `npm run verify` → `npm run smoke` → UI 视觉检查 → 双端回归 → 更新计划与变更说明 → 提交并推送。

## 2. 批次总览

| 批次 | 优先级 | 内容 | 覆盖需求 | 依赖 |
|---|---|---|---|---|
| B0 | 前置 | 口径冻结与决策（不改代码） | 8、40、10、42、4、7、2 | 无 |
| B1 | P0 | 隐私与审计基线（统一脱敏、导出治理、查看审计、北京时间） | 5、39、41、42、43、22、30、21 | B0 |
| B2 | P1 | 核心业务（公告与班务公开、任务收集、申请审批、学生"我的"） | 13、14、15、16、18、23、24、29、31、33、10、27、1 | B0、B1（复用脱敏与审计） |
| B3 | P2 | 管理闭环（批量回收/学期归档/学籍异动、二次确认与导入拦截、管理员角色、降级与联系人） | 2、6、11、32、35、45、46、47、48、38、4 | B1、B2 |

## 3. B0 口径冻结（已由用户确认，2026-12-17）

| 编号 | 决策点 | 确认口径 | 落点 |
|---|---|---|---|
| D1 | 敏感模块、职务矩阵与敏感信息原文（需求 8、39、40、7） | ① 成绩：学习委员可看全班成绩；心理：心理摸排模块只给心理委员和辅导员（班长不再可见）；查寝评比（宿舍管理）：生活委员可见可管；班长不再默认持有成绩/心理/宿舍模块。② **敏感信息原文仅辅导员可见**：手机号、身份证号、家庭情况、心理台账、贫困认定等字段在界面上默认打码，且只有辅导员端能点开查看原文并留痕；班干部端任何职务（含心理委员、学习委员、生活委员）、学生、未登录都只看到打码结果，没有「查看原文」入口 | 先改 `docs/architecture/cadre-access-control.md` + `ACCESS_MATRIX` + `canRevealSensitive()` + `tests/accessControl.test.js`，再动页面 |
| D2 | 跨端审核语义（需求 10、13、15） | 不做实时审批：班干部端提交后进入"待辅导员审核"，经交接批次上交，辅导员端看到后审批 | 写入本计划 B2-1 / B2-3 与 `dual-product-boundaries.md` 补充说明 |
| D3 | 导出水印形态（需求 42） | 导出件只盖"班级名称 + 辅导员名称"，不加设备标识、导出人账号等其它信息 | B1-2 实现与测试 |
| D4 | 管理员角色（需求 4） | 试点期只设一个管理员账号，走"系统管理分区 + 全量审计"；多账号以后再做，本计划不实现 | B3-3 |

> B0 只产出文档结论与测试基线；D1 收紧会改变班干部现有可见范围，需在发版说明中写明。

## 4. 批次明细

### B1 · P0 隐私与审计基线

#### B1-1 界面统一脱敏

- 覆盖需求：5、39、41
- 现状：`src/main/desensitize.js` 有姓名/学号/手机/身份证/内容脱敏规则，但只用于诊断包与演示模式（`diagnosticPackage.js`、`diagnosticsExport.js`、`ai-core/demoMask.js`）。
- 做法：
  1. 新增 `src/shared/sensitiveMask.mjs` 作为脱敏规则唯一源（从 `main/desensitize.js` 抽出）。
  2. `src/main/desensitize.js` 改为薄封装引用共享模块，导出与行为保持不变。
  3. 新增展示组件 `components/common/SensitiveText.vue`：只负责按已给出的值打码/显示，不做权限判断；在 `accessControl.js` 增加能力位 `canRevealSensitive`（**只有辅导员可点开查看原文并留痕**；班干部端任何职务、学生、未登录都只看到打码，无查看原文入口）。
  4. 分批替换页面：B1-1a 学生档案、学生抽屉、心理摸排、家庭困难、重点学生；B1-1b 其余含手机号/身份证/家庭情况的列表与详情、家长联系。
- 验收：导员默认看到打码，可点开查看原文且留痕；**班干部端任何职务只能看到打码结果、无查看原文入口（心理委员进心理摸排同样只见脱敏内容）**；学生/未登录不可查看；班干部端按矩阵看不到仅导员模块；诊断包脱敏测试保持通过。
- 测试：`sensitiveMask` 单测、组件测试、`accessControl` 矩阵、双端 smoke。

#### B1-2 导出统一治理

- 覆盖需求：42、43、21
- 做法：新增 `utils/exportGuard.js` 统一出口：
  - 导出前二次确认：显示范围、条数、是否含敏感字段、脱敏级别；
  - 写操作日志 `action='导出'`：模块、对象、条数、脱敏级别（不写导出内容）；
  - 写入 B0-D3 约定的可见水印；
  - 接入现有导出入口：`utils/dataSheets.js`、谈话导出、交接导出（`CadreExportCenter.vue` / `cadre-export`）。
  - 权限：普通学生不可导出；班干部按矩阵；辅导员可导出。
- 验收：任一导出有确认、有日志、文件带水印；无权限角色无入口且调用层拒绝。
- 测试：定向单测 + 日志断言 + 双端回归。

#### B1-3 查看审计与日志可查

- 覆盖需求：22、43
- 做法：敏感详情打开/查看原文时写"查看"日志（只记模块、对象、操作人、时间，防噪声不记全部浏览）；`Logs.vue` 增加动作筛选（含查看/导出）；保留期沿用 180 天 / 5000 条。
- 验收：打开敏感详情产生一条查看日志，日志页可按动作筛；日志内不含敏感原值。
- 测试：`operationLog` 单测 + Logs 组件测试。

#### B1-4 统一北京时间

- 覆盖需求：30
- 做法：抽出统一时间格式化工具（Asia/Shanghai、24 小时制），替换各页散写格式化；截止时间等字段显示"北京时间"标注。
- 验收：固定时区单测下显示一致；不依赖本机时区。

### B2 · P1 核心业务补齐

#### B2-1 公告与班务公开（新域 `announcements`）

- 覆盖需求：13、18、29、10、24
- 落点：`domains/announcements/domain.js`、`views/Announcements.vue`、`registerDomains.js` 注册；`ACCESS_MATRIX` 登记 `announcements: ['counselor', 'cadre', 'student']`（学生只读已发布且"全班公开"的条目）。
- 做法：
  - 状态机：草稿 → 预览 → 待审核 → 已发布 / 已驳回（驳回必填原因）→ 已撤回；每次转换走 mutation、记日志、回收站可恢复。
  - 公开范围：全班公开 / 仅班委可见；"班务公开"复用同一域，不另建页面。
  - 审核：辅导员端可直接审核；班干部端提交的公告经交接批次上交，辅导员接收/驳回，结果下发前状态为"待辅导员审核"。
  - 学生端：班干部端"学号进入"只读可见已发布的全班公开公告；空态提示。
- 验收：发布/预览/撤回/驳回原因/留痕可测；学生看不到草稿、待审核、仅班委条目；双端回归通过。
- 测试：矩阵测试、状态机单测、组件测试、smoke。

#### B2-2 任务收集

- 覆盖需求：14、27、30、31
- 落点：复用 `domains/tasks`（`views/Tasks.vue`），新增"收集任务"类型与子集合（如 `taskSubmissions`，随快照与备份走）。
- 做法：
  - 班干部/辅导员创建收集任务：标题、说明、必填项、截止时间（北京时间）、附件要求、面向对象（全班/指定）。
  - 学生在班干部端提交；同一任务同一学号已有有效提交时提示重复，引导"撤回修改"。
  - 修改保留历史版本（复用 mutation revision / `cadreRecordVersions`）；可撤回。
  - 汇总：已交/未交/迟交名单与统计（不展示他人隐私附件）；催办只生成未完成名单（本地复制/导出，无推送）。
- 验收：提交、重复提示、撤回修改、历史版本、汇总、截止校验均可测。
- 测试：单测、组件测试、双端回归。

#### B2-3 申请审批（新域 `applications`）

- 覆盖需求：15、16、33、30
- 落点：`domains/applications/domain.js`、`views/Applications.vue`，集合 `applications`、`applicationSteps`。
- 做法：
  - 流程：提交（类型、原因、附件）→ 班干部初审（通过/驳回，驳回必填原因）→ 辅导员终审（通过/驳回，必填原因）→ 完成；进度时间线可查；终审前可撤回。
  - 权限：`student` 只能创建和查看本人申请；班干部按矩阵初审；辅导员终审。
  - 代理/顺延：节点可设代理人与顺延截止时间，到期提示但不自动通过。
  - 跨端：班干部端提交/初审经交接批次上交，辅导员终审后下发结果（沿用现有三层拓扑）。
- 验收：状态机完整、拒绝原因必填、时间线、代理/顺延字段校验、全程审计。
- 测试：状态机单测、写闸门测试、矩阵测试、组件测试。

#### B2-4 学生"我的"首页与入口

- 覆盖需求：23、24、1
- 落点：新增 `components/home/StudentHome.vue`，`views/Home.vue` 按 `viewerRole()` 分流到学生首页或原管理首页（只用角色能力，不写产品判断）；`CadreAccessGate.vue` 登录页文案明确"学号进入（仅浏览）"。
- 学生首页五块：公开公告、我的待办、我的提交、快捷申请、活动报名（B2 阶段占位并隐藏或提示"后续开放"）。
- 验收：学生只看到学生首页及空态提示；管理角色首页视觉快照无变化。

### B3 · P2 管理闭环

#### B3-1 批量回收、学期归档与学籍异动

- 覆盖需求：11、45、46、2、6
- 落点：`views/CadreAppointments.vue`、`utils/cadreAccountStore.js`、`src/main/classArchiveIpc.js`、`utils/constants/status.js`。
- 做法：
  - 按班级/毕业届批量停用、移除、重置密码；导出回收清单并留痕；重新下发授权包后旧账号立即失效。
  - 提供"学期归档"入口，调用现有 `classArchiveIpc.js` 生成花名册档案包。
  - 账号增加任期截止（`termEnd`），到期登录拒绝并提示、由导员确认续任或停用。
  - `ENROLL_STATUS` 仅追加"转专业""入伍"补充字段/状态，旧值不改，保持旧数据可读。
- 验收：批量停用后重导授权包失效；归档包可生成；任期到期行为可测；旧数据迁移测试通过。
- 测试：`cadreAccounts` / `cadreOrgSync` 测试扩展 + 迁移测试。

#### B3-2 批量二次确认与导入拦截增强

- 覆盖需求：32、35
- 落点：新增 `utils/confirmDanger.js` 统一二次确认；`utils/importRows.js` 增加错班、已毕业（`毕业`）拦截规则，预览页列出拦截原因与条数。
- 验收：批量通过/导出/删除均有确认；导入可拦截并展示原因；原有主键去重与整批撤销不受影响。

#### B3-3 管理员角色（按 D4 结论执行）

- 覆盖需求：4
- 做法：辅导员端拆出"系统管理"分区（账号、角色、班级、系统配置），全部操作留痕；`ACCESS_MATRIX` 预留 `admin` 角色。若 B0-D4 改为多账号方案，另立 ADR，不在本批实现。

#### B3-4 降级指引与联系信息

- 覆盖需求：47、48、38
- 落点：`HelpCenter.vue` / `Settings.vue` 增加"系统负责人、班级联系人、故障降级步骤（导出 Excel / 花名册档案包）"卡片；附件命名规范写进上传提示与帮助文档。

## 5. 执行顺序与里程碑

```text
M1 = B0 → B1（隐私与审计基线）
M2 = B2-1 公告 → B2-2 任务收集 → B2-3 申请审批 → B2-4 学生首页
M3 = B3-1 → B3-2 → B3-3 → B3-4
```

每批收尾必须产出：测试证据、变更说明、计划勾选、双端回归结论。

## 6. 挂起清单（手机端 / 服务端，不在本计划）

| 需求 | 挂起原因 |
|---|---|
| 9（服务端接口鉴权部分） | 现有鉴权仅本机渲染层/主进程 IPC 级；服务端接口鉴权需新增服务端 |
| 12（多人账号体系部分） | 辅导员端为单身份 + PIN，多账号需改解锁模型 |
| 26 通知分级、28 站内+群双通道 | 需要推送/外部集成 |
| 36 手机端 | 手机端应用，待另立计划 |
| 37 弱网提交 | 依赖在线提交链路（随手机端/服务端） |
| 52（后端/MySQL/Redis/MinIO/Docker/统一认证部分） | 当前为本地优先桌面架构 |

服务端/手机端建议另立 ADR 与计划，不直接改本仓库形态。

## 7. 风险与回滚

- 数据兼容：只新增集合与字段，不改既有 schema；新域可通过移除注册与菜单独立回退。
- 跨端语义：审核只在交接批次产生结论，避免出现"看起来在线审核、实际两端数据不一致"。
- 敏感口径收紧会改变现有班干部可见范围，需在发布说明中明确并配回归。
- 每批完成后按 `AGENTS.md` §13 自检；`npm run verify` / `npm run smoke` / 视觉检查不过不进入下一批。

## 8. 需求 → 批次对照

| 批次 | 需求编号 |
|---|---|
| 已覆盖（无需改） | 44 |
| B1-1 | 5、39、41 |
| B1-2 | 42、43、21 |
| B1-3 | 22、43 |
| B1-4 | 30 |
| B2-1 | 13、18、29、10、24 |
| B2-2 | 14、27、30、31 |
| B2-3 | 15、16、33、30 |
| B2-4 | 23、24、1 |
| B3-1 | 11、45、46、2、6 |
| B3-2 | 32、35 |
| B3-3 | 4 |
| B3-4 | 47、48、38 |
| 挂起 | 9（服务端部分）、12（多账号部分）、26、28、36、37、52（服务端部分） |
| 后续 backlog（不在本轮） | 3（通用终审并入 B2-3）、7（B0-D1 明确）、17 活动报名、19 通讯录目录授权、20 问卷、34 统计口径集中定义、40 独立审批、49/50 剩余项 |

## 9. 执行记录

| 日期 | 批次 | 已完成 | 待继续 |
|---|---|---|---|
| 2026-12-17 | B0 | D1–D4 口径写入本计划；`docs/architecture/cadre-access-control.md` 矩阵同步更新 | — |
| 2026-12-17 | B1-1a | 新增 `src/shared/sensitiveMask.mjs`（唯一脱敏规则源），`src/main/desensitize.js` 改为薄封装；`ACCESS_MATRIX` 收紧为 `scores`→学习委员、`psych`→心理委员、`dorm`→生活委员；新增 `canRevealSensitive()` 并确认**仅辅导员可查看敏感原文**（班干部端任何职务一律 false）；`tests/accessControl.test.js` 更新并通过（cadre 13 项） | — |
| 2026-12-17 | B1-1b | 新增 `components/common/SensitiveText.vue`（默认打码；仅导员端显示"查看"并点开原文 + 留痕，班干部端只显示打码）；接入 `RecordTable` 默认单元格（列可声明 `sensitive`）、`RecordDetailDrawer`、`StudentProfileDrawer`（基础信息/户籍/联系方式/家庭成员）、`Finance.vue`（列表/详情/时间线认定依据与备注）、`Psych.vue` 评估/干预、`Pcontact.vue` 家长联系内容、`Focus.vue` 原因/干预措施、`Stay.vue` 住址/紧急联系/备注、`Attendance.vue` 说明、`Discipline.vue` 原因、`Safety.vue` 处理措施 | — |
| 2026-12-17 | B1-2 | 导出水印（仅班级名称 + 辅导员名称）接入 `exportSheets.js` 的 CSV/JSON/XLS/HTML/PDF；导出动作写"导出"日志（`utils/exportGuard.js` + `App.vue` 绑定）；新增 `confirmExport()` 二次确认（范围/条数/敏感字段/脱敏级别/水印，学生与未登录拒绝），接入学生档案、谈心谈话、学业成绩、赛事、课程清单/课程成绩、班级交接导出 | — |
| 2026-12-17 | B1-3 | `LOG_ACTIONS` 增加"查看"，`SensitiveText` 点开查看时写查看日志；`RecordDetailDrawer` 通用详情抽屉接入脱敏与查看留痕；日志页动作筛选自动包含"查看/导出" | — |
| 2026-12-17 | B1-4 | 新增 `src/shared/beijingTime.mjs`（UTC+8 固定计算，不依赖本机时区）；日志页、通用详情抽屉、导出 HTML/XLS 生成时间改用北京时间，导出物标注"（北京时间）"；新增 `tests/beijingTime.test.js` | 其余页面零散时间格式化按需逐步替换 |
| 2026-12-17 | B2-1 | 新增 `announcements` 集合（records slice / appStore 快照 / 备份清单与中文名 / 访问矩阵 `['counselor','cadre','student']`）；新增 `utils/announcements.js` 纯状态机（草稿 → 预览 → 待审核 → 已发布 / 已驳回（原因必填）→ 已撤回；辅导员可直接发布/驳回，班干部只提交）；新增 `domains/announcements/domain.js` + `views/Announcements.vue`（状态概览、范围筛选、预览弹窗、驳回原因、撤回/恢复草稿、软删除走回收站；学生只读「已发布 + 全班公开」）；所有写入走 mutation 并写「编辑」日志；`tests/announcements.test.js` 12 项、`backup` / `mutationIndex` / `sidebarGroups` / `typecheck` 通过 | B2-2 任务收集 |
| 2026-12-17 | B2-2 | 新增 `taskCollections` / `taskSubmissions` 两个集合（records slice / appStore 快照 / 备份清单与中文名 / 演示清空清单 / 日志模块名）；新增 `utils/taskCollect.js` 纯函数（北京时间截止判定、面向名单、重复提交判定、历史版本、撤回补丁、已交/未交/迟交汇总、催办文本）；新增 `domains/task-collect` + `views/TaskCollect.vue`（创建/编辑/删除任务、学生提交/修改/撤回、重复提示、截止拦截、汇总与本地复制未交名单）；`ACCESS_MATRIX` 登记 `task-collect: ['counselor','cadre','student']`，班干部端写闸门放行**本人** `taskSubmissions`；`tests/taskCollect.test.js` 15 项、`tests/static/taskCollectView.test.js` 12 项通过；修复 B2-1 遗留的 `tests/demo.test.js` 集合划分失败（公告与任务收集登记为演示清空集合）。**落点调整**：学生必须能进任务收集，而「工作任务」页含辅导员内部日程/备忘录，直接给学生放行会越权；因此收集任务单独成域（共享 mutation / 备份 / 名单口径），不复制业务页面 | B2-3 申请审批 |
| 2026-12-17 | B2-3 | 新增 `applications` / `applicationSteps` 两个集合（records slice / appStore 快照 / 备份清单与中文名 / 演示清空清单 / 日志模块名）；新增 `utils/applications.js` 纯状态机（提交 → 班干部初审 → 辅导员终审 → 已通过；驳回原因必填并记录 `rejectedStage`；终审前可撤回；代理人/顺延截止校验，到期只提示不自动通过；时间线由记录 + 节点合成）；新增 `domains/applications` + `views/Applications.vue`（状态概览、类型筛选、新建申请、初审/终审、代初审、驳回原因弹窗、撤回二次确认、进度时间线）；`ACCESS_MATRIX` 登记 `applications: ['counselor','cadre','student']`，写闸门放行学生**本人**申请且时间线只允许本人写「撤回」；`tests/applications.test.js` 17 项、`tests/static/applicationsView.test.js` 11 项通过，`typecheck` / `eslint` / `allViewsMount` / `check:static-policy` 通过 | B2-4 学生「我的」首页 |
| 2026-12-17 | B2-4 | 新增 `components/home/StudentHome.vue` 学生「我的」首页五块（公开公告 / 我的待办 / 我的提交 / 快捷申请 / 活动报名占位），全部复用 `announcements` / `taskCollect` / `applications` 共享纯函数；`Home.vue` 按 `viewerRole()` 分流，管理角色首页不变；班干部端登录简化为统一 学号 + 密码（普通同学与班干部同入口，登录后按有无职务分流，不再有授权包/确认班干部按钮）；`tests/components/studentHome.test.js` 4 项、`tests/static/studentHome.test.js` 5 项通过 | B3-1 批量回收 / 学期归档 / 学籍异动 |
| 2026-12-17 | B3-1 | 账号新增 `termEnd`（任期截止）并在 `authenticateCadreAccount` / `CadreAccessGate` 到期拒绝与清会话；`cadreAccountStore` 增加 `setCadreAccountTermEnd`、`batchRevokeCadreAccounts`、`batchRemoveCadreAccounts`、`batchResetCadreAccountPasswords`、`logCadreRecycleExport`（各写一条汇总日志）；新增 `utils/cadreRecycle.js` 纯函数生成回收清单 CSV（只含身份与状态、无凭据）；`CadreAppointments.vue` 增加设置任期弹窗、批量重置密码、导出回收清单（确认 + 导出日志）、「学期归档」入口复用 `ClassArchiveDialog` + `classArchiveIpc`；`ENROLL_STATUS` 追加「转专业」「入伍」并保留旧值 | — |
| 2026-12-17 | B3-2 | `CadreAppointments.vue` 批量停用/删除/重置与单个危险操作统一改用 `confirmDanger`、导出统一 `confirmExport`；`importRows.js` 增加已毕业（`毕业`）与错班拦截规则，跳过原因随预览列出行号；`tests/importRows.test.js` 新增 2 项 | — |
| 2026-12-17 | B3-3 | 新增 `domains/system-admin`（`hidden`、只登记 `counselor` 端）+ `views/SystemAdmin.vue`：账号 / 角色 / 班级 / 系统配置巡检与联系人维护，保存写 settings 并记「系统管理 · 配置」日志；`ACCESS_MATRIX` 预留 `system-admin: ['counselor','admin']`；设置页「关于」新增系统管理入口 | — |
| 2026-12-17 | B3-4 | `HelpCenter.vue` 新增「故障降级与联系人」卡片（系统负责人、班级联系人、降级步骤：导出 Excel / 花名册档案包、附件命名规范 `学号-姓名-材料名称`）；`content/help/scenarios.js` 新增「系统故障时怎么降级办公与联系谁」场景；任务收集与申请附件输入提示补充命名规范 | — |
| 2026-12-17 | B3 收口 | 定向测试：`cadreAccounts`（31）、`importRows`（25）、`static/systemAdmin`（5）、`helpCenter`、`sidebarGroups`、`components/studentHome`、`components/cadreAppointments`、`static/settingsPanes`、`static/cadreSingleClassStatic`、`static/*` 全 53 文件 516 项通过；`lint` / `typecheck` / `typecheck:strict`（棘轮 439）通过；`build` + `build:cadre` 通过；`check:bundle` 通过；`smoke` 通过。全量 `vitest run` 曾因并发 586 worker 触发多处 5s 超时，单独复跑相关文件全部通过（无断言失败）。发版前还需在打包产物上做双端视觉检查 | — |

已跑定向测试：`tests/desensitize.test.js`、`tests/accessControl.test.js`（cadre）、`tests/exportPrint.test.js`、`tests/sheetRoster.test.js`、`tests/components/cadreSingleClass.test.js`（cadre）、`tests/announcements.test.js`、`tests/taskCollect.test.js`、`tests/static/taskCollectView.test.js`、`tests/applications.test.js`、`tests/static/applicationsView.test.js`、`tests/components/allViewsMount.test.js`、`tests/backup.test.js`、`tests/demo.test.js`、`tests/sidebarGroups.test.js`、`tests/mutationIndex.test.js`、`npm run typecheck`、`npm run check:static-policy`，均通过。全量 `verify` / `smoke` / 视觉检查待 B2 收口时执行。
