# 文档索引

本目录是项目的长期文档入口。执行计划在 docs/plans/，决策记录在 docs/adr/，发布与运维手册在 docs/runbooks/，审计记录在 docs/audits/。

## 从哪里开始

- 产品与架构总览：根目录 README.md
- 设计系统：根目录 DESIGN.md
- 发布流程：根目录 RELEASE_GUIDE.md
- 发布自动化：docs/runbooks/release-automation.md
- 批量导入类型覆盖审计：docs/audits/2026-10-22-import-types.md
- 当前工程计划：docs/plans/active/2026Q4-foundation-plan.md
- M3 验收记录：docs/plans/active/m3-acceptance.md
- M3 后优化计划：docs/plans/active/2026Q4-post-m3-optimization-plan.md
- AI 表达 / 导入类型 / 设置控制台：docs/plans/active/2026Q4-ai-import-ui-refinement.md
- 体验完善 v3（视觉收口后的功能与交互收尾）：docs/plans/active/2026Q4-experience-polish-v3-plan.md
- 体验完善 v2（历史稿，48 项）：docs/plans/active/2026Q4-experience-polish-v2-plan.md
- 决策记录：docs/adr/README.md
- G1 决策备忘（2026-10-21 已签字，A/B/C 暂缓）：docs/decisions/2026Q4-data-store-options.md
- 变更日志：根目录 CHANGELOG.md

## 目录约定

- docs/adr/：架构决策记录（ADR），一号一决策，状态可追溯。
- docs/plans/active/：正在执行的计划；完成后移入 archive/。
- docs/plans/archive/：历史执行计划，保留上下文，不再修改。
- docs/runbooks/：发布、密钥轮换、数据恢复等操作手册（T1/E 阶段补）。
- docs/audits/：一次性审计与覆盖矩阵，记录结论与后续优先级。
- docs/eval/：AI 评测方法、题库来源、人工盲测记录（后续补）。

## 当前状态

T1 / T2 / T3 已完成至 M3，M3 与 G1 均于 2026-10-21 签字；M3 后优化计划于 2026-10-22 执行完成并签字。当前发布 v2.14.3；V0–V8 视觉系统已完成，批量导入不占侧栏，学生/成绩/谈话统一页头与工具栏。下一步按体验完善 v3 收口功能与交互。

> 新增文档前先看本索引：长期文档放 docs/，临时计划放 docs/plans/active/，不要继续堆在根目录。