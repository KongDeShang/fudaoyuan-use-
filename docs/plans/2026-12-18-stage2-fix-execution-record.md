# 阶段二（P1）修复执行记录

> 依据：`deliverables/`《面向真实落地的全面审核报告》P1 清单 + 用户「按照你的理解继续」指令。
> 分支：`feat/2026-12-17-cadre-workbench-upgrade`（继阶段一，基线 `3a29a9ee` 之后）。
> 只做本地开发与本地提交；未推送远端、未发 Release、未触发同步（AGENTS §15）。
> 阶段一见 [2026-12-18-stage1-fix-execution-record.md](2026-12-18-stage1-fix-execution-record.md)。

## 1. 任务完成状态（阶段二 P1）

| 任务 | 问题 | 状态 | 提交 |
|---|---|---|---|
| S2-1 | P1-4 静态加密/自动备份覆盖边界不明 | ✅ 已修复（文档+设置页澄清） | `c336e1d2` |
| S2-2 | P1-5 完整备份恢复整体替换、无撤销 | ✅ 已修复（恢复前建恢复点） | `a9ce21e4` |
| S2-3 | P1-8 换班出口未对齐 AGENTS §5 | ✅ 已修复（双重确认） | `1f445992` |
| S2-4 | P1-7 审计日志口径矛盾 | ✅ 核实后仅文档对齐（代码已自洽） | `9a398485` |
| S2-5 | P1-9 .ewclass 签名信任锚文案误导 | ✅ 已修复（澄清文案） | `3cb6def1` |

## 2. 逐任务说明

### S2-1 静态加密与自动备份边界（P1-4）

- 采用任务给出的「明确边界」方案，不做字段级加密大改造（后者需字段级加解密 + 迁移，超出「最小改造」）。
- 改动：`DataEncryptionCard.vue`（未开启/已开启两态都补一行：加密范围仅五类记录、students 敏感字段仍明文、自动备份不加密）；`docs/privacy.md`（数据存在哪补 students 字段明文行 + 加密与找回补边界说明）。
- 验证：settingsPanes + settingsDataPane 30 项全绿，eslint 0。

### S2-2 完整备份恢复前置 diff + 恢复点 + 整批撤销（P1-5）

- 复用 `createImportRecoveryPoint`（导入中心既有能力，与 autoBackupFlow 同 payload/目录/原子写），在 `applyBackup` 前建恢复点；恢复前备份失败即中止、不改数据。
- `buildImportReport` 增加 `hasRecovery` 参数切换「已建恢复点可撤销 / 未建自行备份」措辞，并增列「当前库将被替换的记录量」。
- 不做「逐字段 diff 预览」完整能力（改动大、风险高），先满足「可撤销 + 影响范围可见」两个核心诉求。
- 验证：autoBackupFlow 18 项（新增 3 项）、recoveryFlow / importRecovery / preUpdateBackupFlow 等 55 项全绿。

### S2-3 换班出口对齐 AGENTS §5（P1-8）

- 在 N-1 选项 C「保留但标记」之上加强化确认：第一道分条列出清理/保留范围，业务记录 > 0 时增加第二道「旧班记录不归新班、不随交接自动上交」确认。
- 改动仅 `CadreCollab.vue:leaveClass`，复用既有 cadreSyncUnbind + clearWorkspace + N-1 标记，不改清理逻辑。
- 验证：eslint 0；cadreCollabCopy 守卫（C-9 文案）通过；cadreWorkspace 通过；cadre 构建 cadreSingleClass 13 项全绿。

### S2-4 审计日志口径（P1-7）

- 核实：代码 `operationLog.js` 已是 `LOG_RETENTION_DEFAULT=180` + `MAX_LOGS=5000`，`pruneLogs` 与 `operationLog.test.js`（L225-243）均已自洽固定，无「500 与 180 矛盾」残留（旧注释 L47-55 已解释并放宽）。
- 唯一真实缺口是 `docs/privacy.md` 写「30 天」，与代码 180 天不符 → 修正为「180 天（上限 5000 条，可调）」。
- 「超保留期日志可导出」属 P3 优化（需日志导出 UI + 脱敏），本次不强行加。

### S2-5 .ewclass 签名信任锚文案（P1-9）

- 签名有效文案从「来源可信」改为「核对通过：文件内容未被改动」，并新增说明「签名为本机离线校验，只证明内容未被改动、不证明来源身份；跨设备信任锚后续版本补齐」。
- 仅导入预览文案，不改验签逻辑/包结构（完整跨设备信任锚属 S4-1 长期项）。

## 3. 回归证据（阶段二）

| 检查 | 结果 |
|---|---|
| `npx eslint <改动文件>` | 0 问题 |
| `npm run typecheck` | 通过 |
| `npm run typecheck:strict` | 通过（干净 441 / 清单 441） |
| `npm run check:static-policy` | 通过（30 / 30） |
| `npm run check:docs` | 通过（域 44 / 可见 39，v6.2.0） |
| `npm run build` / `check:bundle` | 通过 |
| 阶段二聚焦测试（10 文件） | 138 passed |

## 4. 尚未验证 / 需补证

- 与阶段一同：`smoke:cadre`、`visual:check`、`test:e2e`、双机真机验收、`npm audit --omit=dev`（tar 4 项公告，既有）需在打包机/真机/可联网环境补证。
- S2-2 的「逐字段 diff 预览」与 S2-4 的「日志导出」留作 P3 长期项，本次未做完整能力。

## 5. 距离可交付还差

- 阶段三 S3（P2 体验/效率）：S3-1~S3-7（同步失败分级、冲突裁定 UI、AI 导入扩展、命令面板性能、首次安装便捷度、可访问性补盲、deviceGate 收紧）。
- 阶段四 S4（P3 工程质量）：超大文件拆分、临时目录清理、CI continue-on-error 治理、版本号统一、加密扩大。
