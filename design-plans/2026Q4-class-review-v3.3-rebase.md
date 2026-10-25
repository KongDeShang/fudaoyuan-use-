# 班级评议双端计划 v2.0 —— 重锚纪要

> 状态：**已整合进 `docs/plans/active/2026Q4-master-implementation-plan-v2.md`（Phase 3 第 8 章）**；本纪要作为修订记录保留。
>
> 基线：**v3.3.3**（辅导员端与班委端均已发布）
>
> 上级依据：`docs/plans/active/2026Q4-product-strategy-and-master-plan-v2.md`（定位 B：双端对等 + 数据单向）
>
> 关联架构：`docs/architecture/dual-product-boundaries.md`

---

## 1. 为什么重锚

v1.3 计划是在旧基线（v3.2.0、无真实用户、本地切角色、schema v8 无兼容）上写的。主仓库实际已到 v3.3.3，且已确认：

- 双产品已发布，同仓库共享核心 + edition 过滤；
- 一个安装包、安装时选角色，装后无“切换角色”；
- 两端都付费、两档（basic/standard）、30 天试用；
- 统一 mutation（operationId/revision/outbox）与 `.ewclass` 交接已存在；
- 记录级 `classId` 与局域网同步尚未落地（P2-1 / P2-2）；
- 班级评议在总纲里是 P3-5，排在同步之后。

因此 v1.3 中的角色模型、同步模型、schema 与“不兼容旧数据”假设全部作废，按本纪要重锚。

---

## 2. 重锚后的角色模型

| v1.3（作废） | v2.0（重锚） |
|---|---|
| 本地“切换角色”+ `settings.roleProfile` | 安装时选角色：counselor edition / cadre edition |
| `role.cadre` / `sync.lan` 功能开关 | 删除 `role.cadre`；能力按 edition + 档位过滤 |
| 班委/班长在同一应用内切换 | cadre edition 安装即单班；班长标记放在班委协作数据里 |
| 命令 `inScope(actor, className)` 手工传 actor | 共享上下文 `currentWorkspace`/`currentEdition`/`writeStrategy` |

重锚后的身份：

```js
// cadre edition 的工作区/成员设备数据（沿用现有 apps/cadre 命名空间）
cadreMembers / cadreDevices
// 同班多个班委设备中，一台标记为班长（权威）
{ deviceId, isMonitor: true }
```

- 辅导员端：多班、按评议/按班级双视图、跨班汇总、接收/审核/下发；
- 班委端：单班、全部评议功能一致（建评议、带名单、decision、材料、关联/生成荣誉资助、导出本班评议包、回收站）；
- 班长设备：本班同步冲突裁定权威。

---

## 3. 数据模型重锚

- **不再**“schema v8 新基线、不兼容旧数据、移除旧 JSON 导入”；
- 班级评议新字段（`reviewType/participants/decision/deletedAt/deletedReason/copiedFromRoundId/publicity*`）按**增量迁移**加入，保留现有备份、导入、还原流程；
- 所有评议/荣誉/资助写入走统一 mutation：operationId / revision / 字段 diff / 操作人与设备 / outbox；
- 记录级 `classId` 落地后，评议批次、参与学生、荣誉/资助关联都以 `classId + studentId` 为准，防同名班串数据；
- `decision` 枚举、软删除/回收站、复制设置、评议包固定结构继续沿用 v1.3。

---

## 4. 同步与上交/接收重锚

v1.3 自研 `syncShares` 改为**交接批次 + 同步协议**：

```text
班内：班委设备 A/B/班长 之间全量互传（传操作，operationId 幂等，outbox 确认）
      冲突：班长版本为准；班长离线则挂起，上线后裁定

班 → 辅导员：班委勾选评议批次/荣誉/资助/学生/材料生成交接批次
      辅导员预览后勾选接收或拒绝；接收后成为正式数据，班委不可再改

辅导员 → 班：辅导员主动下发（名单、审核结果等）
```

- 交接批次复用 `.ewclass` manifest 的模块清单语义（classId/packageId/模块清单/记录数量/附件清单/SHA256SUMS）；
- 接收按交接批次幂等，重复上交只保留最新批次；
- 未上交的信息在班委端显示数量提示，防止漏交；
- 同步 UI（上交/接收/冲突清单/同步状态）按 v1.3 的 8.12/8.16 规范实现，但落点改为 `apps/cadre/` + `main/cadre/`。

---

## 5. 实施切片重锚

```text
0  记录详情入口（不变，独立可提交）
A  数据与命令层：classId 依赖 + 统一 mutation/outbox + decision 枚举 + 增量迁移
B  独立评议页（B0 垂直链路 + 两栏 UI，双端共用）
C  关联/生成/移动荣誉资助
D  双视图：辅导员按评议/按班级 + 汇总；班委单班口径
E  材料策略、固定评议包、导出安全、视觉回归
S  同步：main/cadre 协议 + 班内全量互传 + 班长权威 + 交接批次上交/接收
```

- 删除 v1.3 的切片 R（身份与范围）——身份由 edition 承担；
- 班级评议排在总纲 P2（classId + 同步底座）之后实施；
- 数据层未通过 classId + mutation/outbox 验收前，不进入 B。

---

## 6. v1.3 内容取舍

**继续有效（照用）：**

- 8.0 记录详情入口（切片 0）；
- 8.2–8.17 页面骨架、详情抽屉、学生表、材料、状态、键盘/响应式等全部 UI 规范；
- 4.2.1 `decision` 结构化；4.3 材料分类；5.1 状态机与门禁；5.4 名单变化；
- 软删除/回收站、复制设置、固定评议包、导出安全（8.11）；
- 7.4 并发/幂等/保存事务、7.5 校验、11 验收矩阵的 UI/功能部分；
- 14 DoD、15 执行与汇报约定。

**作废（以本纪要为准）：**

- v1.3 的 2.1/2.2 角色与同步拓扑（改按本纪要 2/4 节）；
- `settings.roleProfile`、`syncShares` 数据结构；
- “schema v8 新基线、不兼容旧库、移除旧版 JSON、不做 v7 迁移”整套假设；
- 切片 R；
- `role.cadre` / `sync.lan` 开关方案。

---

## 7. 下一步

1. 用户确认总纲 v2 与本纪要；
2. 把本纪要合并进 `2026Q4-class-review-v3.3-plan.md`（生成 v2.0 全文），并标注 v1.3 作废；
3. 更新 `docs/architecture/dual-product-boundaries.md`：班长权威、班内全量互传、交接批次上交/接收；
4. 待 P2（classId + 同步底座）完成后再启动班级评议实现。

**当前只写计划，没有修改业务代码。**
