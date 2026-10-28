# 2026Q4 演示数据全覆盖计划（双端）

- 状态：**执行中（DM-1 / DM-2 / DM-3 / DM-4 / DM-6 已完成；DM-5 / DM-7 / DM-8 待做）**
- 计划版本：v1.2
- 日期：2026-10-28
- 基线：v4.2.0（版本号已升、安装包仍为 4.1.0）；代码审计于当前 HEAD
- 分支：`codex/2026q4-batch-a-stabilization`
- 关联：`AGENTS.md`、`docs/architecture/dual-product-boundaries.md`、`docs/plans/active/2026Q4-cadre-collaboration-closure-plan.md`（D-1–D-8）、`docs/plans/active/2026Q4-counselor-ux-performance-plan.md`（U-1–U-9）、`design-plans/2026Q4-easy-onboarding-entry-clarity-plan.md`

## 0. 修订记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1.0 | 2026-10-28 | 依据双端演示数据盘点建立计划（DM-1–DM-8） |
| v1.1 | 2026-10-28 | 产品决策落定：单班演示 40 人；演示附件按需少量（证书/照片/文本各一）；演示班只禁「正式交接包」与局域网同步，普通导出（Excel/CSV/打印）不禁 |
| v1.2 | 2026-10-28 | DM-1、DM-2 落地（生成器单班 profile + 班委演示班级开箱数据）；状态转执行中 |

> 执行备注（2026-10-28）：
> - **DM-1 已完成**：`generateDemoData` 支持 `classCount` / `classNames`；默认 8 班路径的随机序列与输出不变。测试覆盖单班唯一性、班级名覆盖与同 seed 确定性。
> - **DM-2 已完成**：班委端选「演示班级」创建工作区后，按工作区名生成 40 人单班数据；生成取消或失败会撤销工作区，不留「有班无数据」。生成器与备份流程仍按需动态加载，真实班级不背 1700 行。
> - 待做：DM-3（班委端演示管理卡）、DM-4（辅导员端空壳模块）、DM-5～DM-8。

## 0. 现状：两端各缺一块

| 端 | 现状 | 证据 |
|---|---|---|
| 班委端 | 「演示班级」只是给工作区打 `source:'demo'` 标记，**不生成任何业务数据**；首页的演示数据卡在单班下被隐藏 | `apps/cadre/cadreWorkspace.js`（`createWorkspace` 只写 workspace）、`apps/cadre/CadreWorkspaceSetup.vue`（`source==='demo'` 仅显示警告）、`views/Home.vue`（`DemoWorkspaceCard` 的 `!singleClass`） |
| 班委端（首启） | 首次引导的「先生成演示数据看看」是共享组件，**在班委端会生成 8 个班** | `components/startup/StartupGate.vue` 两端共用；`Onboarding.vue` 的 `makeDemo` → `generateDemoWorkspace` → 240 人 / 8 班 |
| 辅导员端 | 生成器覆盖 26 个集合，但 `alumni / graduate / policy / feedSources / feedItems / workSummaries / reviewRounds / partyMeetings / seatPlan / attachments` 被**清空而不是填充**；这些页面在演示模式下是空壳 | `utils/demoState.js`（`DEMO_CLEARED_COLLECTIONS` / `DEMO_CLEARED_OBJECTS`）、`utils/demo.js`（`generateDemoData` 只赋值生成清单里的集合） |

结论：班委端是「没有演示数据」，辅导员端是「演示数据不全面」。本计划把生成器收敛成**一套参数化的演示工作流**，两端共用，按产品形态决定「一个班」还是「八个班」。

## 1. 目标与边界

- **目标**：任意一端首次体验时，侧边栏每个可见业务页打开都有内容，不出现「空壳页」；班委端演示数据严格只有一个班。
- **不改变真实数据模型**：演示记录继续走现有的 `source='demo'` 标记与 `clearDemoData` 通路。
- **不伪造审计类数据**：操作日志（`logs`）、AI 对话（`conversations`）、草稿（`drafts`）不生成演示内容，避免「看起来真的操作过」。
- **演示班不与真实班混用**：演示班禁止局域网同步、禁止导出正式交接包（后者已有）。

## 2. 任务清单

| ID | 优先级 | 任务 | 落点 | 改法 | 验收 | 成本 |
|---|---|---|---|---|---|---|
| DM-1 | P0 | 生成器参数化（单班 / 多班两套 profile） | `utils/demo.js`（`generateDemoData`） | 选项扩展为 `{ studentCount, classCount, classNames, seed }`：`classCombos` 按 `classCount` 截取；支持显式传入班级名（班委端用工作区名）；默认保持现状（240 人 / 8 班 / 固定 seed），输出确定性不变 | 同一 seed 下，多班 profile 的输出与当前逐字节一致（快照测试）；单班 profile 只产生 1 个 `class` 值 | M |
| DM-2 | P0 | 班委端「演示班级」开箱有数据 | `CadreWorkspaceSetup.vue`、`cadreWorkspace.js`、`utils/demoWorkspaceFlow.js` | 选「演示班级」创建工作区成功后，立即调用单班生成（1 班、约 40 人、班级名 = 工作区名、覆盖全部业务模块），并打 `source:'demo'` 标记；生成失败则回滚工作区并提示，不留下「有班无数据」的半成品 | 全新安装 → 创建演示班级 → 首页 KPI、名单、考勤、谈话、成绩等页面都有内容，且所有学生 `class` 只有工作区那一个班 | M |
| DM-3 | P0 | 班委端演示数据管理入口 | `views/Home.vue`（`DemoWorkspaceCard` 的 `!singleClass` 门禁）、`components/home/DemoWorkspaceCard.vue`、`utils/demoWorkspaceFlow.js` | 单班且 `workspace.source==='demo'` 时显示演示管理卡；文案改为单班口径（「重新生成本班演示数据 / 清除演示数据」）；清除只清演示记录并保留工作区（回到空班） | 班委端首页能重新生成与清除；清除后名单为空但工作区仍在；真实班不显示该卡 | S |
| DM-4 | P0 | 辅导员端补齐空壳模块 | `utils/demo.js`、`utils/demoState.js` | 为 `graduate / alumni / policy / feedSources / feedItems / workSummaries / reviewRounds / partyMeetings / seatPlan` 生成演示数据；`attachments` 挂 3–5 份小体积演示附件（证书图 1、照片 1、文本/PDF 1–2，均 ≤100KB，走现有附件桶与清理通路）；同步调整 `DEMO_CLEARED_COLLECTIONS` / `_OBJECTS` 划分与 `tests/demo.test.js` 的划分断言 | 侧边栏每个可见业务页在演示模式下都有数据；`validateDemoData` 增加「每个生成集合非空」的断言；划分测试同步更新 | M–L |
| DM-5 | P1 | 演示数据与 AI / 统计口径 | `utils/demoMask.js`、`ai-core/*`、`utils/studentProfile.js` | 新增集合纳入 `demoMask`；确保 AI 问答能引用演示数据（问「演示数据里 3 班有多少人」能答）；不把演示记录混入「真实数据体检」的警告 | 演示模式下 AI 能回答基于演示数据的统计；数据体检不把演示记录报成异常 | S–M |
| DM-6 | P1 | 入口与边界收敛 | `components/startup/Onboarding.vue`、`components/CommandPalette.vue`、`apps/cadre/CadreSyncCenter.vue`、`utils/cadre/*` | ① 首次引导在班委端改为「创建一个演示班级」（先生成工作区再灌单班数据），不再生成 8 个班；② 命令面板的「生成演示数据」按端区分文案与规模；③ 演示班的工作区禁止开启同步（入口禁用 + 主进程拒绝），并提示「演示班仅本机体验」；④ **普通导出（Excel/CSV/打印）不禁**，只禁正式交接包 `.ewclass` 与同步 —— 演示的意义之一就是体验导出 | 班委端首次引导生成后只有一个班；演示班点同步被明确拒绝；演示班能正常导出 Excel 报表；命令面板文案两端正确 | S–M |
| DM-7 | P2 | 生成与清除的安全流程统一 | `utils/demoWorkspaceFlow.js`、`utils/demo.js`（`clearDemoData`） | 生成前确认 + 自动备份沿用现有流程；清除前确认，明确「只删演示数据、真实数据不动」；班委端清除不删除工作区 | 拒绝备份时仍可继续但需二次确认；清除后真实记录零变化（测试断言） | S |
| DM-8 | P2 | 演示数据自检扩展 | `utils/demo.js`（`validateDemoData`）、`tests/demo*.test.js` | 校验：单班 profile 的班级唯一、每生班级一致、宿舍/课表/考勤引用到的学生都存在、附件引用的记录存在、毕业/校友姓名不与在读重名 | 两套 profile 的自检在生成后强制跑一次（开发态），CI 快照测试覆盖 | S–M |

## 3. 执行顺序与依赖

1. **DM-1 先行**：所有后续任务都依赖参数化后的生成器；做完先用快照测试证明多班输出没变。
2. DM-2 → DM-3 是班委端「能用」的最短路径，可在 DM-4 之前独立发布。
3. DM-4 与 DM-5 可并行（不同文件），但 DM-5 依赖 DM-4 的集合清单。
4. DM-6 依赖 DM-1/DM-2（单班入口）；DM-7 可与 DM-3 合并一批。
5. DM-8 与各批同步补，不单独排期。

## 4. 测试与验收

- 快照：多班 profile（默认 240/8）生成结果与当前版本逐字段一致；单班 profile 固定 seed 生成结果稳定。
- 结构：单班 profile 下 `new Set(students.map(s => s.class)).size === 1`；每个生成集合非空；所有外键（学生 id / 姓名）可解析。
- 清除：清除演示数据后，非演示记录数量与内容不变；班委端工作区保留。
- 边界：演示班同步请求被拒；演示班导出正式交接包被拒（已有）；真实班不出现「生成演示数据」入口。
- 页面冒烟：按侧边栏逐个域打开，断言首屏有内容（可用现有视觉/组件测试脚手架）。
- 每批：定向测试 + `npm run lint && npm run typecheck && npm run typecheck:strict` + 全量 `npm run test:run`；UI 批次双端视觉检查。

## 5. 风险与注意

- **校友重名**：`demoState.js` 的注释已经踩过一次坑（旧往届生残留会污染按姓名解析）。DM-4 生成 alumni 时姓名必须与在读学生去重，并且 `studentByName` 仍优先在读；自检里加断言。
- **附件体积**：演示附件要小（几 KB 级），且走现有的 IndexedDB 附件桶与清理通路，不能随「导出备份」无限增长。
- **单班假设**：班委端生成器必须复用工作区班级名，避免出现「工作区叫机械2401、学生 class 是别的名字」导致筛选为空。
- **首次引导顺序**：班委端必须先有工作区再生成数据；生成失败要能回滚工作区，不能留下半成品。
- **确定性**：保持固定 seed 与现有随机序列，避免每次生成导致视觉基线/快照测试抖动。

## 6. 已确认决策（2026-10-28）

1. **单班演示规模：40 人**（一个班，宿舍按现有容量分组，余数进混宿池）。
2. **演示附件：3–5 份小体积样本**（证书图 1、照片 1、文本/PDF 1–2；均 ≤100KB），走现有附件桶，随「清除演示数据」一起清理。
3. **演示班导出边界：只禁「正式交接包 `.ewclass`」与局域网同步**；Excel / CSV / 打印等普通导出保持可用 —— 演示本来就要让用户看到导出效果，需要防的是把演示数据当作真实材料交出去。
