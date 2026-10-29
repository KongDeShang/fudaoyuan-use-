# 2026Q4 · UX / 交互 / UI 质感提升计划

- 状态：**全部完成（S/A/E/B/C/D，2026-10-29）**
- 计划版本：v1.1
- 日期：2026-10-29
- 基线：`v5.1.0`（`package.json`）；分支 `master`
- 输入：深读项目 + `ux-heuristics` / `ui-ux-pro-max` / `improve-ui` / `fixing-accessibility` 四组 skill 审计
- 范围：进行中反馈层、表单提交交互、巨文件拆分与 token 收口、视觉基线审计、交互手感、前置安全快修
- 非目标：配色/字体体系重做、架构改动、SQLite/LAN/同步协议、移动端、授权商业化
- 关联：`AGENTS.md`、`DESIGN.md`、`docs/architecture/dual-product-boundaries.md`、`styles/tokens.css`

## 0. 现状结论（审计基线）

UX 基础评分为 **8/10**。已达标且不再改动：

- 表单提交 `saving` 态 + 双击防抖（`EditorModal`）
- 删除三要素确认 + 红色确认键 + 撤销（`confirmDanger` / `useCrud`）
- 表单草稿自动保存（`useFormDraft`，600ms 防抖）
- 空态三步引导、Ctrl+K 命令面板与键盘导航、`prefers-reduced-motion`
- axe 扫描 16 页 + 对比度 + ARIA + token 静态测试

扣分集中在一条：**异步动作的「进行中」反馈不完整**；表单有 `scroll-to-error` 与 change 触发校验，但缺错误摘要与焦点/aria 收口；「高级感」差距在交互手感与视觉层级，而非配色体系。

## 1. 目标

1. 所有异步动作都有可见进行中反馈，杜绝「点了之后一片安静」。
2. 表单提交交互再收一层：错误摘要、焦点管理、错误 aria 关联。
3. 把 6 个 1300+ 行组件拆开，随手写死的间距/字号/圆角收回 `tokens.css`。
4. 用视觉基线快照做证据驱动审计，不靠猜。
5. 在现有设计体系上补一层克制的手感：hover 抬升、按下反馈、数字等宽对齐、单一主 CTA。
6. 顺手清掉已确认的安全快修（nodemailer 升级、官方源审计入发布清单）。

## 2. 改动类别与双产品影响

| 批次 | 类别 | 是否影响两端 | 说明 |
|---|---|---|---|
| S 安全快修 | 发布配置 / 依赖 | 是 | 依赖升级两端共用；不引入 edition 判断 |
| A 反馈层 | 共享业务能力 | 是（共享组件） | 两端行为一致 |
| E 表单交互 | 共享业务能力 | 是 | `EditorModal` / `useCrud` 两端复用 |
| B 巨文件拆分 | 共享业务核心 | 是 | `Settings.vue` / `StudentProfileDrawer.vue` 两端复用 |
| C 视觉审计 | 共享 UI | 是 | 修复漂移同样作用于两端 |
| D 手感层 | 共享 UI | 是 | 只动样式与共享组件 |

原则：不新增颜色/字体/圆角体系，只复用 `tokens.css` 现有令牌；不在业务页散写 `isCadre` / edition 判断。

## 3. 任务分解

### 批次 S · 前置安全快修（独立，与 A 并行）

| ID | 任务 | 具体改法 | 工作量 | 验收 |
|---|---|---|---|---|
| S-1 | 升级 nodemailer | `package.json` 升到已修复版（审计报 3.0.0–10.1.3 的 `addressparser` 头注入）；`npm audit --omit=dev` 归零 | S | 生产依赖审计 0 中高危 |
| S-2 | 审计流程入发布清单 | `RELEASE_NOTES.md` / 发布脚本加一步 `npm audit --registry=https://registry.npmjs.org`（npmmirror 无 audit 接口） | S | 发布前有审计步骤记录 |
| S-3 | vite 升级 + undici 记录例外 | vite 升出 8.3.0–8.3.2；undici（jsdom/node-gyp 传递）写入 dev-only 例外清单 | S | 全量审计仅剩已记录例外 |

### 批次 A · 统一进行中反馈（P0，收益最大）

| ID | 任务 | 具体改法 | 工作量 | 验收 |
|---|---|---|---|---|
| A-1 | 统一「进行中」入口 | 新建 `utils/busyFeedback.js`：`withBusy(fn, { text })` 包 `ElLoading.service` + 按钮 loading 态，失败统一 toast | S | 一处实现，可单测 |
| A-2 | 一键 PDF 导出接反馈 | `exportPrintPDF` 调用点（`Students.vue` `pdf` 分支）用 `withBusy`；导出按钮 `:loading` + 防抖 | S | 点击即「正在生成 PDF」，完成/取消/失败各有反馈 |
| A-3 | Excel 解析阶段接反馈 | `ImportDialog` 的 `readTable` 前后用 `withBusy`（Worker 只防卡顿，不负责告诉用户「在解析」） | S | 大文件解析可见「正在读取表格」 |
| A-4 | 其余异步导出核对 | 逐项核对 `classArchive` / `materialsPackage` / `backupFlow` / `diagnostics` 的 loading 覆盖 | S | 输出覆盖清单，缺的补上 |
| A-5 | 组件测试钉住行为 | `tests/components/*` 断言 loading 出现、结束、防抖 | S | 行为有测试，不靠目测 |

### 批次 E · 表单提交交互深化（P1，直指「提交交互」）

| ID | 任务 | 具体改法 | 工作量 | 验收 |
|---|---|---|---|---|
| E-1 | 错误摘要条 | `EditorModal` 校验失败时顶部出「还有 N 处未填/不合规」，点击条目跳到对应字段（配合既有 `scroll-to-error`） | M | 长表单失败时能一眼看到全貌 |
| E-2 | 焦点管理 | 打开弹窗聚焦首个字段；校验失败聚焦首个错误字段并用 `aria-live` 播报 | S | Tab 顺序与焦点符合预期 |
| E-3 | 错误 aria 关联 | 校验失败给字段挂 `aria-invalid`，错误文案用 `aria-describedby` 关联（`fixing-accessibility` 合规） | S | axe 扫描仍全绿，且错误可被读屏读出 |
| E-4 | 提交成功反馈分级 | 轻操作用 toast，重操作（导出/生成）用带结果入口的反馈，避免一律 toast | S | 反馈与操作分量匹配 |

### 批次 B · 巨文件拆分与 token 收口（P1）

| ID | 任务 | 具体改法 | 工作量 | 验收 |
|---|---|---|---|---|
| B-1 | 拆 `Settings.vue`（1568） | 各栏迁到 `components/settings/` 既有子组件，`Settings.vue` 只留外壳与 tab 路由 | M | 文件缩小，行为不变，`settingsPanes` 测试通过 |
| B-2 | 拆 `StudentProfileDrawer.vue`（2136） | 画像/风险/行动/时间线拆为子组件，抽屉只做编排 | L | `studentProfileDrawer*` 测试通过 |
| B-3 | 其余大文件按需拆 | `Students` / `CadreCollab` / `ImportDialog` 拆出可复用子块 | M | `allViewsMount` 全绿 |
| B-4 | token 收口 | 拆出的文件里硬编码 `padding:10px 12px` 等换成 `--sp-*`、字号换 `--fs-*`、圆角换 `--r-*` | M | `themeTokens` 静态测试扩面，扫出硬编码即失败 |

### 批次 C · 视觉基线审计（P1，证据驱动）

| ID | 任务 | 具体改法 | 工作量 | 验收 |
|---|---|---|---|---|
| C-1 | 建基线 | `npm run visual:update`（双端、浅/深、1366/1920） | S | 基线可复现 |
| C-2 | improve-ui 三证审计 | 对 6 个巨文件对应表面出审计报告（契约 + 运行时 + 唯一改法），写入 `design-plans/` | M | 无证据的候选一律丢弃 |
| C-3 | 修复有证据的漂移 | 每处一个独立提交 | M | `visual:check` 通过 |

### 批次 D · 手感层（P2）

| ID | 任务 | 具体改法 | 工作量 | 验收 |
|---|---|---|---|---|
| D-1 | hover 抬升 + 按下反馈 | 行/卡片 hover 改 `translateY(-1px)` + 阴影微增，点击 90–120ms 反馈；只动 transform/opacity | S | 深浅色一致，`motionQuiet` 不回归 |
| D-2 | 数字等宽右对齐 | 表格/统计卡数字统一 `--font-mono` + 右对齐 | S | 成绩/考勤/资助数字对齐 |
| D-3 | 单一主 CTA | 每个视图只保留一个 `primary`，其余降 `plain`/文字按钮 | M | 页头操作区主次清晰 |

## 4. 执行顺序与依赖

```text
批次 S（安全快修，独立）  ┐
批次 A（反馈层，独立）    ├─ 可并行，先做
批次 E（表单交互，独立）  ┘
  → 批次 B（拆分，Settings → Drawer → 其余）
  → 批次 C（B 之后跑基线 + 审计）
  → 批次 D（手感层，与 C 并行，最后统一走查）
```

- S / A / E 三者独立、可并行，且都不碰视觉体系，建议先合为一轮收口。
- B 是 C 的前置；D 与 C 可并行，但 D-3 涉及多视图，建议放在 B 之后。

## 5. 提交粒度与命名

- 每个 ID 一个提交；拆分类改动「搬 + 拆」与「行为改动」分开提交。
- 提交前缀：`feat(ux)` / `refactor(ui)` / `fix(a11y)` / `chore(deps)`；正文写明前后对比或验收命令。
- 禁止把「批次 S + A + E」合成一个巨型提交。

## 6. 门禁与完成定义

- 每批：定向测试 → `npm run verify` → 涉 UI 跑 `visual:check`（或 `--update`）→ 双端组件回归 → 更新本计划状态 → 推送。
- 样式/交互改动不得引入新的硬编码颜色/字号/间距（`themeTokens` 静态测试为准）。
- 拆分只做「搬 + 拆」，不夹带行为改动；行为改动单独提交并补测试。
- `prefers-reduced-motion`、深浅色、1024/1366/1920 与 125%/150% 是硬验收项。

## 7. 风险与回滚

| 风险 | 应对 |
|---|---|
| 巨文件拆分夹带回归 | 先拆不动语义；`allViewsMount` + 组件测试兜底；逐文件拆、逐文件提交 |
| 视觉改动主观易反复 | 以 `visual:check` 快照为唯一判据，改前建基线、改后对比 |
| 反馈层/表单改动影响两端 | 共享组件两端一致，无 edition 分支；双端冒烟各跑一遍 |
| 手感层动画抖动 | 只动 transform/opacity，不用宽高动画；reduced-motion 下关闭 |
| 依赖升级（S 批次） | 一次一个包、读 changelog、前后各跑一次绿套件，锁文件 diff 逐条看 |

## 8. 待确认（决策清单）

- [ ] S / A / E 是否作为首轮「交互与安全收口」并行先做？
- [ ] B 的拆分是否先 `Settings` 与 `StudentProfileDrawer`，其余三个放第二小批？
- [ ] C 是否接受「跑 `visual:update` 刷新基线」这一写操作（快照属测试资产）？
- [ ] D 的「高级感」程度是否以 D-1~D-3 为限，不扩展配色/字体？
- [ ] S-2 的官方源审计是否纳入发布脚本（会引入对 registry.npmjs.org 的网络依赖）？

## 9. 执行记录

| 日期 | 批次 | 结果 |
|---|---|---|
| 2026-10-29 | 计划编写 | 基于四组 skill 审计产出 v1.0，未动业务代码 |
| 2026-10-29 | 计划完善 | v1.1：新增批次 S 安全快修与批次 E 表单交互深化；补具体改法、工作量、提交粒度、决策清单 |
| 2026-10-29 | 批次 S | nodemailer ^10.3.1 与 vite ^8.3.5 已由并行工作提前升级（免动）；electron 44.4.5→44.10.0 修高危告警；发布脚本加 
pm audit --omit=dev（官方源）硬门禁；dev 例外清单 docs/audits/dev-audit-exceptions.md |
| 2026-10-29 | 批次 A | A-1~A-3/A-5 已由并行工作落地（busyFeedback + PDF/导入接入 + 测试）；本轮补 A-4：交接包导出（按钮 loading + 打包 withBusy）与诊断导出接入，接线测试扩到 4 条 |
| 2026-10-29 | 批次 E | E-1 错误摘要条、E-2 焦点管理已由并行工作落地；本轮补 E-3（aria-invalid/aria-describedby 收口 + 通过后清理 + 源码守卫测试）；E-4 反馈分级由 A 批次的导出结果提示承担，记录在案 |
| 2026-10-29 | 批次 B | B-1 Settings.vue 数据与存储整块搬进 settingsDataSection.js（1643→1253 行，157 测试绿）；B-2 StudentProfileDrawer 画像页签拆为 ProfileTabPane（样式随迁，103 测试绿）；B-3 其余大文件按需暂缓（记入审计）；B-4 拆出组件间距/字号/圆角收回 token + 静态守卫 |
| 2026-10-29 | 批次 C | 5.1.0 视觉基线刷新（140 张快照，diff 为版本串与 5.1 界面），visual:check 全绿 |
| 2026-10-29 | 批次 D | D-1/D-2 KPI 卡悬停抬升+按下反馈（u-lift，reduced-motion 关闭）、数字等宽（tnum）；D-3 主 CTA 审计结论：头部已收敛，无需改动（design-plans/2026-10-29-cta-audit.md） |
| 2026-10-30 | 批次 B-3 | Students.vue 花名册导出弹窗 → ClassArchiveDialog（1543→1454 行）；CadreCollab.vue 冲突台账 → CollabConflictLedger（1571→1521 行）；ImportDialog.vue 预演步骤 → ImportPreviewPane（1497→1309 行）；三处纯搬移，样式随迁，守卫口径随迁移更新 |`n| 2026-10-30 | 批次 D-3 落地 | Scores 页批量导入（成绩/综测）收进「更多」菜单，头部只剩一个主按钮；allViewsMount/importDialog 全套回归绿 |`n| 2026-10-30 | 收尾 | 全量 verify 通过（6338 测试 + 视觉 140 快照 + 双端构建） |
| 2026-10-29 | 批次 D 修正 | 悬停上浮改为**阴影抬升**（遵守 motionQuiet 全局动效降噪政策：普通卡禁止 transform 上浮）；按压反馈沿用 el-button 自带；全量 verify 通过（6338 测试 + 视觉 140 快照） |
| 2026-10-29 | 批次 A | 新增 `utils/busyFeedback.js`（withBusy 统一进行中反馈）；PDF 导出与 Excel 解析接入；补 busyFeedback 测试。verify 6321 通过 |
| 2026-10-29 | 批次 E | 新增 `utils/formErrors.js`（错误摘要）；EditorModal 加错误摘要条（role=alert）+ 打开聚焦首控件 + 校验失败聚焦首个错误字段；补 formErrors 测试。verify 6324 通过 |
| 2026-10-29 | 批次 S | nodemailer 升 10.3.1（生产审计归零）、vite 升 8.3.5；RELEASE_GUIDE 补官方源审计步骤与 dev-only 例外清单（vitest/undici/内嵌 vite）。verify 6324 通过 |
| 2026-10-29 | 批次 B（首片） | Settings 纯逻辑拆分：tab 归一（`normalizeSettingsTab`）与设置日志白名单/去重（`settingsLog.js`）迁出 Settings.vue；补 settingsCatalog/settingsLog 单测并同步 settingsPanes 静态守卫。verify 6330 通过 |
| 2026-10-29 | 批次 B（二片） | 档案抽屉拆分「风险雷达」为 `StudentProfileRiskRadar.vue`（纯展示子组件，radar/radarShape 由父级传入），把 pf-radar/overall/dims 样式一并迁出。verify 6330 通过 |
| 2026-10-29 | 批次 A（补漏） | 班委导出中心 `.ewclass` 导出按钮接入进行中反馈（`:loading` + `exporting` 防重入），补足 A-4「其余异步导出核对」清单。verify 6330 通过 |
| 2026-10-29 | 批次 B（三片） | 档案抽屉拆分「行动段」为 `StudentProfileActions.vue`（纯展示子组件，ruleActions/nextActions 由父级传入，run-rule-action/jump-section 事件回传），把 pf-next/pf-rule-actions 样式一并迁出。verify 6330 通过 |
