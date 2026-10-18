# 辅导员工作平台 · v2.5.3 优化打磨计划（待确认）

> 状态：**计划草案，等你确认后再逐批开工**。
> 目标：按你的反馈收敛任务页日历、放大班级卡片，再做包体积与视觉/文案一致性收口。
> 执行规则与 v2.5.2 一致：每批先补失败测试或源码守卫，再实现；批末跑聚焦测试 +
> 完整 `npm run verify`；涉及外壳 / 导航 / AI / 弹层时跑 `npm run smoke`；通过后单独提交，
> 再进下一批。

## 背景与基线

- 当前版本 2.5.2 已发布；工作区干净。
- 本轮新反馈：
  - 工作任务日程表不需要周视角，只留月视图 + 议程即可。
  - 辅导员约 300 名学生、≤10 个班；班级卡片偏小、画面显空，卡片需要一些形状。
- 已知证据：
  - `Tasks.vue` 默认周视图，`calendarGrid.js` 同时维护 `weekCells / weekTitle / WEEK_CELL_LIMIT`。
  - `ClassGrid.vue` 用 `repeat(auto-fill, minmax(200px, 1fr))`：班少时留下空列、卡片偏小。
  - `ClassCard.vue` 仍是纯矩形，且残留 `hover translateY(-2px)` 上浮。
  - `main.js` 全量注册 293 个 Element Plus 图标。
  - `vendor-element` 是首屏最大 chunk（gzip 约 249KB）。

## 批次总览

| 顺序 | 主题 | 预估 | 是否本轮做 |
|---|---|---|---|
| A | 任务页去掉周视图，只留月视图 + 议程 | 小 | 必做 |
| B | 日历选中态与键盘可达 | 小 | 必做 |
| C | 班级卡片放大与形态 | 中 | 必做 |
| D | 图标按需注册 + 空图标护栏 | 中 | 必做 |
| E | vendor-element 首屏瘦身复查 | 中 | 建议做 |
| F | 全站 hover 位移清零复查 | 小 | 必做 |
| G | 失败 / 空态口径统一 | 中 | 建议做 |
| H | 三页深浅色视觉回归快照 | 中 | 建议做 |
| I | OCR core 非 LSTM 精简（可选） | 大 | 可选，另行确认 |
| J | 完整验收 | — | 必做 |

---

## 批次 A：任务页去掉周视图，只留月视图 + 议程

**理由**：右侧议程已经承担"当天 + 未来 7 天 + 未排期 + 全部"的近期视角，
月视图负责"这个月大概长什么样"，周视图与议程重复，去掉后页面更简单。

**改动**：

- A1 `Tasks.vue` 删除周/月切换、`viewMode / isWeekView / viewUnit`，日历固定月视图。
- A2 `stepRange` 只做 ±1 月；`goToday` 保持重置光标与选中日。
- A3 `calendarGrid.js` 删除 `weekCells / weekTitle / WEEK_CELL_LIMIT`，保留 `monthCells / monthTitle / WEEKDAY_LABELS / MONTH_CELL_LIMIT / dayText`。
- A4 删除周视图相关 CSS（`calendar-grid--week`）。
- A5 更新 `calendarGrid.test.js / tasksView.test.js` 与相关守卫。

**验收**：任务页只有月视图 + 议程；翻页、回到今天、点日期联动议程/弹窗均不回退。
**Checkpoint**：`refactor(tasks): 去掉周视图，只留月视图与议程`

## 批次 B：日历选中态与键盘可达

**改动**：

- B1 日历格加 `'calendar-cell--selected': cell.dateStr === selectedDate`。
- B2 选中格一圈低调品牌描边（`--accent-line`），与"今天"圆形日期标识并存。
- B3 补 `.calendar-cell:focus-visible` 描边。
- B4 更新 `tasksView.test.js`：钉住选中态、focus-visible、today 与 selected 可同时成立。

**验收**：点日期后该格有选中标识；今天与选中日可区分；Tab 能聚焦、Enter 更新议程。
**Checkpoint**：`polish(tasks): 日历选中日可见并可键盘到达`

## 批次 C：班级卡片放大与形态

**现状与根因**：`ClassGrid` 用 `auto-fill minmax(200px,1fr)` —— 班少时留下空列、卡片窄；
`ClassCard` 是纯矩形小卡，且残留 hover 上浮。

**改动**：

- C1 `ClassGrid`：`auto-fill` 改 `auto-fit`，`minmax(200px,1fr)` 提到 `minmax(260px,1fr)`，gap 16px。班少时卡片自动拉宽填满。
- C2 `ClassCard` 增加"班级身份"：按班名稳定取一个低调色，画成顶部 4px 色条 + 班名左侧色点，一排卡片各有辨识度。
- C3 卡片加一个 40px 圆环（纯 CSS conic-gradient 画男女比或关注占比），替代一部分纯文字 chips —— 这是"形状"，不引图表库。
- C4 卡片加大内边距与主数字字号，信息密度更适合 ≤10 个班的一屏。
- C5 去掉 `.class-card:hover` 的 `translateY(-2px)`，只留边框/底色反馈。
- C6 首页「我的班级」统一改用 `ClassCard`（或视觉对齐），不再用小的 class-pill。
- C7 更新 ClassGrid / 主题令牌 / 相关源码守卫，保持单根 div。

**验收**：3~10 个班时卡片填满且不拥挤；每班有稳定色标识；男女/关注一眼可读；hover 不上浮。
**Checkpoint**：`polish(class): 班级卡片放大并加身份形态`

## 批次 D：图标按需注册 + 空图标护栏

- D1 把"用到的图标名"从 `iconNames.test.js` 抽成共享清单（脚本生成 + 测试校验）。
- D2 `main.js` 改为只注册清单里的图标。
- D3 补空图标护栏：扫描结果里的图标名不在注册清单里即失败。
- D4 `npm run verify` + `npm run smoke`，对比首屏 bundle。

**Checkpoint**：`perf(bundle): 图标按需注册并加空图标护栏`

## 批次 E：vendor-element 首屏瘦身复查

- E1 排查整包引入 / 全局注册 Element Plus 的入口。
- E2 收敛为按需；确已按需则记录证据并优化剩余明显大头。
- E3 `npm run check:bundle` 首屏 gzip 只降不升。

**Checkpoint**：`perf(bundle): 收敛 Element Plus 首屏引入`

## 批次 F：全站 hover 位移清零复查

- F1 全库扫 `translateY(...)` / `scale(`，筛出非按钮、非图标微交互的卡片/行上浮（含 ClassCard）。
- F2 逐处收敛为背景/边框反馈，保留按钮按压。
- F3 扩展 `motionQuiet.test.js` 钉成守卫。

**Checkpoint**：`polish(ui): 清除业务页残留的上浮动效`

## 批次 G：失败 / 空态口径统一

- G1 盘点 AI 失败、导入失败、备份/恢复失败、更新失败、发送失败等提示。
- G2 统一成"一句话原因 + 一个动作"，保留现有能力不回退。
- G3 补源码守卫：失败必须有可点动作或明确下一步。

**Checkpoint**：`polish(ux): 统一失败与空态的口径`

## 批次 H：三页深浅色视觉回归快照

- H1 写 `scripts/visual-snapshot.mjs`：Chrome CDP 截首页 / 任务 / AI 三页，浅色 + 深色。
- H2 存基线到 `tests/visual-baseline/`，提供 `--update` 刷新基线。
- H3 加 npm script `visual:check`（可选门禁，不进 `verify`）。

**Checkpoint**：`test(visual): 新增三页深浅色视觉回归快照`

## 批次 I（可选）：OCR core 非 LSTM 精简

- `resources/ocr/core` 去非 LSTM core，约省 23MB 安装包；先补行为测试再删。
- 不并入本轮自动执行，确认后再单独排期。

## 批次 J：完整验收

- J1 完整 `npm run verify`。
- J2 完整 `npm run smoke`。
- J3 检查工作区无 dist / release / .tmp-probe 等产物。
- J4 汇总每批提交、测试结果与遗留事项。

## 确认口径

确认后按 A → J 顺序逐批实施；每批通过后单独提交再进下一批；除非遇到测试失败且无法安全修复、
产品语义歧义、或触碰授权 / IPC / CSP / OCR / 模型信任边界，否则全部批次完成后才停止。
