# 文档索引

本目录是项目的长期文档入口。执行计划在 docs/plans/，决策记录在 docs/adr/，发布与运维手册在 docs/runbooks/，审计记录在 docs/audits/。

## 从哪里开始

- 长期开发强制规则：根目录 AGENTS.md
- 双产品架构与维护边界：docs/architecture/dual-product-boundaries.md
- 产品与架构总览：根目录 README.md
- 设计系统：根目录 DESIGN.md
- 发布流程：根目录 RELEASE_GUIDE.md
- 发布自动化：docs/runbooks/release-automation.md
- 批量导入类型覆盖审计：docs/audits/2026-10-22-import-types.md
- 双端优化与密钥发放平台建议书（2026-10-28，含三份计划的索引与状态）：docs/audits/2026-10-28-optimization-recommendations.md
- 优化升级建议（2026-10-29，v4.2.2 现状版，P0/P1/P2 收口与功能升级）：docs/audits/2026-10-29-optimization-upgrade-proposal.md
- 当前唯一执行队列：docs/plans/active/README.md
- 全面深度测评与问题优化闭环（执行中）：docs/plans/active/2026Q4-deep-assessment-and-remediation-plan.md
- 深度测评基线：docs/audits/2026-10-30-deep-assessment-baseline.md
- 深度测评问题台账：docs/audits/2026-10-30-deep-assessment-issues.md
- 深度测评需求追溯：docs/audits/2026-10-30-deep-assessment-trace-matrix.md
- 历史产品/实施计划（仅作输入，不并行开工；以 active/README 为准）：docs/plans/active/2026Q4-product-strategy-and-master-plan-v2.md、docs/plans/active/2026Q4-product-vision-and-master-plan.md、docs/plans/active/2026Q4-vision-implementation-plan.md、docs/plans/active/2026Q4-master-implementation-plan-v2.md
- 班级评议计划重锚纪要（v1.3 冲突修正，在 design-plans）：design-plans/2026Q4-class-review-v3.3-rebase.md
- v3.3.1 后稳定化与班委边界计划：docs/plans/archive/2026Q4-v3.3.1-stabilization-hardening-plan.md
- M3 验收记录：docs/plans/archive/m3-acceptance.md
- M3 后优化计划：docs/plans/archive/2026Q4-post-m3-optimization-plan.md
- AI 表达 / 导入类型 / 设置控制台：docs/plans/active/2026Q4-ai-import-ui-refinement.md
- 体验完善 v3（视觉收口后的功能与交互收尾）：docs/plans/active/2026Q4-experience-polish-v3-plan.md
- 体验完善 v2（历史稿，48 项）：docs/plans/active/2026Q4-experience-polish-v2-plan.md
- 项目稳定化与双产品底座计划：docs/plans/active/2026Q4-project-stabilization-and-dual-product-foundation-plan.md
- 决策记录：docs/adr/README.md
- G1 决策备忘（2026-10-21 已签字，A/B/C 暂缓）：docs/decisions/2026Q4-data-store-options.md
- 变更日志：根目录 CHANGELOG.md

## 目录约定

- `AGENTS.md`：仓库级强制开发规则；AI 和开发者开始修改前必须先读。
- `docs/architecture/`：跨模块架构边界、目录所有权和长期维护规则。
- docs/adr/：架构决策记录（ADR），一号一决策，状态可追溯。
- docs/plans/active/：正在执行的计划；完成后移入 archive/。
- docs/plans/archive/：历史执行计划，保留上下文，不再修改。
- docs/runbooks/：发布、密钥轮换、数据恢复等操作手册（T1/E 阶段补）。
- docs/audits/：一次性审计与覆盖矩阵，记录结论与后续优先级。
- docs/eval/：AI 评测方法、题库来源、人工盲测记录（后续补）。

## 当前状态

T1 / T2 / T3 已完成至 M3，M3 与 G1 均于 2026-10-21 签字；v3.3.3 已于 2026-10-25 发布（辅导员端与班委端双产品同步）。v3.6.0 于 2026-10-26 发布：单安装包安装时选角色、班级评议总览与记录详情入口、档位收敛两档、隐私政策、十万级存储基准与写入层属性测试。当前项目稳定化计划的批次 A–E 已完成：双产品边界、产品身份、独立构建安装、独立数据目录和双更新源均已落地；统一 mutation 已覆盖用户页面写入，并生成与用户日志分离的脱敏变更流水和本机 outbox；普通表格与政策附件入库会先创建本机恢复点，表格导入以原子批次提交并支持日志裁剪后的撤销；`.ewclass` 班级交接包已完成 manifest、模块清单、逐项 SHA256 校验、敏感模块加密，以及辅导员端备份、预览、逐项批准与原子导入；班委端已有单班工作区、真实/演示班隔离、退出提示、共享业务页复用、成员设备身份和交接导出；记录材料 v1–v4（附件、评议批次、党团会议、班级荣誉）已并入本线。

2026Q4 剩余任务已推进（分支 `codex/2026q4-batch-a-stabilization`）：**局域网同步已落地**（配对/会话/撤销、UDP 发现、HTTP 传输、附件 SHA256 去重、多设备 E2E），不再受 G1 门控；**班级评议 C1–C8 完成**（数据模型迁移、命令层状态机、参与学生、数据互通、评议包安全）；**预警引擎深度增强完成**（归因 why、关键词 90 天窗口、4 条时序规则、组合规则、预警强度、规则动作）；**语义检索已搭好**（政策/帮助 BM25 索引、混合检索、声明级护栏；embedding 随包接线完成，真实模型 spike 待下载后验证）；出勤率口径改「缺勤占比」。未完成项与逐项确认见 `docs/plans/active/2026Q4-remaining-tasks-plan.md`。

**v4.0.0 已就绪待发布**：版本号三处（package.json / CHANGELOG / RELEASE_NOTES）与推广页一致；数据层照片防回写、流式备份/导出、长列表统一增量渲染、keep-alive 内存预算、AI 索引缓存与考勤口径收口、双产品边界门禁、推广页校验与 bench/bundle 入 CI 均已完成；`npm run verify` 全绿（6060 项测试），counselor/cadre/unified 三产物打包与 verify:package、双端冒烟、140 张视觉基线全部通过。剩余仅 R-3（打 tag 并推送两个发布仓的 Release），需产品负责人授权。

**v5.0.0 已发布（2026-10-29）**：合并 codex 分支全部功能与 class-review 历史设计档案，版本升至 5.0.0；完整 verify（6294 项测试）、三产物构建与 verify:package、双端冒烟、41 项 E2E、140 张视觉快照全部通过。局域网同步保持 `preview`，待真机签字后切 `standard`；后续 G/OS/P3/P4 任务统一由 `docs/plans/active/2026Q4-5.x-continuation-plan.md` 继续推进。

**v5.4.0 已发布（2026-11-01）**：班干部工作平台完成单班数据边界、学生档案独立页、紧凑列表、横向时间线、自定义荣誉类型与授权入口恢复；6436 项单测、46 项 E2E、144 张视觉快照、AI 评测和三端冒烟通过。统一包、辅导员更新包和班干部更新包已自签名并发布到各自仓库，两个 Release 均为 Latest。详细记录见 `docs/runbooks/5.4.0-release-runbook.md` 与 `docs/audits/2026-11-01-release-artifacts-v5.4.0.md`。

**v5.5.0 已发布（2026-11-02）**：新增班干部端首次引导、班级评议纵向时间线、1600px 宽屏工作区与更完整的演示数据；6448 项单测、48 项 E2E、144 张视觉快照、AI 评测和三套签名安装包冒烟均通过。统一包、辅导员更新包和班干部更新包已发布到各自仓库，两个 Release 均为 Latest。详细记录见 [5.5.0 发版 Runbook](runbooks/5.5.0-release-runbook.md) 与 [正式产物记录](audits/2026-11-02-release-artifacts-v5.5.0.md)。

> 新增文档前先看本索引：长期文档放 docs/，临时计划放 docs/plans/active/，不要继续堆在根目录。
