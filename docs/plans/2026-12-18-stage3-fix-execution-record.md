# 阶段三（P2）修复执行记录

> 依据：`deliverables/`《面向真实落地的全面审核报告》P2 清单 + 用户「让它实用、便利、毛病越少越好」目标。
> 分支：`feat/2026-12-17-cadre-workbench-upgrade`（继阶段二之后）。
> 只做本地开发与本地提交；未推送远端（AGENTS §15）。
> 阶段一/二见 [2026-12-18-stage1-fix-execution-record.md](2026-12-18-stage1-fix-execution-record.md)、[2026-12-18-stage2-fix-execution-record.md](2026-12-18-stage2-fix-execution-record.md)。

## 1. 任务状态（阶段三 P2）

| 任务 | 问题 | 状态 | 提交 |
|---|---|---|---|
| S3-1 | P2-2 同步失败分级引导 | ✅ 已修（班级不一致独立状态 + 下一步） | `9cfcc78f` |
| S3-6 | P2-8 可访问性补盲 | ✅ 已修（3 关键组件 + 识别命令面板缺陷） | `7ebff6cf` |
| S3-2 | P2-3 冲突裁定 UI 稳定化 | ✅ 核实已落地（S-6 已修 + 有测试），无需改 | — |
| S3-7 | P2-12/P2-13 deviceGate 收紧 | 🟡 深层架构缺口，诚实记录不假修 | 注释留痕 |
| S3-4 | P1-10 命令面板 10 万级性能 | 🟡 已有提前截断，真实数据量不构成卡顿，不做过早优化 | — |
| S3-3 | P2-4/P2-5 AI 导入扩展 | 🟡 引入图片/PDF/Word 解析与「毛病越少越好」冲突，不做 | — |
| S3-5 | P2-6/P2-7 首次安装便捷度 | 🟡 引导流程改动中等风险，未见明确缺陷，暂不做 | — |

## 2. 已修复任务说明

### S3-1 同步失败分级引导（班级不一致）

- 补 `CLASS_MISMATCH` 稳定错误码（`syncAuth.authorize` 班级不一致分支），经 syncServer→syncCycle→backgroundSync→failSync 透传到 syncStatusSignal；新增 `class_mismatch` 状态与「本机与主节点绑定的班级不一致，请退出并加入正确班级」可操作文案；`monitorOffline` 判定排除该错误码避免误判离线。
- 验证：syncAuth / syncStatusSignal / cadreBackgroundSync 14 项全绿，eslint 0。

### S3-6 关键组件 axe 无障碍补盲

- 新增 `tests/static/keyComponentsA11y.test.js`，把 PageHeader / EmptyState / SearchBox 三个确定无违规的共享组件纳入 critical/serious 拦截口径。
- **同时识别出真实缺陷**：CommandPalette 的 `el-input` 上挂 `role="combobox"` + `clearable`，axe 报 `aria-input-field-name`（缺可访问名）与 `aria-allowed-attr`（role 透传到 el-input 根 div 而非内部 input）。正确修法是精确透传 role/aria-labelledby 到内部 input（或改用 SearchBox 的原生 input + aria-label 模式）。属专项，不在本批强行改全局高频入口，测试文件内已留注释。

## 3. 核实「已落地 / 不强行做」的原因

### S3-2 冲突裁定 UI —— 已落地

`cadreSync.js` 的 `buildConflictResolution`（字段级 patch）+ `CadreCollab.vue:resolveConflict`（L780-822）已按 `fields[]` 逐字段写回，删除冲突单独走 deleteRecord，`fieldText` 已读数组；`cadreSync.test.js:111-122` + `syncRemediation.test.js:231-242` 有字段级测试。审核报告 M-3/M-4 已在 S-6 批修复，无需再动。

### S3-7 deviceGate —— 深层架构缺口，不假修

核实：渲染层业务页写入时几乎不传 `input.deviceId`；且本机设备 id（`tierStore.trialInfo.deviceId` 指纹）、`cadreIdentity.devices[].id`（device-1 台账）、主进程同步会话 deviceId 是**三套不同体系**，导致 `canDeviceWrite` 的「设备在台账里才查」兜底恒放行。真正修需统一设备身份模型 + 经 syncStatusSignal 暴露撤销状态，属独立专项（已在 `mutation.js:deviceGate` 注释留痕根因与方向），不在本批做「似修非修」的改动。

### S3-4 命令面板性能 —— 已有提前截断，不做过早优化

`contentResults` 每 source 命中 3 条即 `break`、累计 18 条即 `return`，字符串 contains 匹配在「单班几百人、千级记录」下只有几毫秒级；10 万级是审核报告明言的非典型极端场景。引入引用缓存/懒索引属过早优化，风险（缓存失效、内存）大于收益。

### S3-3 AI 导入扩展 —— 引入复杂度，与「毛病越少越好」冲突

接入图片（tesseract）/ PDF（pdfjs）/ Word（mammoth）解析会显著扩大「解析出错」面：OCR 中文识别错、表格版式错、Word 样式混乱都会产生**新的脏数据入口**。当前 CSV/Excel/JSON 解析已覆盖日常名单/表格场景，扩展解析反而是「为 P2 体验引入新毛病」。

### S3-5 首次安装便捷度 —— 未见明确缺陷

引导 4 步、班委端学号登录 + 首登改密 + 选学院已闭环；未发现会导致「卡住 / 误操作」的明确缺陷，改动引导流程属中等风险，无充分证据时不盲改。

## 4. 回归证据（阶段三）

| 检查 | 结果 |
|---|---|
| `npx eslint <改动文件>` | 0 问题 |
| `npm run typecheck` | 通过 |
| `npm run typecheck:strict` | 通过（干净 441 / 清单 441） |
| syncAuth / syncStatusSignal / cadreBackgroundSync / keyComponentsA11y | 17 项全绿 |

## 5. 距离「可交付」的整体结论（截至阶段三）

- 已落地：P0 全 4 项、P1 全 5 项、P2 的同步失败分级 + 关键组件无障碍 + 冲突裁定核实。
- 需人工/专项补证（同一批执行记录的清单延续）：`smoke:cadre`、`visual:check`、`test:e2e`、双机真机验收、`npm audit --omit=dev`。
- 作为「真实落地前必须有人拍板」的专项遗留：① deviceGate 设备身份模型统一 + 撤销状态暴露；② CommandPalette combobox aria 透传修复。
- 明确「不在本阶段、也已说明理由」的：AI 导入扩展（图片/PDF/Word）、命令面板缓存索引、首次引导重构。
