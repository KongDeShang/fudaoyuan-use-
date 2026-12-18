# 阶段一（P0）修复执行记录

> 依据：`deliverables/` 中《面向真实落地的全面审核报告》的问题清单 + 用户 2026-12-18 的修复指令。
> 分支：`feat/2026-12-17-cadre-workbench-upgrade`（基线 `683aeece`）。
> 只做本地开发与本地提交；未推送远端、未发 Release、未触发同步工作流（AGENTS §15）。

## 0. 先记一次环境事实（避免后续误判）

执行期间工作区被**并发的另一套进程**（在 `chore/owner-release` 配置分支上跑协作发布测试）频繁 `git checkout` 切换分支，导致多次「状态漂移」。最终确认：

- 外部进程提交为 `19534d6a`（chore/owner-release，协作发布配置，独立于功能 PR）。
- 本次修复的 5 个提交均在 `feat/2026-12-17-cadre-workbench-upgrade`，与配置分支无冲突。
- 修复期间曾有一次在错误分支上的编辑，已 `git checkout --` 撤销；一个误含 `release.yml` 的提交已 `git reset --soft` 重做。

## 1. 任务完成状态（阶段一 P0）

| 任务 | 问题 | 状态 | 提交 |
|---|---|---|---|
| S1-1 | P0-1 / P0-2 / P1-1 命令面板跨菜单绕过检索与写入口 | ✅ 已修复 | `7872b34c` |
| S1-2 | P1-3 回收站仅内存态，重启丢墓碑；P2-14 restoreDeleted splice | ✅ 已修复（回收站持久化）/ 🟡 P2-14 经核实是 store 层兼容路径、有测试守护，保留不动 | `caaa43a6` + `3a29a9ee` |
| S1-3 | P1-6 无版本回滚路径 | ✅ 已修复 | `ac9b3254` |
| S1-4 | P0-3 文档部分 / P2-11 门禁与版本基线不自洽 | ✅ 已修复 | `c236de86` |

## 2. 逐任务说明

### S1-1 命令面板按「角色 + 模块」过滤

- **改动**：
  - `src/renderer/src/features/accessControl.js`：`COLLECTION_TO_MODULE` 补齐命令面板内容检索涉及的剩余集合（node/scores/dorm/warnhelp/comp/party/org/psych/meeting/safety/timetable/graduate/alumni/policy/feedItems/logs/reviewRounds/workSummaries/attachments/majorScores），避免 fallback 到 `|| sourceKey` 同名巧合误判。
  - `src/renderer/src/components/CommandPalette.vue`：基础命令按 `viewerRole` + `counselorOnly`/`module` 过滤；`contentResults` 按「集合→模块」换算后过 `canAccessDomain`；`studentResults` 与 `actionResults` 对无档案可见角色返回空。
- **复用 / 双单影响**：完全复用 `accessControl.js` 的 `viewerRole`/`canAccessDomain`/`COLLECTION_TO_MODULE`，未在业务页散写产品判断。辅导员端 `viewerRole()` 恒 counselor 全放行，零回归；班委端仅 cadre/student/anonymous 检索范围按矩阵收紧。
- **测试**：`EDU_APP_EDITION=cadre vitest` 运行 `accessControl.test.js`（新增 4 项检索口径）+ 新增 `tests/static/commandPaletteRole.test.js`（4 项源码守卫），共 21 项全绿；eslint 0。

### S1-2 回收站墓碑随 syncState 持久化

- **改动**：
  - `src/renderer/src/stores/mutation.js`：`recycleBin` 由独立数组改为读 `syncState().recycleBin`（与 `deadLetters` 同一持久化通道）；删除/恢复后 `notifySyncDirty()` 落盘；`syncState()` 补 `recycleBin` 归一化；`memorySyncState` 补 `recycleBin: []` 字段。
  - `system.js`/`lifecycle.js`/`snapshot.js`：syncState 初始化补 `recycleBin: []`。
  - `actions.js`：仅更新 `restoreDeleted` 注释，**保留**无 versionId 旧快照的 splice 兼容路径（它是 store 层对旧格式快照的兼容恢复，非页面绕过，且有 `restoreDeleted.test.js` 守护其行为——P2-14 因此判定为「不修」，避免破坏既有已测行为）。
- **复用 / 双单影响**：复用现有 `syncState` 持久化对象（`getExternalSyncState` 通道），不新增集合、不改 schemaVersion 协议；旧数据读入缺省即归一化，无迁移成本。两端共用 mutation 服务，一致生效。
- **测试**：`mutationContract.test.js` 新增 2 项（墓碑跨服务重建可恢复、缺省归一化），连同 `mutation`/`restoreDeleted`/`backup` 等 7 文件 136 项全绿；`typecheck:strict` 通过（干净 441）。

### S1-3 版本回滚路径

- **改动**：
  - 新增 `scripts/rollback-release.mjs`：纯本地文件操作，把 release 目录 latest.yml 指回「版本次新安装包」，校验目标 `.blockmap` 存在、留痕 `latest.yml.pre-rollback`；支持 `--dry-run` / `--dir`；绝不做远端操作。
  - 新增 `docs/runbooks/6.x-rollback-runbook.md`：回退判定、本地演练、正式回退、远端换源、已升级用户保留数据卸载旧装、回退后验证与留痕。
  - `build/installer.nsh`：防降级提示补充「先备份、卸载保留数据、装旧版」的完整回退指引（仅文案）。
- **复用 / 双单影响**：新增脚本与文档，不改业务代码、同步、数据结构；installer.nsh 仅文案。
- **测试**：`--dry-run`（无产物 / 双版本目录）与正式模式（改写 latest.yml + 留痕 pre-rollback）均验证通过；eslint 0、node --check 通过。

### S1-4 发布门禁文档对齐

- **改动**：
  - `docs/operations/release-quality-gates.md`：§2 硬门禁拆为「本机 / 打包机 / 显示环境 / 真机」四档，明确 smoke:cadre / visual:check / test:e2e 在本机开发环境无法运行、须在打包机/真机补证；新增「当前开发环境限制」说明；指向 6.x runbook。
  - `docs/plans/active/README.md`：版本基线 6.1.1 → 6.2.0。
- **验证**：`npm run check:docs` 通过（域 44 / 可见 39，v6.2.0）。

## 3. 回归证据

| 检查 | 结果 |
|---|---|
| `npx eslint src/ scripts/rollback-release.mjs` | 0 问题 |
| `npm run typecheck` | 通过 |
| `npm run typecheck:strict` | 通过（干净 441 / 清单 441，零错误） |
| `npm run check:static-policy` | 通过（30 / 30） |
| `npm run check:docs` | 通过 |
| `npm run build` | 通过（23.7s） |
| `npm run build:cadre` | 通过 |
| `npm run check:bundle` | 通过（首屏 bundle 校验通过） |
| 全量 `npx vitest run --no-file-parallelism` | 6936 passed / 2 failed / 58 skipped |

## 4. 全量的 2 个失败：定性为「既有，非本次引入」

| 失败 | 定性 | 证据 |
|---|---|---|
| `syncRuntime.test.js`「推送位点 ≠ 拉取位点」 | 既有缺陷（S-2 语义的既有测试问题） | 用 `git worktree` checkout 到基线 `683aeece` 复跑，同样 `1 failed / 6 passed`；本次 5 个提交未触碰 `syncRuntime.js` / `syncStore.js` |
| 全量并发下偶发 1 项（疑为相对导入/大文件引用/axe 扫描并发超时） | 已知 flaky | 串行复跑对应文件通过；与本次改动文件无交集 |

## 5. 本次无法验证、需在打包机/真机补证的清单

- `npm run smoke:cadre`：需 `release-cadre/` 打包产物（本机无）。
- `npm run visual:check`：需图形显示环境。
- `npm run test:e2e`：需 Playwright Chromium（本机未装）。
- 双机 / 三机同步真机验收：需多台同 WiFi 电脑。
- `npm audit --omit=dev`：外部进程记录 `tar 7.5.22` 生产依赖 4 项公告（既有，非本次引入），正式发版前需在可联网环境用官方 registry 复跑。

## 6. 距离可交付还差（后续阶段，未在本批执行）

- 阶段二 S2（数据安全与可靠性）：S2-1~S2-5（静态加密边界、备份恢复 diff/撤销、换班出口、审计日志口径、.ewclass 信任锚文案）。
- 阶段三 S3（体验/效率）：S3-1~S3-7（同步失败分级、冲突裁定 UI、AI 导入扩展、命令面板性能、首次安装便捷度、可访问性补盲、deviceGate 收紧）。
- 阶段四 S4（工程质量）：超大文件拆分、临时目录清理、CI continue-on-error 治理、版本号统一、加密扩大。

> 本批按用户「先停止外部进程、我继续」的指令，在并发进程完成后于稳定分支 `feat/2026-12-17-cadre-workbench-upgrade` 上完成阶段一；S2~S4 待用户继续确认后逐批推进。
