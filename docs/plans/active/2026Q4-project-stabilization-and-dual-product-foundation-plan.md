# 项目稳定化、双产品底座与体验收口计划

> 2026-10-25 后续决策：班委端采用共享 `App.vue` / `Settings.vue` 外壳（方案 B）；本计划中 `CadreApp.vue` / `CadreSettings.vue` 的历史实施要求已被 `docs/plans/archive/2026Q4-v3.3.1-stabilization-hardening-plan.md` 取代。班委端仍是独立安装、独立更新、独立 userData 的完整应用，功能与辅导员端一致，只保留单班和必要产品差异。
>
> 状态：**已完成（批次 A–E 完成；记录材料 v4 已合并；班委端更名「班干部工作平台」并统一到辅导员端外壳，v3.3.1 双产品已发布）**
>
> 编写日期：2026-10-25
>
> 编写基线：`feat/v3.1.2-settings` / `50e8916`；`package.json` 为 v3.1.1
>
> 上级约束：`AGENTS.md`、`DESIGN.md`、`docs/architecture/dual-product-boundaries.md`
>
> 关联计划：
> - `design-plans/2026Q4-local-class-cadre-workbench-plan.md`
> - `docs/plans/active/2026Q4-v3.2-materials-and-ux-plan.md`
> - `docs/decisions/2026Q4-data-store-options.md`
>
> 执行原则：本计划只规定执行顺序和质量门禁。未经用户明确批准，不修改业务代码；不得绕过 G1 决策直接开始局域网同步。

## 1. 结论

辅导员端已经具备成熟产品的骨架，主要问题不是缺少更多页面，而是：

1. 双产品规划已经成型，但产品配置、edition 路由、独立构建和独立数据目录尚未落地；
2. 业务写入仍有大量直接 store 修改，尚不足以承载增量同步；
3. 质量门禁存在“测试很强但命令不可信”的问题；
4. 同一反馈能力存在设置页新流程和错误弹窗旧 SMTP 流程两套实现；
5. 导入具备预览、去重、新字段审批和撤销，但尚缺导入前自动备份与严格批量原子提交。

因此本轮顺序必须是：

```text
基线收口
→ 质量门禁
→ 产品配置与 edition 骨架
→ 统一 mutation
→ 导入/导出安全
→ 班委端单班本地闭环
→ 局域网同步
→ UI 与发布收口
```

## 2. 当前证据

### 2.1 现有优势

| 项目 | 当前证据 |
|---|---|
| 测试 | `npm run test:run`：428 个测试文件、5856 项全部通过 |
| 覆盖率 | 行 93.18%、函数 85.78%、分支 82.43% |
| 视觉 | `npm run visual:check`：140 张快照通过 |
| Bundle | 首屏 JS gzip 354.9 KB，预算 700 KB；CSS 60.6 KB，预算 100 KB |
| 类型 | `npm run typecheck` 通过；strict 棘轮通过 |
| 静态边界 | `npm run check:static-policy`：30 / 30 通过 |
| 源码 lint | `npx eslint src tests scripts` 通过 |
| 持久化 | IndexedDB、localStorage 降级、影子库、写入代际和迁移留底已存在 |
| AI 安全 | AI 写入有提案、二次校验、人工确认、审计和回滚 |
| 诊断 | 已有诊断包、白名单、脱敏、错误证据日志和网络/启动日志 |

### 2.2 当前缺口

| 缺口 | 证据 | 影响 |
|---|---|---|
| 班委业务尚未开工 | 当前只有独立产品外壳、构建和空工作区骨架，尚未创建真实班级与业务页面 | 不能把“构建隔离完成”误当成“班委端产品完成” |
| Edition 尚未接入 | `domains/registry.js` 不接收 edition；`vite.config.mjs` 只注入版本 | 无法按产品过滤菜单、路由和能力 |
| 旧产品口径残留 | `featureFlags.js` 仍有 `role.cadre`“专业版受限账号” | 与“独立班干部工作平台”冲突 |
| G1 决策冲突 | G1 已签字暂缓 LAN sync；新班委计划又包含 LAN sync | 同步开发缺少新的正式授权 |
| 写入入口不统一 | 静态扫描约有 37 处直接修改 store 集合 | 无法可靠生成操作流水、冲突基线和 outbox |
| 同步元数据尚未全覆盖 | 主要业务页和批量录入已接入 mutation，但学生档案、批量修改、AI 写入与少量辅助流程仍有直接写入 | 不能开始增量同步 |
| 反馈入口不统一 | 设置页已使用新反馈包；`ErrorFeedbackPrompt.vue` 仍使用旧 `FeedbackDialog.vue` 和 SMTP | 同一产品出现两套反馈体验 |
| 导入前备份未落地 | 通用导入有预演和撤销台账，但未找到导入前自动备份步骤 | 不能直接复用为班委包导入 |
| 门禁命令失真 | `npm run lint` 被 `.agents` 下约 2.89 GB、36k 个生成文件拖垮 | `verify` 无法作为可信门禁 |
| 空测试命令 | `npm run test:unit` 指向只有 README 的 `tests/unit`，返回成功但未执行测试 | 容易误判已验证 |
| 文档检查失败 | `npm run check:docs` 有 8 处 `file:///D:/...` 链接未被检查器支持 | 文档门禁误报 |
| 版本索引过期 | `docs/README.md` 仍写当前发布 v2.16.2 | 新成员会使用过期状态 |

## 3. 先决决策

### D1. LAN 同步是否进入本轮

**建议默认：** 本轮先完成单班本地班委端和 `.ewclass` 文件交接；LAN 同步作为独立签字批次。

开工前必须选择：

- A. 接受建议：本轮不做 LAN sync，先交付可试点的单班本地闭环；
- B. 修改 G1：新增签字决策，明确本轮允许 LAN sync，并接受其安全、兼容和测试成本。

未完成 D1 时，禁止创建 `src/main/cadre/sync*.js`。

### D2. 设置页信息架构

当前源码已经收敛为四栏：

```text
资料 / 安全与数据 / AI / 关于
```

**建议默认：** 保持四栏，在当前结构内优化内容层级；不因视觉稿重新拆成五栏或六栏。若重新拆栏，必须先提供用户任务证据与新 IA 决策。

### D3. 班委首版边界

**建议默认：**

- 单班、本地工作区；
- 复用现有业务页面；
- 先支持完整/增量 `.ewclass` 导出；
- 辅导员端支持预览、备份、去重、新字段审批、导入和撤销；
- LAN 同步在 D1 完成后再进入。

## 4. 任务拆分

### 批次 A：基线收口与质量门禁

目标：在新增架构前，让工作区和验证命令可信。

#### A1. 隔离当前在途改动

- 类别：仓库治理，不影响两个产品行为。
- 动作：区分并提交/暂存当前未跟踪的架构文档、诊断代码、材料计划和既有 tracked 文档修改。
- 验收：
  - [x] `git status` 中不同主题的改动不再混在一起；
  - [x] 不覆盖或丢弃现有工作；
  - [x] 记录本计划基线提交。
- 验证：人工检查 `git status`、`git diff --stat`。
- 依赖：无。
- 规模：S。

#### A2. 修复 lint 误扫

- 类别：仓库治理。
- 预计文件：`.gitignore`、`eslint.config.mjs`。
- 动作：忽略 `.agents/**`；确认不会把其他工作区、构建产物或第三方 OCR 文件当源码扫描。
- 验收：
  - [x] `npm run lint` 不扫描 `.agents`；
  - [x] 源码 lint 错误为零；
  - [x] 不通过调高规则阈值掩盖问题。
- 验证：`npm run lint`。
- 依赖：无。
- 规模：S。

#### A3. 修正测试命令语义

- 类别：仓库治理。
- 预计文件：`package.json`、`tests/unit/README.md`。
- 动作：让 `test:unit` 真正运行现有单元测试，或删除该命令并在文档中统一使用 `test:run`。
- 验收：
  - [x] 测试命令不会在零测试文件时静默成功；
  - [x] 文档与实际命令一致。
- 验证：`npm run test:unit` 与 `npm run test:run`。
- 依赖：无。
- 规模：S。

#### A4. 修复文档门禁与版本索引

- 类别：仓库治理。
- 预计文件：`docs/plans/archive/2026Q4-alert-engine-depth-plan.md`、`scripts/check-docs.mjs`、`docs/README.md`。
- 动作：
  - 将 `file:///D:/...` 链接改为仓库相对链接；
  - 如保留绝对链接，检查器必须明确支持 `file:` 协议；
  - 更新 `docs/README.md` 的当前版本与当前计划入口。
- 验收：
  - [x] `npm run check:docs` 全部通过；
  - [x] 文档中的版本与 `package.json` 一致；
  - [x] 新计划在文档索引中可发现。
- 验证：`npm run check:docs`。
- 依赖：无。
- 规模：S。

#### A5. 统一反馈入口

- 类别：共享 UI / 反馈能力，影响两个产品。
- 预计文件：
  - `src/renderer/src/components/settings/SettingsAboutPane.vue`
  - `src/renderer/src/components/feedback/ErrorFeedbackPrompt.vue`
  - 新增 `src/renderer/src/components/feedback/SupportFeedbackDialog.vue`
  - 对应组件测试
- 动作：
  - 把设置页当前的邮箱、微信、截图、诊断包逻辑提取为共享反馈组件；
  - 设置页与运行期错误弹窗复用同一组件；
  - 错误弹窗预填当前错误；
  - 普通反馈不再出现 SMTP、验证码或授权码；
  - 旧的 SMTP 通道暂时保留在主进程兼容层，但不再作为主入口。
- 验收：
  - [x] 两个入口使用同一组件；
  - [x] 不填联系方式也可导出或复制；
  - [x] 诊断信息可关闭，关闭后包里确实不含诊断文件；
  - [x] 导出成功显示路径，失败保留表单内容；
  - [x] `Settings.vue` 和 `ErrorFeedbackPrompt.vue` 均有静态守卫。
- 验证：定向组件测试、`npm run test:static`、反馈 E2E、深色截图。
- 依赖：A1。
- 规模：M。

#### Checkpoint A：基线可验证

- [x] `npm run lint`
- [x] `npm run typecheck`
- [x] `npm run test:run`（411 个文件 / 5770 项）
- [x] `npm run check:docs`
- [x] `npm run check:bundle`
- [x] `npm run visual:check`（140 张）
- [x] Electron `npm run smoke`
- [ ] 人工确认反馈两个入口一致（待验收）

### 批次 B：产品身份与双产品骨架

目标：让两个产品能够独立构建、安装、更新和存储，但不增加班委业务。

#### B1. 建立单一产品配置

- 类别：共享架构 / 发布配置。
- 预计文件：新增 `src/shared/product-editions.json`、`src/shared/productEdition.js`、对应测试。
- 动作：
  - 定义 counselor / cadre 的 productName、shortName、appId、userDataName、releaseRepo、updateYml；
  - 提供唯一读取和校验入口；
  - 禁止组件硬编码产品身份。
- 验收：
  - [x] 两个 edition 的 appId、userData、更新源不相同；
  - [x] 非法或缺失 edition 在启动时明确失败；
  - [x] 现有辅导员端配置值保持不变。
- 验证：配置单测、`npm run check:docs`。
- 依赖：A1。
- 规模：M。

#### B2. Edition 感知的域和路由

- 类别：共享架构。
- 预计文件：`domains/registry.js`、`router/index.js`、域定义、注册测试。
- 动作：
  - `getDomains/getMenus/getRoutes/domainAt` 接受 edition；
  - 域通过 `editions` 声明可见性；
  - 辅导员端继续默认显示现有全部非隐藏域；
  - 不复制路由表。
- 验收：
  - [x] counselor 路由与菜单输出与当前基线完全等价；
  - [x] cadre 能过滤掉辅导员专属域；
  - [x] 未声明 editions 的域保持兼容。
- 验证：registry 单测、导航快照、两版构建。
- 依赖：B1。
- 规模：M。

#### B3. 独立构建与主进程入口

- 类别：共享架构 / 发布配置。
- 预计文件：
  - 新增 `src/renderer/cadre.html`
  - 新增 `src/renderer/src/entries/cadre.js`
  - 新增 `src/main/cadre.js`
  - 新增 `electron-builder.cadre.yml`
  - `vite.config.mjs`、`package.json`
- 动作：
  - 注入 `__APP_EDITION__`；
  - 建立 cadre 独立构建入口和打包配置；
  - `main/cadre.js` 只设置 edition 并复用共享主进程；
  - 独立安装包名、更新文件和 userData。
- 验收：
  - [x] 两个产品都能独立构建；
  - [x] 两版 package 的 appId、userData、更新源、安装包名不同；
  - [x] 不共享同一份数据库；
  - [x] 现有发布校验继续约束辅导员端。
- [x] NSIS 安装包生成通过。
- 验证：builder config 测试、两版 `vite build`、包内容检查。
- 依赖：B1、B2。
- 规模：M。

#### Checkpoint B：产品骨架

- [x] 辅导员端全量回归无行为变化
- [x] cadre 前端构建与 `win-unpacked` 产物生成
- [x] 两个安装包身份隔离
- [x] cadre NSIS 安装器与更新资产验证
- [x] 按“开工”指令采用 D1、D2、D3 默认方案；LAN sync 仍暂缓

验证证据（2026-10-25）：

- `npm run verify`：413 个文件 / 5782 项通过，严格类型棘轮通过；
- 辅导员端：`release/edu-workbench-3.1.1-setup.exe`、blockmap、`latest.yml` 生成，产物校验通过；
- 班委端：`release-cadre/class-cadre-workbench-3.1.1-setup.exe`、blockmap、`latest.yml` 生成，产物校验通过；
- 两端 `win-unpacked/resources/app-update.yml` 各自指向独立更新源；
- 班委包内 `name = class-cadre-workbench`、`main = src/main/cadre.js`；
- 两端严格打包冒烟通过，重启后本地存储仍在，标题分别为“辅导员工作平台”“班干部工作平台”；
- 本机 `D:` 盘会拒绝 NSIS 临时安装器和未打包 Electron 可执行文件；构建器已改为在系统临时目录完成 NSIS 产物后回填，最终发布目录不变。

### 批次 C：统一 mutation 与变更基础

目标：先让所有写入经过一个可测试出口，再考虑同步。

#### C1. 定义 mutation 契约

- 类别：共享数据层。
- 预计文件：新增 mutation 模块、类型声明、单测。
- 动作：
  - 提供 `createRecord / updateRecord / deleteRecord / restoreRecord / applyBatch`；
  - 返回 `operationId`、revision、变更摘要和审计结果；
  - 空修改不生成操作；
  - 保护敏感字段不进日志；
  - 支持当前产品的撤销能力。
- 验收：
  - [x] 相同输入返回稳定操作形状；
  - [x] `operationId` 唯一；
  - [x] 空修改无日志、无 revision 增长；
  - [x] 失败不产生半截操作。
- 验证：`tests/mutationContract.test.js` 13 项通过；真实 store 持久化接入由 C2 验证。
- 依赖：B1。
- 规模：M。

#### C2. 迁移 `useCrud`

- 类别：共享业务能力。
- 预计文件：`utils/useCrud.js`、`stores/actions.js`、对应测试。
- 动作：增删改全部改走 mutation；现有确认、日志、撤销文案保持不变。
- 验收：
  - [x] 所有 `useCrud` 页面行为不变；
  - [x] 编辑空修改不写日志；
  - [x] 删除仍可撤销；
  - [x] 记录缺失、集合不存在等失败路径不假成功。
- 验证：`tests/useCrud*`、页面组件测试、两版构建。
- 依赖：C1。
- 规模：M。

#### C3. 迁移剩余直接写入

- 类别：共享业务能力。
- 按文件组拆成四个独立任务，每个最多 5 个主要文件：
  - C3a：成绩、课程与导入新增课程；
  - C3b：考勤、请假、课表与日程；
  - C3c：谈话与政策归档；
  - C3d：学生档案、批量操作与其他长尾写入。
- 动作：
  - 禁止页面直接 `push/splice/Object.assign` 业务集合；
  - demo 数据生成保持隔离，不伪装为用户操作。
- 验收：
  - [x] 每批迁移后功能测试通过；
  - [x] 删除和撤销沿用统一语义；
  - [x] 不再新增用户页面直接集合写入；
  - [x] 静态守卫能定位例外。
- 验证：每批定向测试、`npm run test:run`、静态守卫。
- 依赖：C1、C2。
- 规模：多个 M。

当前进度：

- [x] C3a：成绩、课程视图、课程合并/归档以及成绩导入时新建课程；
- [x] C3b：考勤、请假、课表与日程；
- [x] C3c：谈话、政策导入/归档与通用批量录入；
- [x] C3d：学生档案、批量修改、学生合并、AI 确认写入、任务勾选与谈话回访。

C3d 验证证据（2026-10-25）：

- 定向回归 8 个文件 / 86 项通过；
- `npm run verify`：419 个文件 / 5807 项通过，类型、strict 棘轮、构建和 Bundle 通过；
- `npm run visual:check`：140 张快照一致；
- `npm run check:docs` 与 `npm run check:static-policy`（30 / 30）通过；
- Electron 冒烟通过：真实窗口渲染、存储可写，重启后数据仍在。

边界说明：C3d 完成的是用户页面与 AI 确认写入的 mutation 迁移。导入批量落库、旧数据迁移、恢复导入和演示数据生成不由本次“页面写入”覆盖，分别留在批次 D 与后续数据批次中处理；因此 Checkpoint C 仍不整体勾选。

#### C4. 建立独立 change-log / outbox 适配层

- 类别：协作数据层。
- 预计文件：新增 change-log、outbox、revision 模块与测试。
- 动作：
  - 不把现有用户可见、可裁剪的 `store.logs` 当同步流水；
  - 由 mutation 生成不可变变更条目；
  - 第一阶段只在内存/持久化快照中记录，不联网；
  - outbox 为未来同步准备；
  - 删除产生 tombstone 或独立回收站记录。
- 验收：
  - [x] 用户日志与同步变更分离；
  - [x] operationId 幂等；
  - [x] revision 单调；
  - [x] 删除可恢复且能区分“未删除/已删除”；
  - [x] 敏感字段不进入 change-log。
- 验证：幂等、重放、迁移、备份恢复测试。
- 依赖：C2、C3a–d。
- 规模：M。

C4 验证证据（2026-10-25）：

- mutation 生成独立 `syncState.changeLog` 与 `outbox`，用户可见、可裁剪的 `logs` 不再承担同步流水；
- 固定 `operationId` 重放不重复推进 revision、不重复追加 outbox；同一 ID 被不同操作复用时明确冲突；
- 批量写入带统一 `batchId`，整批重放保持幂等；
- change-log 只保存已脱敏字段差异和引用元数据，不保存敏感字段原值；
- 删除流水带 `deleted` 与 `versionId`，回收站恢复语义保持；
- 数据结构升到 v5，v4 旧库/旧备份只补空 `syncState`，业务数据不动；
- 备份往返保留独立流水；演示数据会清空同步流水，不污染示例工作区；
- `npm run verify`：422 个文件 / 5825 项通过；
- 两条 Electron E2E 通过：导入后 AI 查询、导出备份后跨实例恢复；
- 视觉 140 张一致，Electron 重启后持久化冒烟通过。

边界说明：`outbox` 当前只在本机记录待同步状态，不包含网络传输、设备认证或冲突协议；局域网同步仍受 G1 决策门控。

#### Checkpoint C：写入底座

- [ ] 目标业务集合全部经过 mutation
- [ ] 静态守卫发现直接写入即失败
- [ ] 两个产品均可离线写入和恢复
- [x] 现有 5825 项测试、视觉和 Bundle 门禁持续通过
- [ ] 人工评审 operationId、revision、tombstone 和 outbox 语义

### 批次 D：导入安全与 `.ewclass`

目标：先交付可替代网络传输的标准文件闭环。

#### D1. 导入前自动备份

- 类别：共享数据安全。
- 预计文件：导入宿主、备份流程、测试。
- 动作：确认导入前写入一份完整恢复点；备份失败则中止导入。
- 验收：
  - [x] 用户看不到“成功”但实际没有恢复点；
  - [x] 备份目录只增不改旧备份；
  - [x] 浏览器预览模式有明确降级提示。
- 验证：备份失败注入测试、文件系统集成测试、E2E。
- 依赖：C1。
- 规模：M。

D1 验证证据（2026-10-25）：

- 新增 `importRecovery.js`，复用完整备份 payload、主进程原子写、目录白名单和轮转规则；桌面版写入失败或 IPC 抛错时停在预览页，不触碰业务集合；
- 通用批量导入与政策附件入库都在第一次真实写入前创建恢复点；备份期间锁定关闭、返回、Esc 与重复提交；
- 空库导入也创建恢复点，不沿用自动备份的“空库跳过”；
- 浏览器预览必须二次确认，结果页再次明确没有恢复点；
- 备份失败注入、伪成功回包与接线守卫 10 项通过；导入相关定向回归 105 项通过；
- `npm run verify`：421 个文件 / 5817 项通过；
- `npm run visual:check`：140 张快照一致；
- 三条 Electron E2E 通过：待办批量导入、学生导入后 AI 查询、导入后跨实例导出/恢复。

#### D2. 原子导入批次

- 类别：共享数据层。
- 预计文件：`importRows.js`、`ImportDialog.vue`、mutation batch 模块。
- 动作：先在内存副本完成解析、校验、冲突和新字段审批，再统一提交。
- 验收：
  - [x] 任一阶段失败不改变正式数据；
  - [x] 多集合导入不出现半批成功；
  - [x] 重复提交同一 importBatchId 不重复写入；
  - [x] 整批撤销不依赖用户日志是否过期。
- 验证：故障注入、重复导入、断点/刷新恢复测试。
- 依赖：D1、C4。
- 规模：M。

D2 验证证据（2026-10-25）：

- `planRows` 在副本上复用 `mergeRows` 生成差异，计划阶段不改正式集合或学生名单；
- 成绩、新课程与目标集合写入放进同一个 `mutation.applyBatch`，任一操作失败时已执行步骤全部回滚；
- 每个操作使用稳定 `batchId + 序号` 作为 `operationId`，同一批次重放不重复写入；
- 新字段定义改为数据批次成功后才保存，失败路径不会留下半套字段；
- `syncState.batches` 持久化导入回退台账，`restoreImportBatch(batchId)` 可在用户日志被裁剪后继续撤销；导入中心会列出仅存在于本机台账的导入；
- 故障注入、整批回滚、幂等重放、持久化撤销与页面接线定向测试通过；
- `npm run verify`：423 个文件 / 5832 项通过；
- 三条 Electron E2E 通过：待办批量导入、学生导入后 AI 查询、导入后跨实例备份恢复；
- 视觉 140 张一致，Electron 重启持久化冒烟通过。

#### D3. 定义 `.ewclass` 包

- 类别：协作主进程能力。
- 预计文件：新增 package schema、创建/校验模块、主进程 IPC、测试。
- 动作：
  - manifest、schemaVersion、packageId、classId、来源设备、导出人、时间范围、模块清单、记录数、附件清单、SHA256SUMS；
  - 复用现有 ZIP 和原子写。
- 验收：
  - [x] 坏包、路径穿越、哈希不符均不进入业务层；
  - [x] 包格式版本不兼容时明确拒绝；
  - [x] 不含授权、密钥和模型文件。
- 验证：schema 单测、恶意包测试、跨平台路径测试。
- 依赖：C4。
- 规模：M。

D3 验证证据（2026-10-25）：

- `src/main/cadre/classPackage.js`：manifest、schemaVersion、packageId、classId、来源设备、导出人、时间范围、模块清单、记录数量、附件清单与 SHA256SUMS 的结构和校验；
- 包内只允许 `manifest.json`、`SHA256SUMS`、`data/<模块>.json` 三层固定路径；路径穿越、绝对路径、盘符和 `..` 直接拒绝；
- 逐项 SHA256 覆盖 manifest 与每个数据模块；篡改、缺失文件、清单不一致均拒绝进入业务层；
- schemaVersion 不兼容时明确拒绝；`license/key/model/llm/可执行文件` 等不得携带；
- `src/main/cadre/classPackageIpc.js` 复用现有 ZIP 与原子写，只接受 `.ewclass` 文件名并限制条目数与 200MB；
- preload 暴露 `classPackage.save`，渲染层经 `ebridge.saveClassPackage` 调用；
- 包 schema、恶意包、跨平台路径和 IPC 落盘定向测试通过；
- `npm run verify`：425 个文件 / 5842 项通过；
- Electron 冒烟通过，文档检查与 30 项静态边界通过。

#### D4. 辅导员端班级包导入

- 类别：共享业务能力 + 辅导员专属入口。
- 预计文件：导入对话框、Import Center、mutation batch、测试。
- 动作：预览新增/更新/建议删除/冲突/新字段；确认后按批次写入。
- 验收：
  - [x] 删除只作为建议；
  - [x] 重复导入幂等；
  - [x] 未知字段逐项批准；
  - [x] 可整批撤销；
  - [x] 导入报告含来源班级、设备、人和时间。
- 验证：E2E 全链路、原数据不变测试、撤销测试。
- 依赖：D1–D3。
- 规模：M。

D4 验证证据（2026-10-25）：

- 主进程 `class-package:open` 已实现：选文件 → 体积闸门 → 解 ZIP → 逐项 SHA256 校验 → 解析 manifest 与模块 JSON；
- 渲染层 `classPackageImport.js` 已实现只读预览与原子写入：新增/更新、同一 `packageId` 幂等、同班学生缺失关联记录的“建议删除”、学生模块未知字段逐项批准；
- 导入中心新增 `ClassPackageImportDialog`：先备份、显示来源与模块统计、逐项批准未知字段、确认后原子写入并生成持久化回退批次；
- 导入对话框入口 E2E 通过；核心链路由 IPC 与纯函数单测覆盖；
- `npm run verify`：426 个文件 / 5848 项通过；视觉 140 张一致；Electron 冒烟通过。

#### Checkpoint D：文件交接闭环

- [x] 普通 CSV/Excel 导入有自动恢复点
- [ ] `.ewclass` 可生成、校验、预览、导入、撤销
- [x] 任一失败不污染正式数据
- [ ] 用户不联网也能完成交接

### 批次 E：班委端单班本地闭环

目标：先交付可用、可试点的单班本地产品，不依赖 LAN 同步。

#### E1. 班委应用外壳与单班工作区

- 类别：班委专属外壳。
- 预计文件：`apps/cadre/CadreApp.vue`、`CadreWorkspaceSetup.vue`、路由、测试。
- 动作：
  - 创建真实班级、加入已有班级占位、演示班级；
  - 一个安装实例只绑定一个班级；
  - 演示班级禁止正式导出。
- 验收：
  - [x] 不能切换第二个班；
  - [x] 退出班级提示备份和清除范围；
  - [x] 演示数据与真实数据互斥。
- 验证：E2E 首次使用、数据隔离、恢复出厂测试。
- 依赖：B、C。
- 规模：M。

E1 验证证据（2026-10-25）：

- `cadreWorkspace.js` 把单班工作区存进 `settings.cadreWorkspace`，已绑定班级时拒绝创建第二个班；
- 真实班可导出，演示班不能导出正式交接包；退出只解绑工作区并提示先备份、说明后续清理范围；
- `CadreWorkspaceSetup.vue` 提供本机创建真实/演示班级；“加入已有班级”保留占位说明，留待成员设备认证；
- 行为测试通过：创建、禁止切换、演示导出限制、退出不清业务集合；
- `npm run verify`：427 个文件 / 5851 项通过；`npm run build:cadre` 成功；
- 严格班委包冒烟通过：`release-cadre/win-unpacked` 为当前 HEAD 构建产物，渲染标题、存储读写与重启持久化均通过（此前失败是 Codex 嵌套沙箱与 Chromium 沙箱冲突，非产品缺陷）。

#### E2. 复用共享业务页

- 类别：班委专属上下文 + 共享页面。
- 预计文件：工作区上下文、registry 白名单、页面适配测试。
- 动作：通过单班上下文复用 Students、Talks、Attendance、Leave、Dorm 等页面。
- 验收：
  - [ ] 不复制业务页面；
  - [ ] 页面无法越出当前班；
  - [ ] 隐藏跨班筛选但保留页面自身功能。
- 验证：路由/上下文测试、关键页面 E2E。
- 依赖：E1、B2。
- 规模：M。

E2 验证证据（2026-10-25）：

- `useWorkspaceContext` 在班委版改为只读 `settings.cadreWorkspace.name`，`setClassName` 拒绝切到其它班级；
- `useWorkspaceClassSync` 会把共享页面的 `filterClass` 同步回当前单班，任何跨班修改都会回退；
- 班委外壳已接共享路由与导航（学生/谈话/考勤/请假/宿舍/心理/待办），默认落在学生页，跨班筛选由外壳隐藏；
- 已通过行为测试、双产品构建与全量门禁；
- 班委版 E2E 通过：真实 Electron 下首次创建“机械2401班”并进入共享学生页。

#### E3. 成员与设备身份

- 类别：班委专属。
- 预计文件：`CadreMembers.vue`、`CadreDevices.vue`、成员/设备 store、测试。
- 动作：设备绑定成员，班长审核更换，离任成员保留历史身份但禁止写入。
- 验收：
  - [ ] 同一班成员名唯一；
  - [ ] 更换身份留痕；
  - [ ] 撤销设备后拒绝写入。
- 验证：身份切换、设备撤销、审计字段测试。
- 依赖：E1、C4。
- 规模：M。

E3 验证证据（2026-10-25）：

- `cadreIdentity.js` 实现成员与设备模型：在任成员姓名唯一、离任保留历史、设备绑定在任成员、撤销设备即失效；
- `canWrite(deviceId)` 作为写入权限判据，离任或撤销设备后返回 false；
- 状态存 `settings.cadreIdentity`，不复制共享身份体系；成员/设备管理界面已接入班委外壳。

E4 进展（2026-10-25）：

- 班委外壳已接 `CadreExportCenter`：完整班级/单模块导出，可按日期范围过滤，生成 manifest 与 recordCounts；
- 演示班级禁止正式导出；`.ewclass` 保存复用主进程校验与原子写；
- 敏感模块（心理摸排）默认用现有 AES-GCM 信封加密，manifest 标记 `encrypted` 与 `sensitiveModules`；辅导员端导入时提示口令并解密后再预览/写入。

E4 验证证据（2026-10-25）：

- 完整/单模块导出、日期范围过滤、演示班禁导出、manifest 与 recordCounts；
- `.ewclass` 保存复用主进程校验与原子写；敏感模块加密解密复用 `utils/crypto.js`；
- `npm run verify`：428 个文件 / 5856 项通过；`npm run build:cadre` 成功。

#### E4. 班委交接口

- 类别：班委专属。
- 预计文件：`CadreExportCenter.vue`、导出范围模块、测试。
- 动作：完整、单模块、月度、自定义区间导出 `.ewclass`。
- 验收：
  - [ ] 卫生、请假、心理摸排可独立导出；
  - [ ] 敏感模块默认加密；
  - [ ] 导出批次有 manifest 和 operation 边界。
- 验证：导出包结构、加密和解密、重复导入测试。
- 依赖：D3、E1。
- 规模：M。

#### Checkpoint E：单班本地 MVP

- [ ] 单班创建、编辑、备份、恢复和交接包可用
- [ ] 不依赖 LAN 或云端
- [ ] 辅导员端可导入并撤销
- [ ] 试点用户可完成一天真实班务

### 批次 F：局域网同步（决策门控）

只有 D1 明确批准后才能开工。

#### F1. 同步决策与协议冻结

- 类别：协作架构。
- 预计文件：ADR、协议文档、测试向量。
- 动作：冻结传输加密、身份、游标、幂等、冲突与班长水位。
- 验收：协议文档和失败模型可评审。
- 依赖：Checkpoint E、D1 签字。
- 规模：M。

#### F2. 设备发现、配对与认证

- 类别：班委主进程能力。
- 预计文件：`main/cadre/syncDiscovery.js`、`syncAuth.js`、IPC、测试。
- 验收：外班设备不能握手；设备撤销立即生效；传输加密。
- 依赖：F1、E3。
- 规模：M。

#### F3. 增量操作交换

- 类别：班委主进程能力。
- 预计文件：`syncProtocol.js`、`syncStore.js`、mutation outbox 接口。
- 验收：operationId 幂等、断线续传、无整库覆盖、每设备独立 sequence。
- 依赖：C4、F1。
- 规模：M。

#### F4. 冲突与同步可见性

- 类别：班委专属 UI + 同步服务。
- 预计文件：`CadreSyncCenter.vue`、`CadreSyncDiff.vue`、`CadreConflictResolver.vue`。
- 验收：不同字段自动合并；同字段和修改/删除冲突人工处理；显示最后同步时间、落后、未参与和班长离线。
- 依赖：F3。
- 规模：M。

#### F5. 多设备与故障注入

- 类别：测试与可靠性。
- 动作：2/4/8 设备、重复包、乱序、断网、设备撤销、班长切换。
- 验收：没有静默丢数据；恢复后收敛；审计完整。
- 依赖：F2–F4。
- 规模：M。

#### Checkpoint F：同步可用

- [ ] 断网仍可编辑
- [ ] 恢复后增量续传
- [ ] 冲突全部可见
- [ ] 班级 ID 严格隔离
- [ ] 8 设备压测达标
- [ ] 人工签字后才能对外试点

### 批次 G：UI 与发布收口

#### G1. 设置页与反馈视觉收口

- 类别：共享 UI。
- 原则：保持当前四栏；不重新引入五栏/六栏；复用 `tokens.css`、`SettingsRow`、现有 Element Plus 组件。
- 验收：
  - [ ] 1024 / 1366 / 1920；
  - [ ] 125% / 150%；
  - [ ] 键盘导航与焦点顺序；
  - [ ] 深浅色对比度；
  - [ ] 设置页与错误弹窗反馈一致。

#### G2. 大型组件渐进拆分

- 类别：共享代码质量。
- 顺序：
  1. `Settings.vue` 纯状态/搜索辅助抽取；
  2. `SettingsAboutPane.vue` 反馈和更新拆分；
  3. `StudentProfileDrawer.vue` 分区拆分；
  4. `AiChatPanel.vue` 纯渲染与交互逻辑拆分。
- 要求：每次只拆一层，视觉和行为不变。
- 验收：组件测试、视觉快照和 bundle 不退化。

#### G3. 发布准备

- 类别：发布配置。
- 验收：
  - [x] 辅导员端和班委端 appId、userData、更新源独立（`com.edu.workbench` / `com.edu.workbench.cadre`、`edu-workbench` / `class-cadre-workbench`、fudaoyuan-releases / fudaoyuan-cadre-releases）；发布标签分属两个发布仓；
  - [x] 两个安装包均完成内容自检（`verify:package` / `verify:package:cadre` 与两端严格包冒烟通过）；
  - [x] 旧版本 Release 保留（辅导员端 v3.1.1 / v3.2.0 未删；班委端为首个 Release）；
  - [x] 发布说明列出 schema（v8）与 `.ewclass` 包格式版本；
  - [x] 回滚步骤可执行（旧版本 Release 与 blockmap 保留，可回退 v3.2.0 / v3.1.1）。

## 5. 推荐执行顺序

### 可以立即执行

```text
A1 → A2 → A3 → A4 → A5
```

这批不改变产品功能，只恢复可信工程基线并统一反馈入口。

### 用户确认 D1–D3 后执行

```text
B1 → B2 → B3
→ C1 → C2 → C3a–d → C4
→ D1 → D2
```

### 单班 MVP

```text
D3 → D4
→ E1 → E2 → E3 → E4
```

### 再决定是否进入 LAN sync

```text
F1 → F2 → F3 → F4 → F5
```

### 最后做视觉与发布收口

```text
G1 → G2 → G3
```

## 6. 每批质量门禁

### 每次提交

- [ ] 定向测试通过
- [ ] `npx eslint src tests scripts` 通过
- [ ] `npm run typecheck` 通过
- [ ] 未增加新的 strict 类型债
- [ ] `git diff` 只包含本任务范围

### 每 2–3 个任务或每个 Checkpoint

- [ ] `npm run lint`
- [ ] `npm run test:run`
- [ ] `npm run build`
- [ ] `npm run check:bundle`
- [ ] `npm run check:docs`
- [ ] 涉及 UI：`npm run visual:check`
- [ ] 涉及关键流程：对应 Playwright E2E
- [ ] 辅导员端回归
- [ ] 班委端回归（进入 B 批次后）

### 发布前

- [ ] `npm run verify`
- [ ] `npm run smoke`
- [ ] `npm run verify:package -- release`
- [ ] 两个产品的身份、userData、更新源隔离
- [ ] 数据迁移与回滚演练
- [ ] 敏感信息诊断包抽查

## 7. 风险与应对

| 风险 | 等级 | 应对 |
|---|---|---|
| G1 与新计划冲突被忽略 | 高 | D1 未确认前禁止同步代码 |
| 先做班委页面导致业务分叉 | 高 | B 完成前不复制页面；共享页只加上下文 |
| mutation 大迁移引入回归 | 高 | 分批迁移，每批定向测试 + 全量测试 |
| 回收站/墓碑改变现有删除体验 | 中 | 先抽 API，再替换页面；保留现有确认和撤销文案 |
| 长事务写入中断导致半批 | 高 | 预演副本、批次 ID、失败回滚和故障注入 |
| 两个产品混用数据目录 | 高 | 产品配置单测和打包内容检查 |
| UI 重做与架构迁移同时发生 | 中 | 先 B–F，再 G；每批单独提交 |
| 现有 194 个 strict 类型债拖慢迁移 | 中 | 只约束新增/修改文件，逐步降低棘轮清单 |
| 计划过多失去唯一执行顺序 | 中 | 以本计划依赖图为准；其他计划转为子任务或归档 |

## 8. 不做什么

- 不把班委端做成辅导员端套餐或隐藏页面。
- 不复制 `views/`、`stores/`、`domains/`、`ai-core/`。
- 不在业务页写 `isCadre` 或产品名称判断。
- 不把 `store.logs` 当同步流水。
- 不用整库覆盖或最后写入者覆盖处理同步。
- 不在 G1 未更新前开始 LAN sync。
- 不把 SQLite 或记录级 store 混入本轮，除非出现新的性能证据并单独立项。
- 不在架构迁移期间同时重做五个设置页面。

## 9. 完成判定

- 辅导员端和班委端可分别构建、安装、更新和存储数据。
- 所有业务写入经过统一 mutation。
- 用户日志、业务历史、同步变更和冲突记录各自职责清楚。
- 导入有自动备份、预览、去重、新字段审批、批次提交和撤销。
- `.ewclass` 可安全生成和导入。
- 班委端可完成单班日常工作和交接；LAN sync 是否完成由 D1 决定。
- `npm run verify`、视觉检查和两端回归全部通过。
- 文档索引、版本号和计划状态保持一致。

## 10. 待用户确认

1. 是否批准本计划的批次顺序；
2. 是否接受 D1 建议：先做单班本地 + `.ewclass`，LAN sync 后续单独签字；
3. 是否接受 D2：保持当前四栏设置，不在实施中重新拆成五栏；
4. 是否接受 D3：班委首版采用单班本地工作区和文件交接闭环。

未经确认，本计划保持“待确认，未开工”。
