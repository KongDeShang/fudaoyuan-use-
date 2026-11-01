# 全项目深度审查报告（2026-11-02 · v5.5.0 候选基线）

- 仓库：`D:\edu-workbench`，版本 5.5.0（候选 `d7201fab`；三套产物已构建、未上传 Release）
- 规模：源码 **121,252 行** / 687 个 `.js|.vue|.ts` / 584 个测试文件 / 30 个 E2E 文件 / 43 个静态守卫 / 39 个业务视图 / 41 个域
- 方法：只读。四路并行子审计（架构、UX、安全、性能门禁）+ 主笔独立复核；**本文每条都附 `file:line` 或实测输出**。
- 已有质量基线（`docs/audits/2026-11-02-release-artifacts-v5.5.0-candidate.md`）：单测 6448 通过 / 13 跳过；E2E 48/48；视觉 144/144；AI 门禁 100%；生产依赖审计 0；三包逐字节校验通过；`check-docs`/`check-landing`/`tsc` 本轮独立复跑全绿。

## 0. 总体判断

**工程底座成熟**：双产品边界、mutation 审计、同步协议、加密/备份/恢复、发布门禁、AI 评测都成体系，且门禁真实在拦（本轮抽查的 136 个 IPC handler 100% 走 `assertTrusted`；生产依赖 0 漏洞；路由 100% 懒加载；重库全部按需/瘦身引入）。**没有发现高危安全洞。**

真正要修的是三类「体系内漏洞」：

1. **写入绕过 mutation 的遗留路径**（数据面：班内不同步 + 审计缺失）；
2. **死代码与文档状态漂移**（误导下一个开发者/AI）；
3. **官方 roadmap 上未闭环的能力**（G-5/G-6/OS-2/OS-4/OS-5/P3-2/P3-4）。

## 1. P0 · 数据面必须修

### 1.1 宿舍页的嵌套记录写入绕过 mutation → 班内同步丢更新 + 操作日志无痕

| 位置 | 写入 | 后果 |
|---|---|---|
| `src/renderer/src/views/Dorm.vue:458-474` | 宿舍检查：`room.cleans.push` / 改同日记录后 `markDirty('dorm')` | **不同步**（dorm 靠 outbox 同步）+ 无审计 |
| `src/renderer/src/views/Dorm.vue:358-371` | 校外住宿档案：`room.ext[name] = {...}` | **不同步 + 无审计** |
| `src/renderer/src/views/Dorm.vue:528-547` | 安全记录新增/改：`room.safety.push` / 按下标赋值 | **不同步 + 无审计** |
| `src/renderer/src/views/Dorm.vue:556-565` | 安全记录删除：`room.safety.splice` | **不同步 + 无审计** |

佐证：班内同步**只从 `store.mutations.outbox()` 取操作**（`src/renderer/src/apps/cadre/cadreSync.js:31-48`），`cadreSyncCycle` 无快照兜底。因此这些写入只留在本机：班委在 A 电脑记了宿舍检查，B 电脑同步不到，且日志里查不到——违反 AGENTS.md §6「所有业务写入必须经过统一 mutation 层」。

同一模式的两处低一档（`settings` 不参与班内同步，只缺审计）：
- `src/renderer/src/views/Leave.vue:268-294` 自定义假期增删 → `settings.customHolidays` 直接 push/splice；
- `src/renderer/src/views/Tasks.vue:713-716` 例行清单 → `store.settings = {...}` 后 markDirty。

**修法**：给 mutation 层加 `updateRecord` 对嵌套字段（`cleans/safety/ext`）的 patch 支持，或把子记录提升为顶层集合；每处写入后补断言「outbox +1 / logs +1」。工作量 M。

### 1.2 三处孤儿组件（死代码 251 行）+ 一个空目录

| 文件 | 行数 | 全仓引用 |
|---|---|---|
| `src/renderer/src/apps/cadre/CadreConflictResolver.vue` | 56 | 0 |
| `src/renderer/src/apps/cadre/CadreHandoffCenter.vue` | 77 | 0（其「接收下发（只读）」因此是未接线能力） |
| `src/renderer/src/components/settings/SettingsDetailsPanel.vue` | 118 | 0 |

另：`src/renderer/src/domains/importCenter/` 是空目录（本地残留；git 不跟踪空目录，删掉即可）。

## 2. P1 · 工程与文档

### 2.1 计划文档「多真相」与状态漂移

- `docs/plans/active/` 有 **24 个文件**，其中「待确认」5 份、「执行中」5 份；`2026Q4-two-machine-acceptance-and-recovery-plan.md` 状态行仍写「待确认」，但文内 §5/§6 已有 A/B/C 与第二梯队完成记录（自相矛盾）；
- 5.x-continuation-plan §0 目标 2 明说「不再让多份待确认计划并行漂移」，实际未执行；
- **修法**：`docs/plans/active/README.md` 顶部声明「当前唯一执行计划 = 2026Q4-5.x-continuation-plan.md」，其余标 `superseded-by`；纯草稿移 `archive/drafts/`。工作量 S。

### 2.2 页面骨架覆盖不均（UX 一致性）

- 39 个视图中 **25 个用共享 `PageHeader`**；未用的 14 个：`Ai/Docs/Feeds/Health/HelpCenter/Home/ImportCenter/Logs/ModelHub/Policy/ReviewRoundPage/StudentProfilePage/Tasks/CompareView`。其中 `Tasks`(1128 行)/`Logs`/`Policy`/`Feeds` 是标准管理页，却各自写了页头——与「共享骨架」口径不一致（`Views` 对比见 `src/renderer/src/views/Tasks.vue` 头部）。
- 39 个视图中 30 个使用 `EmptyState`，9 个未用。
- 写死宽度仍存在于筛选控件（如 `src/renderer/src/views/Attendance.vue:22`、`Alumni.vue:14/18`），窄屏/150% 缩放下有挤压风险。
- **修法**：把 4 个管理页迁到 `PageHeader + ListToolbar`；筛选宽度改 `min-width + flex`；把「PageHeader 使用率」做成静态守卫（新增页面必须接骨架）。工作量 S–M。

### 2.3 巨文件（与「按需拆」批次）

>1000 行的 12 个文件：`utils/demo.js`(2021)、`apps/cadre/CadreCollab.vue`(1733)、`components/student/StudentProfileDrawer.vue`(1641)、`utils/dataSheets.js`(1371)、`components/import/ImportDialog.vue`(1332)、`views/Students.vue`(1306)、`components/startup/LockScreen.vue`(1288)、`ai-core/answerBuilders.js`(1275)、`views/Settings.vue`(1259)、`views/Tasks.vue`(1128)、`views/Home.vue`(1017)、`views/Attendance.vue`(1002)。
建议只拆前三个（demo 生成器可拆纯逻辑文件；CadreCollab 拆成员/设备/台账；Drawer 继续拆成绩与动态）。

### 2.4 维护性观察

- 43 个静态守卫 + 584 个测试文件：成本已高，建议每季度合并一次「文案/契约类」守卫（防止只增不减）；
- `strict-files.json` 棘轮清单很大，属于已接受的技术债，保持「只增不减」即可，不必本轮动。

## 3. P1 · 安全复核结果（本轮抽查，均为绿）

| 项 | 结果 |
|---|---|
| IPC 信任 | 136 个 `ipcMain.handle`，138 处 `assertTrusted`（含 diag 的包装器 `src/main/diag/index.js:185` 统一校验）→ **覆盖 100%** |
| BrowserWindow | `contextIsolation:true` / `nodeIntegration:false` / `sandbox:true`（`src/main/index.js:659-665`）；CSP 生产/开发双份（`:670-674`）；`will-navigate` + `setWindowOpenHandler` 全拦（`:684-697`） |
| 生产依赖 | `npm audit --omit=dev`（官方源）**0 漏洞**（实测） |
| 打包 | hidden sourcemap（不随包）、asar；权限白名单（G-8 已完成） |
| 路由懒加载 | 域路由 **100%** `() => import`（无 `component: 组件变量`） |

仍建议的关注点（非漏洞）：
- `src/preload/index.js` 暴露面约 185 个键，属大暴露面；建议按域再合并命名空间，减少渲染层可调 API 数量（防御性收窄）；
- 自签名到正式证书（G-6/X-3）：干净机 SmartScreen 提示仍在，属外部采购项。

## 4. 功能细化与加强（对齐官方 roadmap 与用户优先级）

官方未闭环（`docs/plans/active/2026Q4-5.x-continuation-plan.md` §3）：G-5（OCR/embedding 按需下载，卡托管）、G-6（publisherName/统一包 feed）、OS-2（RapidOCR）、OS-4（grammar）、OS-5（本地重排）、P3-2（语义检索）、P3-4（SQLite）。结合本轮审查，建议顺序：

| 优先级 | 加强点 | 现状/证据 | 建议 |
|---|---|---|---|
| **P0** | 班内同步真机签字 + 差异明细 | 25 场景清单就绪（`docs/operations/cadre-collab-two-machine-checklist.md`）；发布仍标「预览」 | 真机跑完回填 → `SYNC_ACCEPTANCE` 改「已真机验收」；同步页加「本机落后 N 条是哪几条」可跳列表 |
| **P0** | 冲突裁定体验 | 台账已有保留本机/对方/手动合并 | 加字段级并排 diff + 一键采用；整条冲突给记录摘要 |
| **P1** | 更新信任链演练 | 5.3.1 已修统一包更新路由；候选包自签名 | 干净机跑「辅导员/统一包/班干部」三条更新路径并留档（`scripts/release-walkthrough.md`） |
| **P1** | OCR 离线可用性 | tesseract 中文弱项（`utils/docParser.js`） | 先验证 RapidOCR（ONNX vs CLI），再替换；tesseract 保留兜底 |
| **P1** | 结构化写入（OS-4） | AI 写入靠解析 | 用 grammar 约束「写操作确认卡」JSON schema，灰度开关，失败回退现解析 |
| **P2** | 检索 | 黄金集 204 条、BM25 0.833（12 条合成集实测 recall/MRR 均 0.833） | 不急着上 embedding：先扩真实语料 + BM25 同义词/字段 boost 调参 |
| **P2** | 十万级基准（P3-4） | `bench:data` 有 `--scale 100000` | 用真实 5000–10000 学生数据跑一次，结果写进发布说明再决定 SQLite |
| **P2** | 首页「今天要做什么」 | 首页有 KPI/继续搭建 | 聚合预警/待办/评议截止为一条时间线 |
| **P3** | 导出/打印统一入口 | 各页各自实现 | 统一 `ExportMenu`（学生/成绩/考勤/评议） |

## 5. 需要用户决策

1. **1.1 嵌套写入收口**是否本轮做（增 mutation patch 能力 + 改 Dorm/Leave/Tasks，M 工作量，收益：同步正确性）；
2. **死代码**：删还是接线（尤其 `CadreHandoffCenter` 的「接收下发」是否要做成真功能）；
3. **文档收口**：是否同意 active/ 收敛为「一份执行计划 + archive」；
4. **roadmap 顺序**：真机签字与 G-6 证书都卡外部条件，谁先。

## 6. 审计附带信息

- v5.5.0 候选门禁全绿（单测 6448/E2E 48/视觉 144/AI 100%/审计 0），**未上传 Release**；
- 外部门槛（候选审计 §尚未完成）：GitHub Release 未创建；干净机双角色安装与三条更新路径未实测；班内同步 25 场景未签字；
- 本报告为只读审查，未改任何业务代码；四路并行子审计因单机 CPU 争抢未能在时限内产出，结论由主笔独立复核补齐。
