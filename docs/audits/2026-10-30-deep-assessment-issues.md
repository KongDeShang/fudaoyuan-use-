# 2026-10-30 深度测评问题台账

- 状态：持续更新
- 基线：`6ee590ee`
- 严重度：P0 数据丢失/越权/密钥；P1 核心链路/发布阻断；P2 显著体验或工程风险；P3 文案/视觉/低频
- 证据等级：E0–E4

## 1. 当前问题

| ID | 严重度 | 状态 | 产品 | 维度 | 问题 | 证据 | 根因 | 下一步 |
|---|---|---|---|---|---|---|---|---|
| I-001 | P1 | confirmed | 班委 | 同步 | 顶栏同步状态只显示运行/待同步/冲突，不显示上次成功同步、班长正式水位、本机落后、其他成员正在同步、班长离线 | `CadreSyncChip.vue`、`syncStatusSignal.js`：状态字段只有 `running/pending/conflicts/port/bound`；ADR-0015 要求完整状态 | 需求扩展后状态模型未同步 | 进入 R2；补状态字段、心跳、UI、测试 |
| I-002 | P1 | candidate | 班委 | 同步 | 非班长设备之间同字段冲突仍有按本机时间戳选胜者的路径，可能与 ADR-0015“等待班长裁定”不一致 | `syncProtocol.js` `resolveConflict` 对非班长比较 timestamp | 旧 ADR-0011 规则与新 ADR-0015 冲突 | E1 追踪所有调用；确认后改为待裁定 |
| I-003 | P2 | confirmed | 工程 | CI | 覆盖率棘轮、bench、单轮 AI、E2E 多处 `continue-on-error`，CI 绿不等于发布硬门禁 | `.github/workflows/ci.yml` | 自托管环境和 flaky 约束 | 建立发布前本机硬门禁替代矩阵 |
| I-004 | P2 | confirmed | AI | 检索 | 混合检索黄金集已扩到 12 条，仍不足以做 embedding go/no-go | `eval-hybrid-retrieval.mjs`、`retrievalEval.test.js` | 评测集样本不足 | 扩到 ≥200 条后重跑 |
| I-005 | P3 | confirmed | 工程 | 文档 | ADR 编号 0013 同时对应检索冻结与静态加密 | `docs/adr/0013-*` 两个文件 | 编号治理缺口 | 保留文件不改号；补索引说明和后续编号守卫 |
| I-006 | P3 | closed-fixed | 工程 | 文档 | 本地班干部计划头部引用不存在的 active 计划路径 | 已改为 archive 路径 | 计划迁移后引用未更新 | 已修复；后续 check-docs 验证 |
| I-007 | P2 | closed-fixed | 工程 | 计划治理 | 多个活跃计划并存，缺少唯一执行索引 | 新增 `docs/plans/active/README.md` | 历史推进缺少收口 | 已建立唯一执行队列规则 |
| I-008 | P3 | candidate | 工程 | 可维护性 | 多个页面/组件超过 1,000 行，变更回归风险高 | `StudentProfileDrawer`、`LockScreen`、`ImportDialog`、`Settings` 等 | 长期迭代累积 | 逐文件评估拆分收益，不在本轮盲拆 |
| I-009 | P2 | candidate | 班委 | 同步 | 附件传输默认 `preview`，需真机验收决定是否放开 | `blobTransferMode.js`、syncServer | 真机证据缺失 | E4 双机验证 |
| I-010 | P1 | blocked-external | 班委/发布 | E4 | 真实双机同步、换机、安装和更新尚无本轮签字证据 | 当前仅一台执行主机环境 | 外部设备未提供 | 准备脚本和记录，继续其它任务 |
| I-011 | P2 | candidate | 班委 | 同步 | 当前非班长设备间是否存在可独立推进的“临时水位”，需要与班长正式水位区分 | `cadreSyncCycle.js`、`syncStore.js` | 实现与 ADR 新口径需要逐路径核对 | E1/E2 追踪后定级 |
| I-012 | P2 | confirmed | 双端 | 架构 | 共享设置、启动锁屏、欢迎页、工作范围仍直接读取 `__APP_EDITION__`，产品差异未完全通过 capability/product config 表达 | `Settings.vue`、`StartupGate.vue`、`Onboarding.vue`、`LockScreen.vue`、`WorkspaceScope.vue`、`BootSplash.vue` | 迭代过程中直接加 edition 分支 | 归入 R3/R5：收敛到 capability 或产品配置，保留必要外壳差异 |
| I-013 | P2 | confirmed | 工程 | 文档治理 | `docs/README.md` 仍把多个互斥计划描述为“唯一汇总/唯一执行”，与 active/README 冲突 | `docs/README.md` | 历史计划迁移后索引未收口 | 已改为唯一执行队列入口；保留历史计划为输入 |
| I-014 | P1 | closed-fixed | 双端 | 组件测试 | 隐私政策文案把 Markdown 星号当作正文渲染，导致 `privacyPolicyDialog` 断言失败、全量测试红灯 | `PrivacyPolicyDialog.vue`，运行日志 `tmp-a2-full-test.log` | 文案修改误把 Markdown 当模板文本 | 已改为 `<strong>`；定点 2/2 通过，全量 6346/6351 通过 |
| I-015 | P2 | candidate | 工程 | 覆盖率 | 部分高风险/基础设施模块覆盖率偏低：`utils/attachments` 55.86%、`utils/diagnostics` 16.45%、workers 0% | `test:coverage` 报告 | 既有测试结构偏功能路径，非关键工具未全测 | 评估是否由 E2E/真实附件路径覆盖，必要时补测 |
| I-016 | P2 | closed-fixed | 发布 | 打包验证 | 先前的 `release*` 产物是旧 Electron 44.4.5；直接 `electron:build:*` 也不会生成固定名、SHA256 和统一包固定名副本 | smoke 日志、`npm ls electron`、`check-release-assets` 首轮 4 项失败 | 构建与发布收尾是两个步骤 | 已重新构建三产物、生成固定名与 SHA256、复核通过；当前 Electron 44.10.0 |
| I-017 | P2 | candidate | 班委 | 同步 | 现有同步测试覆盖了心跳中的协议版本字段和撤销，但没有看到明确的“主/次版本不兼容 → 拒绝/降级”行为用例 | `tests/syncServer.test.js`、`tests/syncLanE2E.test.js` | 版本协商可能只有声明无测试 | A4/E 阶段补版本不匹配用例，或在 R5 补守卫 |
| I-018 | P2 | confirmed | AI | 检索评测 | 测试黄金集已扩到 12 条，但 `eval-hybrid-retrieval.mjs` 仍保留 5 条本地 `GOLDEN`，脚本与测试数据漂移 | `tests/fixtures/retrievalGolden.mjs`、`scripts/eval-hybrid-retrieval.mjs` | 扩样只改了一处，没有共享同一数据源 | R5 统一复用同一黄金集，再重跑 |
| I-019 | P1 | blocked-external | AI | 真实模型/人工 | 本机 `%APPDATA%\\edu-workbench\\models` 未安装 4B/8B 模型，无法产生本轮真实模型输出和人工盲测 | 模型目录为空；历史 4B/8B fixture 为旧版本记录 | 模型和人工评审未提供 | 提供模型并执行 4B/8B 样本/盲测后再关闭 |
| I-020 | P2 | blocked-external | 双端 | 真实用户研究 | 当前只有自动化 E2E 和视觉快照，没有真实用户任务走查与满意度/卡点记录 | 本轮环境 | 真人研究未安排 | 提供 3–5 名测试用户后执行 A6-1 |
| I-021 | P1 | blocked-external | 发布 | 安装信任 | 尚未在干净 Windows 上实际安装本轮统一包、选择两个角色，也未验证 SmartScreen/签名和自动更新 | 需要干净机与网络发布环境 | 外部环境 | 发布前执行 A7-3/A7-4/A7-5 并签字 |

## 2. 问题字段模板

新增问题时必须复制：

```text
ID
标题
发现阶段
维度
严重度
影响产品
影响版本
前置条件
复现步骤
预期结果
实际结果
证据链接
根因分类
修复方案
是否需要数据迁移
是否需要回滚
新增测试
修复批次
复测结果
关闭状态
```

## 3. 状态定义

```text
candidate → confirmed → fixing → retest → verified → closed
                                      └→ blocked-external
                                      └→ deferred（仅 P3）
```

## 4. 关闭规则

- P0/P1 不允许 `deferred`；
- P2 必须有修复或明确风险接受人；
- P3 可以进入后续 backlog，但必须写清版本和原因；
- 任何 `closed` 必须有测试、代码入口和提交号。

