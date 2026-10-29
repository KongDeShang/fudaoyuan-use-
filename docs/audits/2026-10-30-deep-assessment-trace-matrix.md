# 2026-10-30 需求追溯矩阵

- 状态：初版，随测评更新
- 真源：`AGENTS.md`、ADR-0009/0010/0011/0013/0014/0015、双产品架构、深度测评计划
- 证据等级：E0–E4，定义见测评计划

## 1. 产品与分发

| ID | 需求 | 代码入口 | 现有证据 | 当前等级 | 缺口/下一步 |
|---|---|---|---|---|---|
| R-01 | 同一仓库、共享业务核心、双产品 | `src/app/bootstrap`、`product-editions.json` | `dualProductBoundary.test.js`、`productEditionBuilds.test.js` | E2 | 双端实际启动 E3 |
| R-02 | 统一安装包安装时选角色 | `main/edition.js`、安装脚本 | `edition.test.js`、ADR-0010 | E2 | 干净机安装 E4 |
| R-03 | 辅导员端和班委端独立 userData | `main/edition.js`、`product-editions.json` | 文档+代码 | E1 | 实际目录核查 E3/E4 |
| R-04 | 两端独立更新源和 Release | product-editions、updater | `updateSource.test.js` | E2 | 真实资产一致性 E4 |
| R-05 | 班委端复用共享外壳与完整业务 | `App.vue`、`Settings.vue`、registry | 双产品构建、班委单班测试 | E2 | 功能逐页走查 E3 |
| R-06 | 产品差异不散落业务页 | registry、capability、workspace context | `dualProductBoundary.test.js`、`cadreSingleClassStatic.test.js` | E2 | 全量静态扫描 E3 |

## 2. 单班工作区与身份

| ID | 需求 | 代码入口 | 现有证据 | 当前等级 | 缺口/下一步 |
|---|---|---|---|---|---|
| R-07 | 一台设备只绑定一个班级 | `cadreWorkspace.js` | `cadreSingleClass.test.js` | E2 | 实际加入/退出 E3 |
| R-08 | 演示班级与真实班级隔离 | demo workspace、`canExport` | demo 测试 | E2 | 生成/清除/禁同步 E3 |
| R-09 | 设备绑定成员身份 | workspace profile、sync auth | `syncAuth.test.js`、组件测试 | E2 | 换人/撤销 E3/E4 |
| R-10 | 成员身份变更需审批留痕 | workspace/settings | 部分测试 | E1 | 是否真正审批需验证 |
| R-11 | 单班长不变量 | `syncRuntime.js` | 单班长测试 | E2 | 双机加入第二班长 E4 |

## 3. 写入与审计

| ID | 需求 | 代码入口 | 现有证据 | 当前等级 | 缺口/下一步 |
|---|---|---|---|---|---|
| R-12 | 所有业务写入经过 mutation | `stores/mutation.js`、`useCrud.js` | `mutationContract.test.js`、`mutation.property.test.js`、静态守卫 | E2 | 全量页面写入路径审计 E3 |
| R-13 | 操作记录 operationId/revision/diff | mutation | `mutationContract.test.js` | E2 | 真实写入-同步对照 E3 |
| R-14 | 删除软删除、回收站、恢复 | mutation/actions | `restoreDeleted.test.js`、属性测试 | E2 | 页面级 E3 |
| R-15 | 批量操作可撤销 | batchEntry/batchUpdate | `importUndo.test.js`、批量测试 | E2 | 真实 5,000 行 E3 |
| R-16 | 敏感值不进入日志 | operationLog/desensitize | 多个测试 | E2 | 诊断包与同步 trace E3 |

## 4. 同步

| ID | 需求 | 代码入口 | 现有证据 | 当前等级 | 缺口/下一步 |
|---|---|---|---|---|---|
| R-17 | 只传增量操作，不传整库 | `syncProtocol.js`、`cadreSync.js` | `syncProtocol.test.js`、`syncStore.test.js` | E2 | 双进程/双机 E3/E4 |
| R-18 | operationId 幂等 | syncProtocol/mutation | `syncProtocol.test.js`、`mutationContract` | E2 | 重发/乱序真机 E4 |
| R-19 | 设备游标与断线续传 | syncStore/syncClient | `syncStore.test.js`、`syncLanE2E.test.js` | E2/E3 | 断网真机 E4 |
| R-20 | 班长为正式水位和最终确认 | ADR-0015 | 目前主要是 ADR + 部分班长逻辑 | E1 | 代码/状态完整验证，P1 候选 |
| R-21 | 每台设备显示上次同步/落后/未参与/班长离线 | `syncStatusSignal.js`、`CadreSyncChip.vue` | 当前字段不完整 | E1 | 重点缺口，详见问题台账 |
| R-22 | 非班长之间同字段冲突等待班长裁定 | ADR-0015 | `resolveConflict` 仍有时间戳路径 | E1 | 需确认实际调用路径 |
| R-23 | 修改/删除冲突留双方 | `cadreSync.js`、冲突台账 | 组件/单元测试 | E2 | 真机冲突 E4 |
| R-24 | 附件哈希、断点续传 | blob/syncAttachments | 集成测试 | E2/E3 | 20MB 真机 E4 |
| R-25 | 设备撤销立即失效 | syncAuth/syncRuntime | `syncAuth.test.js`、撤销测试 | E2 | 真机撤销 E4 |
| R-26 | 跨班严格隔离 | syncAuth/syncRuntime | 现有测试 | E2 | 手工伪造 classId E4 |
| R-27 | 协议版本兼容/拒绝降级 | syncProtocol | 部分测试 | E1/E2 | 双机版本差异 E4 |

## 5. 导入导出与交接

| ID | 需求 | 代码入口 | 现有证据 | 当前等级 | 缺口/下一步 |
|---|---|---|---|---|---|
| R-28 | 导入前预览、恢复点、去重 | ImportDialog/importRecovery | importDialog/importSafety/importRecovery | E2 | 大表与坏文件 E3 |
| R-29 | 新字段现场审批 | ImportDialog/studentCustomFields | import/field tests | E2 | 真实文件审批 E3 |
| R-30 | `.ewclass` manifest/模块/哈希 | classPackage | classPackage tests | E2 | 真包往返 E4 |
| R-31 | 附件随交接包往返 | classPackage/attachments | attachmentsPackage/classPackageImport | E2 | 真附件 E4 |
| R-32 | 辅导员接收/拒绝、幂等、撤销 | ClassPackageImportDialog | classPackageImport | E2 | 双端导入 E4 |
| R-33 | 班委删除只作为建议删除 | classPackageImport | 测试 | E2 | 真实冲突 E4 |

## 6. AI

| ID | 需求 | 代码入口 | 现有证据 | 当前等级 | 缺口/下一步 |
|---|---|---|---|---|---|
| R-34 | AI 固定当前班级 | AI context/workspace | single-class tests | E2 | 跨班攻击 E3 |
| R-35 | 数字来自结构化查询 | ai-core tools | ai eval/tests | E2 | 1,000 问数字正确率 E3 |
| R-36 | 回答有截止时间/待同步状态 | AiMessageList/syncSignal | 代码有徽标 | E1/E2 | 状态是否完整见 R-21 |
| R-37 | 多轮指代和收尾语 | ai route | ai counselor gate | E2 | 1000/340 实跑 |
| R-38 | 长回答完整、图表可读 | AiMessageList/aiLongAnswer | `aiLongAnswerCharts.test.js` | E2 | 真实模型 E3 |
| R-39 | AI 写入人工确认/可撤销 | writeConfirm/writeDrafts | ai-write-confirm | E2/E3 | 真实数据 E3 |
| R-40 | 检索路线 BM25 冻结 | ADR-0013 | retrieval tests | E2 | 12 条扩到 ≥200 后再决策 |

## 7. 数据安全与恢复

| ID | 需求 | 代码入口 | 现有证据 | 当前等级 | 缺口/下一步 |
|---|---|---|---|---|---|
| R-41 | 完整/加密备份 | backupArchive/backupCrypto | backup tests | E2 | 换机 E4 |
| R-42 | 坏包/错口令预检 | backupFlow/preUpdateBackup | 测试 | E2 | 真实损坏包 E4 |
| R-43 | 静态加密敏感集合 | staticCrypto/vault | crypto tests | E2 | 重启/换机 E3/E4 |
| R-44 | 诊断包脱敏 | diagnosticPackage/desensitize | tests | E2 | 导出内容审计 E3 |
| R-45 | 恢复出厂/卸载数据边界 | appIpc/settings | tests | E2 | 干净机 E4 |

## 8. UI、性能与发布

| ID | 需求 | 代码入口 | 现有证据 | 当前等级 | 缺口/下一步 |
|---|---|---|---|---|---|
| R-46 | 双端视觉一致 | tokens/components | visual snapshots | E2/E3 | 全页复核 |
| R-47 | 1024/125%/150% | responsive CSS | responsive tests | E2 | 手动矩阵 E3 |
| R-48 | 无障碍 | a11y tool/tests | axe tests | E2 | 核心页 E3 |
| R-49 | 性能基线 | bench scripts | bench outputs | E2 | 本机硬跑 E3 |
| R-50 | 安装/更新/回滚 | installer/updater | source tests | E2 | E4 |

## 9. 当前追溯结论

- 绝大多数技术要求已有 E2 级自动化证据；
- 产品级、双机、安装更新、模型输出和人工体验仍大量停留在 E1/E2；
- 已知 P1 候选集中在同步正式水位、同步状态可见性和非班长冲突规则；
- 现有测试资产充足，但不能用测试数量替代真实环境与用户证据。

