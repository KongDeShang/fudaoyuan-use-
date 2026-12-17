# 活跃计划执行索引

- 更新日期：2026-12-17
- 当前版本基线：6.1.1 已发布 / `master`
- 当前唯一执行队列：`2026-12-17-pc-app-gap-implementation-plan.md`

## 1. 当前执行

| 计划 | 状态 | 说明 |
|---|---|---|
| [PC 端班级事务差距补齐（2026-12）](2026-12-17-pc-app-gap-implementation-plan.md) | 执行中 | B0 口径已确认（2026-12-17），按 B1 → B2 → B3 推进；手机端/服务端挂起 |
| [全面深度测评与问题优化闭环](2026Q4-deep-assessment-and-remediation-plan.md) | blocked-external | 负责本轮测评、整改、复测、评分和发布结论（等待真机/模型外部条件，作为输入） |

执行规则：

- 本文件所指计划是当前唯一的逐项执行队列；
- 其它活跃计划作为输入、历史背景或候选 backlog；
- 其它计划中的未完成项必须被本计划吸收为问题或后续决策，不能与本计划并行“各自开工”；
- 任何与 `AGENTS.md`、ADR 或本计划冲突的内容，先冻结口径，再进入整改。

## 2. 作为本轮重点输入的活跃计划

| 计划 | 用途 |
|---|---|
| [5.x 稳定发布与后续推进](2026Q4-5.x-continuation-plan.md) | 5.x 后续能力与已知遗留 |
| [真机验收 + 换机闭环 + 发布信任链](2026Q4-two-machine-acceptance-and-recovery-plan.md) | E4 真机、换机和发布演练输入 |
| [全面收尾优化完善（5.2 收口）](2026Q4-full-finishing-and-optimization-plan.md) | 5.2 候选整改项 |
| [架构收口 G 系列](2026Q4-architecture-hardening-plan.md) | 安全、存储和架构技术债 |
| [局域网同步 v2](2026Q4-lan-sync-v2-optimization-plan.md) | 同步、附件、续传和诊断输入 |
| [双端优化总计划](2026Q4-dual-edition-optimization-plan.md) | 双端差异、班委边界和产品一致性 |
| [双端执行规格](2026Q4-dual-edition-execution-spec.md) | 批次拆解参考 |
| [AI 本地智能化](2026-11-02-ai-local-smart-plan.md) | AI 智能路线（本地封顶）：smart 档（30B-A3B-2507）、撰写模式、并发排队、总结撰写版、前情按档放宽；**v6.0.0 已发布（2026-11-03）**，剩余真人/真机补证 |
| [「最后一厘米」体验计划](2026-11-03-ux-last-centimeter-plan.md) | 现有功能的就地体验收口：术语人话化、拼音搜索、最短路径标注、录入焦点三件套、备份/下载时刻感等 19 项；**已完成（2026-11-20，六批全部落地），随 v6.2.0 发布** |
| [AI 两缺陷修复](2026-11-03-ai-defect-fixes-plan.md) | 批 1 回归修复（smart 档正文白名单漏改）+ 班委端 AI 班级作用域（跨班红线）；**已完成，随 v6.1.0 发布（2026-11-04）**；批 2 遗留的 AI 面板读侧缺口已于 2026-11-18 补漏收口 |
| [AI 模型主笔](2026-11-03-ai-model-author-plan.md) | 规则秒答保底 + 模型后台写全文后替换上屏（8B/30B 启用，300ms 首反馈不破）；**已完成，随 v6.1.0 发布（「AI 深度回答」，2026-11-04）**；backlog 的**电话/心理/家庭三个查询工具已于 2026-11-20 补齐**，随 v6.2.0 发布 |

## 3. 已基本完成但保留历史记录的计划

| 计划 | 状态 |
|---|---|
| [UX / 交互 / UI 质感提升](2026Q4-ux-interaction-polish-plan.md) | 已完成 |
| [项目稳定化与双产品底座](2026Q4-project-stabilization-and-dual-product-foundation-plan.md) | 已完成 |
| [班委端单班体验收口](2026Q4-cadre-single-class-polish-plan.md) | 已完成 |
| [AI / 导入 / 设置控制台](2026Q4-ai-import-ui-refinement.md) | 已完成 |
| [体验完善 v3](2026Q4-experience-polish-v3-plan.md) | 已完成 |
| [最终清扫](2026Q4-final-sweep-plan.md) | 已完成 |
| [班委端改造与首页打磨（5.3）](../archive/2026Q4-cadre-renovation-and-home-polish-plan.md) | 已发布并归档 |

保留原因：它们的验收结论、守卫和问题背景仍被本轮测评引用。

## 4. 需要在本轮中重新确认的候选计划

以下计划不应直接开工，相关未完成项必须先被本轮测评确认并纳入唯一任务队列：

- `2026Q4-remaining-tasks-plan.md`
- `2026Q4-master-implementation-plan-v2.md`
- `2026Q4-product-strategy-and-master-plan-v2.md`
- `2026Q4-product-vision-and-master-plan.md`
- `2026Q4-vision-implementation-plan.md`
- `2026Q4-deep-optimization-plan.md`
- `2026Q4-deep-optimization-remaining-plan.md`
- `2026Q4-open-source-adoption-plan.md`
- `2026Q4-experience-polish-v2-plan.md`

## 5. 计划状态规则

```text
待确认 → 执行中 → 已完成 → 已归档
             └→ 被替代/已废弃
```

- 同一时间只有一个主执行队列；
- 任务完成必须有测试或 E4 证据；
- 计划完成后移入 `archive/`；
- 不删除历史计划；
- 引用路径必须可解析。

