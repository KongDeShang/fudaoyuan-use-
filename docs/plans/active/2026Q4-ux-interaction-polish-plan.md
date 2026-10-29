# 2026Q4 · UX / 交互 / UI 质感提升计划

- 状态：**待确认（未开工）**
- 计划版本：v1.0
- 日期：2026-10-29
- 基线：`v5.1.0`（`package.json`）；分支 `master`
- 输入：深读项目 + 四组 skill 审计（`ux-heuristics`、`ui-ux-pro-max`、`improve-ui`、`fixing-accessibility`）
- 范围：进行中反馈层、巨文件拆分与 token 漂移治理、视觉基线审计、交互手感
- 非目标：配色/字体体系重做、架构改动、SQLite/LAN/同步协议、移动端、授权商业化
- 关联：`AGENTS.md`、`DESIGN.md`、`docs/architecture/dual-product-boundaries.md`、`styles/tokens.css`

## 0. 现状结论（审计基线）

UX 基础评分为 **8/10**。已达标且不再改动：表单提交 `saving` 态 + 双击防抖、删除三要素确认 + 撤销、空态三步引导、Ctrl+K 命令面板与键盘导航、`prefers-reduced-motion`、axe 扫描 16 页 + 对比度 + ARIA 测试。

扣分集中在一条：**异步动作的「进行中」反馈不完整**；「高级感」差距在交互手感与视觉层级，而非配色体系。

## 1. 目标

1. 所有异步动作（导出 / 解析 / 打包 / 生成）都有可见的进行中反馈，杜绝「点了之后一片安静」。
2. 把 6 个 1300+ 行组件拆开，并把随手写死的间距/字号/圆角收回 `tokens.css`。
3. 用视觉基线快照做证据驱动的 UI 审计，不靠猜。
4. 在现有设计体系上补一层克制的「手感」：hover 抬升、按下反馈、数字等宽对齐、单一主 CTA。

## 2. 改动类别与双产品影响

| 批次 | 类别 | 是否影响两端 | 说明 |
|---|---|---|---|
| A 反馈层 | 共享业务能力 | 是（共享组件） | 两端行为一致，无需 edition 判断 |
| B 巨文件拆分 | 共享业务核心 | 是 | `Settings.vue` / `StudentProfileDrawer.vue` 两端复用，拆分需双端回归 |
| C 视觉审计 | 共享 UI | 是 | 修复漂移同样作用于两端 |
| D 手感层 | 共享 UI | 是 | 只动样式与共享组件，不引入产品判断 |

原则：不新增颜色/字体/圆角体系，只复用 `tokens.css` 现有令牌；不在业务页散写 `isCadre` / edition 判断。

## 3. 任务分解

### 批次 A · 统一进行中反馈（P0，收益最大）

| ID | 任务 | 落点 | 验收 |
|---|---|---|---|
| A-1 | 抽一个统一「进行中」入口（优先复用 `ElLoading` + 按钮 `loading`） | 新 `utils/busyFeedback.js` 或复用既有 `ElLoading` 封装 | 统一 API，可测 |
| A-2 | 一键 PDF 导出加进行中反馈 | `Students.vue` 的 `pdf` 分支、`utils/exportSheets.js` `exportPrintPDF` | 点击后立刻有「正在生成 PDF」，完成后 toast；双击防抖 |
| A-3 | Excel 解析阶段加反馈 | `components/import/ImportDialog.vue`（`readTable` 前后） | 解析期间有「正在读取表格」，失败有可读错误 |
| A-4 | 核对其余异步导出是否都已覆盖 loading | `classArchive` / `materialsPackage` / `backupFlow` / `diagnostics` | 逐项列清单，缺的补上 |
| A-5 | 组件测试钉住「进行中」行为 | `tests/components/*` | 断言 loading 出现、结束、防抖 |

### 批次 B · 巨文件拆分与 token 收口（P1）

| ID | 任务 | 落点 | 验收 |
|---|---|---|---|
| B-1 | 拆 `Settings.vue`（1568 行） | 各栏迁到 `components/settings/` 既有子组件 | 文件缩小，行为不变，相关测试通过 |
| B-2 | 拆 `StudentProfileDrawer.vue`（2136 行） | 画像/风险/行动/时间线拆为子组件 | 同上 |
| B-3 | 其余大文件按需拆（`Students`、`CadreCollab`、`ImportDialog`） | 各自 views/components | 只拆不动语义；`allViewsMount` 全绿 |
| B-4 | 硬编码间距/字号/圆角换成 tokens | 上述拆分文件 | `themeTokens` 静态测试扩面，扫出硬编码即失败 |

### 批次 C · 视觉基线审计（P1，证据驱动）

| ID | 任务 | 落点 | 验收 |
|---|---|---|---|
| C-1 | `npm run visual:update` 建基线（双端、浅/深、1366/1920） | 视觉快照 | 基线可复现 |
| C-2 | 对 6 个巨文件对应表面跑 `improve-ui` 审计（契约 + 运行时 + 唯一改法三证） | 审计报告写入 `design-plans/` | 无证据的候选一律丢弃 |
| C-3 | 修复有证据的漂移（每处一个独立提交） | 相关组件 | `visual:check` 通过 |

### 批次 D · 手感层（P2）

| ID | 任务 | 落点 | 验收 |
|---|---|---|---|
| D-1 | 行/卡片 hover 改「抬升 + 阴影微增」，点击给 90–120ms 按下反馈 | `tokens.css` 过渡 + 共享组件 | 深浅色一致；`motionQuiet` 不回归 |
| D-2 | 数字统一等宽 + 右对齐（复用 `--font-mono`） | 表格/统计卡 | 成绩、考勤、资助数字对齐 |
| D-3 | 每个视图只保留一个 primary CTA，其余降为 `plain`/文字按钮 | 各视图页头操作区 | 主次层级清晰 |

## 4. 执行顺序与依赖

```text
批次 A（反馈层，独立）
  → 批次 B（拆分，先 Settings → 再 Drawer → 其余）
  → 批次 C（在 B 之后跑基线 + 审计）
  → 批次 D（手感层，可与 C 并行，最后统一走查）
```

- A 独立可先行，收益最高、风险最低。
- B 是 C 的前置（拆完再审计更有意义）。
- D 与 C 可并行，但 D-3 涉及多视图，建议在 B 之后做避免反复。

## 5. 门禁与完成定义

- 每批：定向测试 → `npm run verify` → 涉 UI 跑 `visual:check` → 双端组件回归 → 更新本计划状态 → 独立提交并推送。
- 样式/交互改动不得引入新的硬编码颜色/字号/间距（以 `themeTokens` 静态测试为准）。
- 拆分只做「搬 + 拆」，不夹带行为改动；行为改动单独提交并补测试。
- `prefers-reduced-motion`、深浅色、1024/1366/1920 与 125%/150% 是硬验收项。

## 6. 风险与回滚

| 风险 | 应对 |
|---|---|
| 巨文件拆分夹带行为回归 | 先拆不动语义；靠 `allViewsMount` + 组件测试兜底；逐文件拆、逐文件提交 |
| 视觉改动主观、易来回改 | 以 `visual:check` 快照为唯一判据，改前建基线、改后对比 |
| 反馈层改动影响两端 | 共享组件两端一致，无 edition 分支；双端冒烟各跑一遍 |
| 手感层引入动画抖动 | 只动 transform/opacity，不用宽高动画；reduced-motion 下关闭 |

## 7. 待确认

- 批次 A 是否作为首个独立批次先做？
- 批次 B 的拆分范围是否从 `Settings` 与 `StudentProfileDrawer` 开始（其余三个放第二小批）？
- 批次 C 是否接受「跑 `visual:update` 刷新基线」这一写操作（快照属于测试资产）？
- 批次 D 的「高级感」程度是否以本计划列出的三处为限，不扩展配色/字体？

## 8. 执行记录

| 日期 | 批次 | 结果 |
|---|---|---|
| 2026-10-29 | 计划编写 | 基于四组 skill 审计产出本计划，未动业务代码 |
