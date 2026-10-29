# 2026Q4 辅导员端体验与性能批次计划

- 状态：**已完成（U-1～U-8 落地；U-9 结论为不拆抽屉，已记录）**
- 计划版本：v1.0
- 日期：2026-10-28
- 基线：v4.2.0（版本号已升、安装包仍为 4.1.0）；代码审计于 `a07e8a94`
- 分支：`codex/2026q4-batch-a-stabilization`
- 关联：`AGENTS.md`、`docs/architecture/dual-product-boundaries.md`、`docs/plans/active/2026Q4-cadre-collaboration-closure-plan.md`（D-7 与本计划 U-6 同改 `Attendance.vue`）

## 0. 背景

2026-10-28 的只读审计确认：辅导员端没有「功能没打通」级别的硬伤，欠账集中在三类 —— 数据安全（批量操作不可撤销）、性能浪费（隐藏页签与隐藏设置分区照样全量计算）、首用体验（空态没有下一步）。本计划只收这三类，**不按行数拆文件**。

## 1. 任务清单

行号以 2026-10-28 基线为准，实现时以符号为准。

| ID | 优先级 | 任务 | 落点 | 改法 | 验收 | 双端影响 | 成本 |
|---|---|---|---|---|---|---|---|
| U-1 | P1 | 批量登记可撤销 | `utils/batchEntry.js`（`applyBatchEntry` 落日志）、`views/Logs.vue`（撤销分支已有） | 落日志时补 `undoImport: { kind:'batch', collection, journal:{ addedIds: saved.map(r => r.id), updated: [] } }`，与 `Attendance.vue` 的批量登记同一形状；Logs 页无需新 UI | 谈话/获奖/成果/荣誉/任职任一页批量登记 30 条后，日志页出现「撤销这次修改」，点击后整批回滚、审计日志留痕 | 共享工具，班委端同样受益；两端的批量登记都要回归 | S |
| U-2 | P1 | 页签懒挂载 | `views/Scores.vue`（4 个 `el-tab-pane`）、`components/student/StudentProfileDrawer.vue`（全部页签） | 非首屏页签加 `lazy`；首屏保留预渲染避免闪动。抽屉的「跳转到某条记录」路径需在懒挂载下重新验证 | 只看学业成绩时，课程视图与综测/绩点的全量排名不计算；打开抽屉只看画像时，成绩页签的三张排名表不建表；`jumpToSection → scrollToRecord` 仍能定位 | 抽屉两端共用，班委端需回归打开档案 | S |
| U-3 | P1 | 设置页按需挂载 | `views/Settings.vue`（四个 `v-show` section）、`components/settings/SettingsAiPane.vue`、`components/model/ModelPanel.vue`（`onMounted` 的 `refresh/listTiers/scanHardware`） | 用 `visited` 集合做「首次进入才 `v-if` 挂载」；模型面板的加载失败提示不再在别的分区弹出 | 进入设置默认「个人资料」时，模型列表/硬件扫描/网络状态不发起；切到 AI 分区才初始化；其他分区不再出现模型错误提示 | 设置页两端共用，班委端需回归 | S–M |
| U-4 | P1 | 名单页按当前页聚合 | `views/Students.vue`（`recentDynamicsMap`） | 名单视图只对 `pagedStudents`（50 行）聚合；卡片视图沿用现有增量列表；或按需取并缓存 | 1000 名学生、1 万条记录下，改一条考勤后的名单页重算范围从全库降为当前页；最近动态内容与原来一致 | 共享视图，班委端回归 | S |
| U-5 | P2 | 成绩页空态给下一步 | `views/Scores.vue`（7 处 `EmptyState`）、`components/scores/CourseView.vue` | 无学生 →「去学生档案导入名单」；有学生无成绩 →「导入成绩 / 录入第一条」；未选专业 →「选择专业」 | 每种空态都能一键到达对应动作；在无学生时不再显示「该班暂无学业成绩」 | 班委端同样生效，需确认单班下不出现「选择班级」类文案（C-3 门禁覆盖） | S |
| U-6 | P2 | 考勤统计单遍化 + 空格禁用 | `views/Attendance.vue`（`heatGrid`、`heatLevel`、`statOf`、`openHeatCell`） | 一次遍历生成 `{countsByCell, recordsByCell}` 与全局最大值；`statOf` 收敛为一份计数；空热力格改 `disabled` 或非按钮，不再静默返回 | 一次考勤变动只扫一遍记录；空热力格不再表现为可点击 | **与班委计划 D-7 同文件**：先做统计单遍化，再做单班分支，合并成一批提交 | S–M |
| U-7 | P2 | 表格键盘可达 | `views/Students.vue`（名单 `@row-click`、`RowMore`）、`views/Scores.vue`（六张排名表的「查看 →」） | 「查看 →」换成真按钮/链接并 `@click.stop`；名单行内菜单增加「查看档案」；保持鼠标行为不变 | 纯键盘可打开学生档案与成绩明细；Tab 顺序合理 | 共享视图，班委端回归 | S |
| U-8 | P2 | 工作台 KPI 常驻 | `views/Home.vue`（`visibleKpiItems`、section 的 `v-if`） | 辅导员端与班委端统一：四张卡常驻、0 值显示 0 并给「去建第一条待办 / 去标记关注」的次级动作；或保留容器与空态说明 | 刚导入名单、尚无任何记录时，KPI 区仍存在且能指向下一步 | 两端首页共用，班委端已有常驻逻辑，需确认不重复渲染 | S |
| U-9 | 可选 | 档案抽屉拆分 | `components/student/StudentProfileDrawer.vue`（2220 行） | U-2 落地后评估：若懒挂载已解决性能，则只拆「导出」与「记录编辑」两块；拆页签组件需同步迁移拖拽与跳转协议 | 拆分后单文件 < 1200 行，行为与现在一致（组件测试 + 视觉检查） | 共享组件，双端回归 | M |

## 2. 明确不做

- **不为行数拆** `Settings.vue`（真问题是 U-3 的 `v-show`）、`ImportDialog.vue`（四步状态机，拆开要跨组件传大量状态）、`AiMessageList.vue`（纯展示、消息上限 200）。
- 不新增统计口径。落点里出现的聚合一律复用现有 `buildContext` / `studentProfile` / `useDashboard`。
- 不碰 B6 系列：strict 存量、E2E 硬门禁、口径清理按原计划推进；本计划发现的重复口径（`Students.vue` 与 `useDashboard.js` 各写一份 focus/crisis 去重、`Home.vue` 自算本周考勤）只登记给 B6-3，不在本计划里改。

## 3. 执行顺序与依赖

1. **U-1 → U-2 → U-3**：都是 S，收益立刻可见，按此顺序三批。
2. U-4 可紧随 U-3（都是「别为没显示的数据算」）。
3. U-5 / U-7 / U-8 可并行，各自独立视图。
4. U-6 与班委计划 D-7 合并为一批，先性能后单班分支。
5. U-9 在 U-2 上线并观察一个版本后再决定是否开工。

## 4. 测试与门禁

- 每批：定向测试 + `npm run lint && npm run typecheck && npm run typecheck:strict` + 全量 `npm run test:run`；UI 批次加视觉检查（双端）。
- 新增用例建议：
  - U-1：批量登记 → 日志页撤销 → 记录回滚、日志仍可追溯；
  - U-2：页签懒挂载后 `scrollToRecord` 仍定位（组件测试）；
  - U-3：进入设置默认分区时不调用 `listTiers/scanHardware`（mock 断言零调用）；
  - U-4：1000 学生 fixture 下聚合只覆盖当前页（计数断言）；
  - U-7：键盘 Enter/Space 能打开档案与成绩明细。
- 收口：`npm run verify` 全绿 + 双端构建 + 双端冒烟。

## 5. 风险与注意

- U-2 的 `lazy` 会让页签内容在首次切换时挂载，可能出现一次可感知的停顿；需要给页签加 loading 或在空闲时预挂载。
- U-3 的 `v-if` 会改变设置分区的挂载时机，任何依赖「挂载即注册」的全局监听需要迁到上层（检查 `ModelPanel` 的下载进度订阅）。
- U-8 改变首屏结构，涉及视觉快照；两端都要截图确认。
- 所有共享视图（`Students` / `Scores` / `Attendance` / `Home` / 抽屉 / 设置）改动后必须双端回归，班委端重点看单班文案与隐藏控件。

## 6. 开放问题（需产品确认）

1. U-2 的默认预渲染范围：只保留首个页签，还是保留「画像 + 记录」两个？（按打开抽屉的默认页签定）
2. U-8 的 0 值方案：常驻四张卡并标 0，还是保留「隐藏 0 值」但始终保留容器与空态说明？
3. U-9 是否随本计划一起排期，还是等 U-2 上线后再评估。
