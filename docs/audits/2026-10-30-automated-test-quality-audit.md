# A2 自动化测试质量测评报告

- 日期：2026-10-30
- 基线：当前 `master`，v5.1.0
- 状态：完成
- 对应任务：A2-1～A2-8

## 1. 执行结果总览

| 检查 | 结果 |
|---|---|
| 静态测试 | 39 files / 324 tests，全部通过 |
| 全量测试 | 535 passed / 1 skipped；6346 passed / 5 skipped |
| 组件测试 | 初次 1 项失败，修复后全量通过 |
| 属性测试与同步核心 | 6 files / 30 tests，全部通过 |
| 类型检查 | `tsc` 通过 |
| Strict 棘轮 | 418 个受检，416 干净，2 个存量待修，清单 416，棘轮通过 |
| 覆盖率 | lines 93.37% / statements 93.41% / functions 86.16% / branches 82.62% |
| 覆盖率棘轮 | 通过 |
| E2E | 41 / 41 通过，用时约 2.9 分钟 |
| Bundle | 首屏 JS 392.7 KB / 700 KB；CSS 62.1 KB / 100 KB |
| 静态策略 | 30 / 30 |
| Flaky 重点用例 | `students-filter` 连续 3 次通过 |

## 2. 发现的问题

### I-014 隐私政策文案导致组件测试失败

现象：

- `privacyPolicyDialog.test.js` 断言 `卸载程序不会删除`；
- 模板实际包含 `**不会删除**`，`w.text()` 保留了星号；
- 全量测试第一次为 1 failed / 6345 passed；
- 修复为 `<strong>不会删除</strong>` 后，组件 2/2 通过，全量 6346/6345 通过。

结论：

- 这是真实 UI 文案缺陷，不是测试误报；
- 已由后续提交修复；
- 仍需在最终发布说明中记录为已修复。

### I-015 覆盖率热点

当前整体覆盖率较好，但以下区域偏低：

- `src/utils/attachments`：55.86%；
- `src/utils/diagnostics`：16.45%；
- `src/workers`：0%（Worker 入口可能由构建/集成路径覆盖）；
- `xlsxWorker.js`：43.63%；
- `classPackageImport.js`：75.31%。

下一步：

- 先判断这些模块是否由 E2E/真实 Electron 路径覆盖；
- 不为了数字补无业务断言；
- 对附件诊断与导入失败路径补行为测试。

## 3. CI 门禁强弱矩阵

| 门禁 | 现状 | 评估 |
|---|---|---|
| lint | 硬 | 保持 |
| typecheck | 硬 | 保持 |
| strict | 硬 | 保持 |
| docs/landing | 硬 | 保持 |
| test coverage | 硬执行 | 保持 |
| coverage ratchet | `continue-on-error` | 发布前本机硬跑 |
| bench:data | `continue-on-error` | 发布前本机硬跑 |
| bench:ux | `continue-on-error` | 发布前本机硬跑 |
| AI 单轮 eval | `continue-on-error` | 发布前本机硬跑 |
| AI 多轮 gate | 硬 | 保持 |
| PR E2E 4 条 | `continue-on-error` | 先稳定再转硬 |
| release E2E 全量 | `continue-on-error` | 发布前必须本机硬跑 |
| 双端构建 | 硬 | 保持 |
| 安装包构建 | tag/workflow | 发布时执行 |

结论：

- 当前“全量测试 6346 通过”并不等于 CI 已把全部质量信号设为硬门禁；
- 发布前必须在本地空闲环境执行 `verify`、bench、E2E、视觉和双端冒烟。

## 4. 测试生产路径检查

### 同步

- `tests/syncLanE2E.test.js` 使用真实 HTTP + 回环地址启动多个 `createSyncRuntime`，不是纯内存替身；
- 覆盖配对、增量 push/pull、游标、撤销和跨班拒绝；
- 仍未替代真实双机 E4。

### AI

- 1000 单轮 + 100 段/340 轮脚本已存在；
- `ai:counselor:eval` 数据基线显示单轮 100%、多轮 96.5% 的历史结果；
- 仍需本轮重新跑自动评测和人工盲测。

### E2E

- 真实 Electron 启动；
- 41 条用例覆盖首启、导入、备份、AI、设置、附件、成长/成员/协作基础、恢复和崩溃；
- 未有真实双机同步 E4。

## 5. Flaky 审计

- `docs/operations/e2e-flaky-list.md` 记录一次 `students-filter` 首轮失败、二轮通过；
- 本轮 `students-filter` 连续 3 次通过；
- 当前不升级为缺陷，但继续保留观察；
- 其它单次全量测试中未再出现失败。

## 6. A2 结论

**自动化测试基础强，已能提供 E2。**

主要缺口不是测试数量，而是：

- 真实 E4 环境；
- 少数工具模块覆盖率；
- CI 软门禁；
- 真实模型/人工评测；
- 真实双机同步。

下一步进入 A3 核心业务与数据正确性，并继续为 A4 同步真机做准备。

