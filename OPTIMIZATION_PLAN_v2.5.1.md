# 辅导员工作平台 · v2.5.1 候选优化计划（发布瘦身 / 首屏 / 门禁）

> 生成：2026-10-17  
> 状态：**R0–R2 与 P1 已执行并通过验证；P2–P4 延后**
> 项目根：`D:\edu-workbench`  
> 建议先执行：**R0 → R1 → R2 → P1**。本文件保留原计划，文末记录本次执行结果。

---

## 0. 基线与结论

本计划来自 2026-10-17 的项目通读与实跑检查，重点解决四类已经有证据、收益确定的问题：

1. **门禁回退**：`npm run typecheck:strict` 当前失败，CI 与发布脚本没有拦它。
2. **安装包重复携带 OCR 运行库**：Vite 已把 OCR API 打进渲染层，`resources/ocr` 又携带运行资源，但生产依赖里的 `tesseract.js / tesseract.js-core` 仍被 electron-builder 整体带入。
3. **首屏预加载偏重**：政策附件才用得到的 PDF.js chunk 被首页预加载；部分全局抽屉/演示数据也可延迟。
4. **大型文件与数据页继续治理**：在不破坏现有 5015 个测试的前提下，先补行为测试再拆文件、统一列表批量体验。

### 当前实跑基线

| 检查 | 结果 |
|---|---|
| `npm run lint` | 通过 |
| `npm run typecheck` | 通过 |
| `npm run test:run` | 281 个测试文件、5015 个用例全部通过 |
| `npm run build` | 通过 |
| 覆盖率 | Statements 92.96% / Branches 84.48% / Functions 84.17% / Lines 92.92% |
| `npm run typecheck:strict` | **失败** |
| strict 存量 | 265 个受检文件中 208 个有存量错误，共约 4255 个 |
| 棘轮回退 | `src/renderer/src/utils/useViewState.js` 出现 19 个 implicit any 错误 |

### 开工前置事实

当前工作区已有一批 v2.5.0 未提交改动。本计划**不把这批改动与新优化混在一起**，先建立提交边界。

---

## 1. 执行路线总览

| 顺序 | 批次 | 主题 | 预估 | 是否建议本批执行 |
|---|---|---|---|---|
| R0 | 工作区收口 | 固化当前 v2.5.0 改动边界 | 0.5 小时 | 必做 |
| R1 | 门禁修复 | 修复 strict 回退，CI / release 加闸门 | 0.5 天 | 必做 |
| R2 | 包体止血 | 未引用素材移出 `public/`，OCR 依赖去重 | 0.5 天 | 必做 |
| P1 | 首屏瘦身 | PDF 懒加载修正、bundle 护栏、全局组件延迟 | 1–1.5 天 | 建议做 |
| P2 | OCR 资源精简 | 删除非 LSTM core，补同步脚本与真机验证 | 0.5–1 天 | 打包后验证 |
| P3 | 数据页体验 | 批量范式统一、滚动恢复、剩余表格虚拟化 | 2–3 天 | 下一迭代 |
| P4 | 结构治理 | 行为测试先行，拆 Settings / AI / store 大文件 | 3–5 天 | 单独排期 |
| P5 | 中长期 | 分集合存储、照片迁移、SMTP 加密、签名/自建更新 | 另行立项 | 本计划不实施 |

**推荐确认口径**：先执行 **R0–R2 + P1**；完成并打出验证包后，再决定是否继续 P2。P3/P4 不与包体修复混在同一个提交里。

---

# R0 · 工作区收口（不改业务行为）

## R0-1 固化当前 v2.5.0 改动

**现状**

`git status` 中已有 v2.5.0 的导航、锁屏、表格、工作台、设置页、测试等改动。若直接开始包体优化，后续很难判断某个测试失败来自旧改动还是新改动。

**做法**

1. 先按现有 v2.5.0 主题整理提交，建议边界：
   - 锁屏 / 启动链路；
   - 导航 / 命令面板 / 快捷键；
   - 表格 / 批量交互；
   - 工作台 / 设置页；
   - 测试与计划文档。
2. 若暂时不细拆，至少先形成一个明确的 `v2.5.0 WIP` 提交或安全分支。
3. R1 开始前重新跑一次：
   - `npm run lint`
   - `npm run typecheck`
   - `npm run test:run`

**验收**

- 新优化开始前，工作区只剩本计划文件或干净工作区。
- 后续每个批次都能单独回滚。

**风险**

- 不提交就开工，包体/懒加载改动会与当前 v2.5.0 改动互相污染。

---

# R1 · 类型门禁修复（必须先做）

## R1-1 修复 `useViewState.js` strict 回退

**文件**

- `src/renderer/src/utils/useViewState.js`
- `tests/useViewState.test.js`

**做法**

只补 JSDoc 类型与局部泛型形状，不改运行逻辑：

- 给 `plainClone(value, fallback)`、`plainObject(value)`、`stateFromSettings(...)`、`snapshotState(...)`、`sameJson(...)`、`persistState(...)`、`schedulePersist(...)`、`useViewState(domain, defaults)` 补参数与返回值类型。
- 对 settings/viewState 的索引使用 `Record<string, any>` 或更窄的 `Record<string, unknown>`。
- 保持当前白名单持久化语义：只保存 `defaults` 声明过的键。

**验收**

- `npm run typecheck:strict` 通过。
- `npm run test:run -- tests/useViewState.test.js` 通过。
- 全量 `npm run test:run` 通过。

**回滚**

该批只加类型，不改运行逻辑；若出现问题，回滚该单文件提交即可。

---

## R1-2 把 strict 棘轮接入 CI 与发布脚本

**文件**

- `.github/workflows/ci.yml`
- `scripts/release.js`
- `package.json`

**做法**

1. CI 在 lint 后、测试前增加：
   - `npm run typecheck`
   - `npm run typecheck:strict`
2. `scripts/release.js` 的门禁段增加 strict 棘轮，避免“本地知道失败但发布脚本不拦”。
3. 将 `verify` 调整为：
   - lint；
   - 普通 typecheck；
   - strict 棘轮；
   - 全量测试；
   - build；
   - bundle 检查（P1 新增）。

**验收**

- CI 能在 strict 白名单文件回退时失败。
- 发布脚本不再只依赖开发者手动运行 strict。
- 当前 208 个未入列文件继续按棘轮策略逐步收敛，不一次性修 4000+ 存量错误。

---

# R2 · 发布包止血（OCR 去重 + 未引用素材）

## R2-1 移走两张未引用的锁屏大图

**现状证据**

以下两张图都在 `public/`，会被 Vite 原样复制进 `dist/`，但源码中没有引用：

- `src/renderer/public/lock_bg_campus_blueprint_v1.png`（约 1.53 MB）
- `src/renderer/public/lock_bg_campus_blueprint_v1_preview.png`（约 1.53 MB）

当前锁屏与预览实际使用的是：

- `lock_bg_dynamic.mp4`
- `lock_app_icon.png`

**做法（推荐）**

把两张蓝图稿移动到：

- `docs-archive/design-assets/lock/lock_bg_campus_blueprint_v1.png`
- `docs-archive/design-assets/lock/lock_bg_campus_blueprint_v1_preview.png`

不删除源稿，只把它们移出运行时 `public/`。

**新增护栏**

增加一个“大体积 public 素材必须被引用”的测试：

- 扫描 `src/renderer/public` 中大于 200KB 的文件；
- 在 `index.html`、`src/renderer/src`、`lock-preview.html` 中按文件名检索；
- 无引用且不在显式允许清单中则失败。

**验收**

- `dist/` 根目录不再出现两张 blueprint PNG。
- 现有锁屏视频、图标、头像路径测试全部通过。

---

## R2-2 将 `tesseract.js` 移为开发依赖，消除生产依赖重复打包

**现状证据**

渲染层通过动态 `import('tesseract.js')` 使用 OCR API，Vite 已将 API 与 worker 打包；生产运行时的 core / 语言包由 `electron-builder.yml` 的 `extraResources` 从 `resources/ocr` 携带。

但 `package.json` 中 `tesseract.js` 位于 `dependencies`，electron-builder 会因此把生产依赖整体带入：

- asar / app.asar.unpacked 中出现 `node_modules/tesseract.js`；
- 还会带入传递依赖 `tesseract.js-core`；
- 与 `resources/ocr` 形成重复运行库。

主进程源码没有 `require('tesseract.js')`，所以不应把它作为主进程生产依赖。

**改动文件**

- `package.json`
- `package-lock.json`
- `tests/builderConfigs.test.js`
- `scripts/verify-package.mjs`
- 可能新增：`tests/packageOwnership.test.js`

**做法**

1. 将 `tesseract.js` 从 `dependencies` 移到 `devDependencies`。
2. 保持 `@tesseract.js-data/chi_sim`、`@tesseract.js-data/eng` 为开发依赖；它们只用于同步/生成 `resources/ocr`。
3. 更新 lockfile。
4. 增加源码守卫：
   - `src/main/**` 不得 `require('tesseract.js')`；
   - OCR 入口仍只允许来自渲染层 `utils/docParser.js`。
5. 扩展 `verify-package`：
   - asar 解包后不得包含 `node_modules/tesseract.js/`；
   - 不得包含 `node_modules/tesseract.js-core/`；
   - 不得包含 `node_modules/@tesseract.js-data/`；
   - `resources/ocr/worker.min.js` 必须存在；
   - `resources/ocr/chi_sim.traineddata.gz`、`eng.traineddata.gz` 必须存在；
   - `resources/ocr/core` 中允许的 core 文件必须存在。

**验收**

- `npm run build` 通过。
- `npm run electron:build:win` 通过。
- `npm run verify:package -- release` 通过。
- 安装包中 OCR 只保留 `resources/ocr` 这一条运行时资源链。

**真机手工验收（必做）**

在打包后的 Electron 应用中断网验证：

1. 导入一张含中文的图片，OCR 能出文字；
2. 导入一份扫描版 PDF，能逐页识别；
3. 政策附件中的普通 PDF / Word / TXT 解析不受影响；
4. 控制台没有 corePath / worker 404。

**回滚**

若真机 OCR 找不到 core：保留代码改动，先恢复 `resources/ocr` 文件结构；只有确认“移依赖”本身导致问题时，才把 `tesseract.js` 移回 `dependencies`。

---

# P1 · 首屏与懒加载（建议本批执行）

## P1-1 修正 PDF.js 被首屏预加载

**现状证据**

`dist/index.html` 首屏预加载了 `vendor-pdfjs-*.js`：

- chunk 约 423 KB；
- gzip 约 130 KB；
- PDF worker 另约 1.24 MB，但 worker 本身没有首屏加载。

PDF.js 只应在政策附件、资料库、扫描件 OCR 等场景按需加载。

**改动文件**

- `vite.config.mjs`
- 可能拆分：`src/renderer/src/utils/docParser.js`
- 新增：`scripts/check-bundle.mjs`

**做法**

1. 先取消 `manualChunks` 中对 `pdfjs-dist` 的强制分组，重新构建检查 Rolldown/Vite 的自然 chunk 结果。
2. 若 PDF 仍进入首屏，再把 `docParser.js` 中无需重型库的纯文本函数拆出，例如：
   - `docText.js`：`extOf`、`truncateText`、`cleanPageText`、`unifyCompatIdeographs`、常量；
   - `docParser.js`：保留 PDF / Word / OCR 的动态加载与文件解析。
3. 保持 `pdf.worker` 继续通过 `?url` 动态创建，不改变 file:// 与 CSP 适配。

**验收**

- `dist/index.html` 的 modulepreload 中不再出现 `vendor-pdfjs`。
- 首页冷启动不下载 PDF worker。
- 打开 PDF 附件时才加载 PDF chunk / worker。
- 现有 `tests/docParser.test.js`、政策附件相关测试全部通过。

**回滚**

恢复 `vite.config.mjs` 的 pdfjs manualChunk；docParser 拆分若导致循环依赖，单独回滚拆分提交。

---

## P1-2 新增 bundle 预算与首屏依赖护栏

**新增文件**

- `scripts/check-bundle.mjs`

**接入**

- `package.json` 增加 `check:bundle`；
- `npm run verify` 在 build 后自动执行；
- CI 随 `npm run verify` 执行。

**检查内容**

1. 解析 `dist/index.html` 的 modulepreload 与 stylesheet。
2. 首屏 JS gzip 总和设置预算：
   - 初始建议阈值 **700 KB**（当前含 PDF 预加载，移除后预期明显下降）；
3. 首屏 CSS gzip 总和设置预算：
   - 建议 **100 KB**；
4. 首屏预加载不得包含：
   - `vendor-pdfjs`；
   - `vendor-xlsx`；
   - `vendor-mammoth`；
   - `tesseract`；
   - `pdf.worker`；
5. 单独输出最大 10 个 chunk 与首屏 gzip 总量，发布记录中可留存。

**说明**

预算脚本只检查构建产物，不替代运行时性能测试；它的作用是防止“某天 PDF/Excel/OCR 又悄悄进入首屏”。

---

## P1-3 延迟加载全局重组件

**目标组件**

- `src/renderer/src/components/CommandPalette.vue`
- `src/renderer/src/components/ShortcutHelp.vue`
- `src/renderer/src/components/student/StudentProfileDrawer.vue`
- `src/renderer/src/components/feedback/ErrorFeedbackPrompt.vue`
- `src/renderer/src/components/update/UpdateDialog.vue`
- `src/renderer/src/components/RecoveryPrompt.vue`
- `src/renderer/src/components/ai/AiChatPanel.vue`
- `src/renderer/src/components/ai/AiSelectionMenu.vue`

**做法**

1. 保留轻量快捷键监听与悬浮入口，内容组件使用 `defineAsyncComponent`。
2. 命令面板首次按 Ctrl+K 时加载。
3. 学生档案抽屉首次打开时加载。
4. 更新弹窗、错误反馈、恢复提示在首次需要时加载，或使用 `requestIdleCallback` 空闲加载。
5. AI 悬浮球保持常驻，但 `AiChatPanel` 首次打开抽屉时加载。
6. 更新 `tests/components/allViewsMount.test.js` 的挂载工具，等待异步组件稳定，避免新增一堆 unresolved component 噪音。

**特别注意：AI 会话模块**

`AiDock.vue` 目前静态引入 `chatSession.js` 的导出。如果只把 `AiChatPanel.vue` 改成异步，`chatSession.js` 仍可能留在首屏。需要二选一：

- 推荐：抽一个很轻的 `aiDockBus.js`，只放 `openRequest` 等跨入口信号；导出/清空会话按钮移入异步面板；
- 或暂时接受首屏仍加载 `chatSession.js`，本批只异步化模板组件，后续随 A3 拆分。

**验收**

- Ctrl+K、Ctrl+J、? / Ctrl+/ 的行为不变。
- 命令面板与 AI 首次打开只多一次可接受的短暂加载，并有空状态/loading。
- 所有视图挂载测试通过。

---

## P1-4 演示数据生成器改为按需加载

**现状**

`src/renderer/src/utils/demo.js` 约 1530 行 / 74 KB，被首页、引导页、命令面板静态引入。普通用户大多数时候不会生成示例数据。

**改动文件**

- `src/renderer/src/views/Home.vue`
- `src/renderer/src/components/startup/Onboarding.vue`
- `src/renderer/src/components/CommandPalette.vue`

**做法**

- 保留 `demoMask.js` 静态引入；
- `generateDemoData`、`clearDemoData`、`hasDemoData` 中真正重量的生成/清理逻辑改为点击时动态 `import('../utils/demo')`；
- 若需要首页立即显示“示例数据”标记，可把“是否 demo 模式”的判定保留为轻量工具或读 store 标记。

**验收**

- 生成示例数据、清除示例数据行为不变；
- demo 模式打码行为不变；
- 首页初始 chunk 不再静态包含完整演示数据生成器。

---

## P1-5 图标注册从“全量 293 个”收敛为“用到的图标”

**现状**

`src/renderer/src/main.js` 为支持 domain 中的字符串图标，注册了全部 Element Plus 图标。安全性没问题，但会把未使用图标也打进首屏。

**做法（推荐生成器方案）**

1. 新增脚本扫描：
   - 所有 `domains/*/domain.js` 的 `icon` 字段；
   - 所有 `.vue` 模板中出现的 Element Plus 图标名；
2. 生成 `src/renderer/src/iconRegistry.generated.js`；
3. `main.js` 只注册生成清单中的图标；
4. 增加测试：源码中出现但清单缺失的图标会失败。

**验收**

- 侧边栏、命令面板、AI、设置、按钮图标全部正常。
- `tests/iconNames.test.js` 与全部视图挂载测试通过。
- 后续新增图标时测试给出明确更新命令，而不是界面静默空图标。

**回滚**

若字符串动态图标无法被扫描完全覆盖，可临时恢复全量注册；生成器与测试保留，等后续补规则。

---

# P2 · OCR 资源精简（建议打包验证后做）

## P2-1 增加 OCR 资源同步脚本

**新增文件**

- `scripts/sync-ocr-resources.mjs`

**来源**

- `node_modules/tesseract.js/dist/worker.min.js`
- `node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz`
- `node_modules/@tesseract.js-data/chi_sim/4.0.0/chi_sim.traineddata.gz`
- `node_modules/tesseract.js-core/*`

**做法**

脚本只复制本项目允许的运行时文件，避免手工拷贝后 `resources/ocr` 与 node_modules 版本长期漂移。脚本应输出每个文件的大小与 sha256，方便发布记录核对。

---

## P2-2 第一阶段只删非 LSTM core（保守）

**现状**

`resources/ocr/core` 同时包含普通、SIMD、Relaxed SIMD 各自的 LSTM / 非 LSTM 变体，约 43 MB。当前创建 worker 使用的是 LSTM_ONLY，非 LSTM 变体不需要。

**第一阶段删除**

- `tesseract-core.wasm`
- `tesseract-core.wasm.js`
- `tesseract-core-simd.wasm`
- `tesseract-core-simd.wasm.js`
- `tesseract-core-relaxedsimd.wasm`
- `tesseract-core-relaxedsimd.wasm.js`

**保留**

- `tesseract-core-lstm.wasm(.js)` 兜底；
- `tesseract-core-simd-lstm.wasm(.js)` 主流机器；
- `tesseract-core-relaxedsimd-lstm.wasm(.js)` 现代机器。

预计 `resources/ocr/core` 减少约 23 MB。

**验收**

至少在两类机器上断网测：

- 一台支持 SIMD 的 Windows x64 机器；
- 一台较旧或虚拟环境机器（用于验证兜底 core）。

每项均验证图片 OCR 与扫描 PDF OCR。

---

## P2-3 第二阶段可选：只保留两套 core

真机确认稳定后，再评估是否删除 relaxed 或 baseline：

- 最保守组合：base-lstm + simd-lstm；
- 不再额外减少功能面，只处理 CPU 兼容覆盖。

这一阶段不在首次执行中默认开启。

---

# P3 · 数据页与批量体验（下一迭代，不与包体修复混做）

沿用 v2.5.0 计划中用户价值最高的 C 批，但重新排序：

## P3-1 批量范式统一

统一三套模式：

- `BatchBar`（新建，多页）；
- `RecordTable` / `BatchUpdateBar`（修改）；
- 个别页面自研批量条。

统一交互：

1. 空选中显示「选择」；
2. 选中后显示「已选 N 条」；
3. 支持全选本页 / 全选筛选结果；
4. 提交前复述影响数量；
5. 成功、部分失败、取消三种结果都给明确反馈。

优先页面：Scores、Psych、Discipline、Finance、Focus、Safety、Leave。

## P3-2 列表滚动位置恢复

`keep-alive` 保留组件状态，但不保证 el-table / 卡片列表滚动位置回来。

- 抽象 `useScrollRestore(stateKey)`；
- 离开页面前记录滚动容器；
- 返回时在数据渲染完成后的下一帧恢复；
- 筛选条件改变、显式重置时清空保存位置。

## P3-3 剩余大表虚拟化 / 分页

根据 `scripts/audit-ux.mjs` 优先处理：

- Scores；
- Psych；
- Discipline；
- Finance；
- Focus；
- Safety。

验收基准建议用本地生成的性能夹具：

- 3000 名学生；
- 5000 条成绩；
- 2000 条心理/预警/日志；
- 首屏渲染、筛选、分页、滚动、保存均不出现可感知冻结。

---

# P4 · 巨型文件拆分（行为测试先行）

## P4-1 先补三大组件行为测试

在拆文件前补测试，而不是拆完再靠挂载冒烟：

1. `Settings.vue`
   - 备份导出；
   - 加密备份；
   - 恢复出厂；
   - 锁屏 PIN / 找回码；
   - 更新前备份；
   - 存储目录信息。
2. `AiChatPanel.vue`
   - 流式输出；
   - 停止；
   - 错误提示；
   - 回滚；
   - 写入确认；
   - 模型 / 档位不足提示。
3. `Students.vue`
   - 新建 / 编辑 / 校验；
   - 照片；
   - 班级筛选；
   - 对比模式；
   - 保存失败提示。

## P4-2 再拆文件

建议顺序：

1. `Settings.vue`（当前约 2487 行）→ `components/settings/*`；
2. `AiChatPanel.vue`（约 1757 行）→ 消息列表 / 输入区 / 报告与写入卡片；
3. `chatSession.js`（约 1640 行）→ 意图路由 / 工具执行 / 叙述调度 / 会话状态；
4. `StudentProfileDrawer.vue` → 概要 / 学业 / 事务 / 记录时间线；
5. `appStore.js` → 内部 slice / 持久化 / 迁移 / 写入合并，对外 Pinia API 保持不变。

## P4-3 文件体量护栏

新增脚本检查：

- 普通逻辑文件建议 ≤500 行；
- Vue 组件建议 ≤400–600 行；
- 新增超过 800 行文件必须失败或显式加入短期例外清单。

护栏只拦新增/回退，不要求第一天把所有历史文件改完。

---

# P5 · 中长期事项（本批不实施）

这些事项方向正确，但不应与包体/首屏修复混在同一个发布里。

## P5-1 IndexedDB 分集合存储

当前以整库 blob 为核心，配合脏集合、防抖与影子数据降低写入成本。长期建议：

- 每个业务集合一个 object store；
- settings/logs/photos 分离；
- localStorage 只做小数据兜底；
- 照片从 localStorage 桶迁到 IndexedDB 或用户目录；
- 对外备份格式暂时保持 JSON，降低迁移成本。

## P5-2 SMTP 授权码加密存储

`src/main/smtpStore.js` 目前明文保存用户 SMTP 授权码。建议接入 Electron `safeStorage`：

- Windows 使用 DPAPI；
- macOS 使用 Keychain；
- Linux 使用 Secret Service / libsecret，失败时明确降级提示。

## P5-3 代码签名与自建更新源

- 使用机构代码签名证书；
- Windows 安装包签名；
- 签名后再评估 asar integrity fuses；
- 更新源从第三方 GitHub 代理迁到国内 OSS/COS/静态服务器；
- 使用版本化路径恢复差分更新。

## P5-4 锁屏说明与本地数据加密边界

设置页明确说明：PIN 是进入应用的屏幕锁，不是全盘数据库加密。若未来需要高敏场景，再单独设计“可选本地数据库加密”。

---

# 明确不做

本计划确认后，默认不做以下事情：

- 不引入后端、云同步或账号体系；
- 不改变 32 个域注册的产品结构；
- 不重做整体 UI / DESIGN 系统；
- 不改变授权码、试用、档位逻辑；
- 不改变模型下载、sha256 校验、模型目录结构；
- 不删除用户数据或备份；
- 不改更新 provider（签名与自建源属 P5）；
- 不在未签名前开启 asar integrity；
- 不顺手清理历史 release 日志或旧安装包，除非另行确认。

---

# 分批准入与验收命令

## R1 完成后

```bash
npm run lint
npm run typecheck
npm run typecheck:strict
npm run test:run
```

## P1 完成后

```bash
npm run lint
npm run typecheck
npm run typecheck:strict
npm run test:run
npm run build
npm run check:bundle
```

检查重点：

- `dist/index.html` 不预加载 PDF.js / xlsx / mammoth / tesseract；
- 首页、AI、命令面板、学生抽屉快捷键行为不变；
- PDF / Word / Excel 只在实际功能中按需加载。

## R2 / P2 完成后

```bash
npm run electron:build:win
npm run verify:package -- release
```

安装后断网手工验证：

- 图片 OCR；
- 扫描版 PDF OCR；
- 普通 PDF / Word / TXT 附件解析；
- 政策附件正文入库；
- 模型页不受 OCR 依赖调整影响。

## 每批共同要求

- 每批一个独立提交或一小簇主题提交；
- 每批完成后再进下一批；
- 如果测试需要更新，先说明“被测行为是否真的变了”；
- 不为消除一个测试而放宽安全检查、路径校验或 OCR 资源白名单。

---

# 预期收益

## 确定收益

- strict 棘轮恢复有效，CI/发布链能阻止类型门禁继续回退；
- 两张未引用的 1.5MB PNG 不再进入运行时产物；
- OCR 生产依赖不再与 `resources/ocr` 重复携带；
- PDF.js 不再随首页预加载；
- bundle 护栏能防止重型解析库未来重新进入首屏；
- 命令面板、快捷键帮助、学生档案抽屉、AI 会话引擎与演示数据生成器均改为触发后加载，首屏 JS gzip 从 497.4KB 降至 350.6KB。

## 体积方向

- R2 预计减少一份重复 OCR 运行库；
- P2 第一阶段预计让 `resources/ocr/core` 减少约 23 MB；
- 具体安装包减少多少以 electron-builder 产物和 `verify-package` 实测为准，不提前承诺固定 MB 数。

## 维护收益

- 大文件拆分前先补行为测试，降低“重构靠运气”的风险；
- OCR 资源来源脚本化，避免 node_modules 与 `resources/ocr` 漂移；
- 图标、素材、chunk 都有机器护栏，不再只靠人眼发现空图标/错素材/首屏变重。

---

# 需要确认的执行范围

请在下面四种范围中选一个：

1. **推荐：执行 R0–R2 + P1**  
   先把门禁、包体重复、首屏 PDF 预加载修好；风险低、收益明确。
2. **只执行 R0–R2**  
   只做发布前止血，不动懒加载结构。
3. **执行 R0–P2**  
   连非 LSTM OCR core 一起裁剪，但必须安排打包后真机 OCR 验证。
4. **调整范围**  
   请指出要删、增或延后的条目。

确认后再开工；未确认前不修改业务代码。
---

# 执行结果（2026-10-17）

## 已完成范围

- **R0 收口**：前序 v2.5.0 工作区改动已固化到基线提交 `087572d`（`v2.5.0: 收口导航锁屏表格与设置优化`）。
- **R1 strict 门禁**：
  - 修复 `src/renderer/src/utils/useViewState.js` 的 strict 类型回退；
  - `src/renderer/src/utils/batchSelection.js` 纳入 strict 棘轮（58/265 个文件保持零错误）；
  - CI、`scripts/release.js` 与 `npm run verify` 均接入普通类型检查和 strict 棘轮。
- **R2 public 素材止血**：
  - 两张未引用锁屏大图移到 `docs-archive/design-assets/lock/`，合计约 3.14MB，不再复制进 `dist/`；
  - 新增 `tests/publicAssets.test.js`，超过 200KB 的 public 文件必须有非注释引用。
- **R2 OCR 去重**：
  - `tesseract.js` 从 production dependencies 移到 devDependencies，并同步 package-lock；
  - 新增 `tests/ocrPackaging.test.js` 与安装包校验，禁止 asar / asar.unpacked 再携带 tesseract node_modules，同时要求 `resources/ocr` 的 worker、中英语言包、WASM core 齐全。
- **P1 首屏护栏与 PDF 懒加载**：
  - 移除 `pdfjs-dist` 的固定 `vendor-pdfjs` manualChunks 分组，保留动态 import 边界；
  - 新增 `scripts/check-bundle.mjs`，计算首屏静态 JS/CSS gzip，并禁止 PDF / XLSX / Mammoth / OCR worker 进入首屏。
- **OCR CSP 真机问题修复**：Electron 探针发现 tesseract.js 默认把本地 worker 包成 `blob:`，会被生产 CSP `worker-src 'self'` 拦截；已在生产本地 OCR 路径设置 `workerBlobURL: false`，开发模式仍保留默认 CDN/blob 路径。`tests/ocrParser.test.js` 已锁定该选项。
- **P1 全局重组件懒加载**（提交 `728489d`）：
  - `CommandPalette`、`ShortcutHelp`、`StudentProfileDrawer` 改为 `v-if + defineAsyncComponent`，Ctrl+K 等快捷键监听保留在常驻的 `App.vue`，关闭动画结束后再卸载；
  - `AiDock` 只保留轻量悬浮球与快捷键，新增 `utils/ai/dockBus.js` 传递打开信号，`chatSession`、`AiChatPanel`、`AiSessionMenu` 在首次打开 AI 抽屉或发起 AI 提问时加载；
  - 首页 AI 横条与选中文本浮层均改为动作触发时动态加载会话引擎；
  - 首屏护栏新增 AI、命令面板、帮助、学生抽屉等 chunk 禁入规则。
- **P1 演示数据生成器按需加载**（提交 `752aa13`）：
  - 新增轻量 `utils/demoState.js`，只承载演示集合划分、`isDemoRecord` 与 `hasDemoData`；
  - `Home.vue` 仍同步显示演示状态，但生成/清理函数在点击确认后动态 `import('./utils/demo')`；
  - `CommandPalette.vue` 与首次引导同样不再静态拉入约 1500 行生成器；
  - `demo.js` 继续 re-export 旧 API，现有调用与测试无需改导入路径；
  - 新增 `tests/demoState.test.js` 与 `tests/demoLazyLoading.test.js`，并将 `demoState.js` 纳入 strict 棘轮。

## 量化结果

- R2/PDF 修复后基线：`dist/index.html` 不再预加载 `vendor-pdfjs` 或 `pdf.worker`；当时首屏为 12 个 JS chunk，gzip **497.4KB**，2 个 CSS 文件 gzip **64.9KB**。
- P1 全局懒加载与演示数据拆分后的当前首屏：**8 个 JS chunk，gzip 350.6KB**（预算 700KB）；**2 个 CSS 文件，gzip 56.9KB**（预算 100KB）。
- 相对 P1 开始前，首屏 JS 减少 **146.8KB gzip（约 29.5%）**，CSS 减少 **8.0KB gzip（约 12.3%）**。
- 重型依赖仍会构建，但只在功能触发时下载：
  - PDF worker：`pdf.worker.min-*.mjs`；
  - PDF 主库 chunk：gzip 约 125KB；
  - XLSX chunk：gzip 约 155.7KB；
  - Mammoth chunk：gzip 约 91.8KB；
  - OCR API chunk：gzip 约 7.3KB，重资源走 `resources/ocr`；
  - AI 会话引擎 `chatSession`：gzip 约 71.4KB；
  - AI 聊天面板：gzip 约 17.8KB；
  - 学生档案抽屉：gzip 约 14.2KB；
  - 命令面板：gzip 约 5.6KB；
  - 演示数据生成器：gzip 约 15.8KB。

## 验证记录

- R2/PDF 阶段 `npm run verify`：通过；283 个测试文件、**5021** 个测试全部通过。
- P1 完成后再次执行 `npm run verify`：通过；**287 个测试文件、5034 个测试全部通过**，lint、普通类型检查、strict（60/267 个文件零错误）、构建、bundle 护栏均通过。
- P1 完成后执行 `npm run smoke -- smoke-dev`：当前代码的开发版两次启动、渲染、持久化均通过，Electron 44.4.5 / Chromium 152.0.7977.130。
- R2 阶段 `npm run electron:build:win`：通过。
- `node scripts/verify-package.mjs release`：通过；安装包内无重复 tesseract node_modules，`resources/ocr` 齐全，dist/main/preload 与工作区逐字节一致。
- R2 阶段 `npm run smoke -- release`：两次启动真实打包应用均通过，Electron 44.4.5 / Chromium 152.0.7977.130。注意：该 Windows 安装包构建于 P1 两个提交之前；P1 完成后尚未重新打正式安装包。
- 隐藏 Electron 断网探针（http/https 全部阻断，`networkRequests=[]`）：
  - 普通 PDF 文本解析：`HELLOPDF123`；
  - PDF 页面渲染后 OCR：`HELLOPDF123`；
  - 中文图片 OCR：`OCR测试123`，置信度 93；
  - 未发生 worker/core/语言包网络回退。

## 本次未做（保持小步提交边界）

- 图标全量注册清单收敛：当前仍全量注册 Element Plus 图标，需先生成使用清单并补空图标护栏，再单独提交；
- P2 的非 LSTM OCR core 精简；
- P3/P4 的大文件与数据页结构治理。

P1 推荐范围已完成。当前 `package.json` 版本仍为 `2.5.0`；现有 `release/` 中的 2.5.0 安装包不是 P1 完成后的新包。若准备正式发布 v2.5.1，应先重新执行 Windows 打包与安装包校验，再单独做版本号、更新说明与发布收口。
