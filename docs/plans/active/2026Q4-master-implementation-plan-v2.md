# 2026Q4 整体实施计划 v2

> 状态：**待确认后执行**
>
> 基线：v3.3.3（辅导员工作平台与班干部工作平台均已发布）
>
> 本文整合：
> - `docs/plans/active/2026Q4-product-strategy-and-master-plan-v2.md`（总纲重定位稿）
> - `design-plans/2026Q4-class-review-v3.3-rebase.md`（班级评议计划重锚纪要）
> - `design-plans/2026Q4-class-review-v3.3-plan.md` v1.3（保留的 UI/交互规范）
> - `docs/plans/archive/2026Q4-v3.3.1-stabilization-hardening-plan.md`（现状审计）
> - `docs/architecture/dual-product-boundaries.md`（架构边界）
>
> 定位：**双端对等 + 数据单向**。班干部把班级做清楚，辅导员把全校管明白；辅导员端是正式数据最终源。
>
> 本文是实施阶段的唯一执行文档；分项计划与本冲突时以本文为准。

---

## 0. 已确认的核心决策（2026-10-25 用户确认）

1. **产品定位 B**：辅导员工作平台与班干部工作平台**功能对等**；班委/班长是班级执行与协作端，辅导员是跨班管理、汇总与决策端；数据单向向上汇聚。
2. **产品形态**：**安装包合并为一个**、安装时选角色（辅导员/班干部）；**更新源与 Release 仍各是两个**（装后各自独立更新、独立 userData、独立 Release），无“切换角色”入口。**安装包合一 ≠ 更新源合一。**
3. **商业化**：两端都付费，各两档 `basic/standard`；两端 30 天标准版试用，到期回落基础版；可另设组合购买渠道。
4. **班级权威**：一个班多个班委；**班长设备是班级权威**，班内冲突以班长数据为准；班委之间同班**全量直接同步**（不筛选）。
5. **上交/接收筛选**：班委/班长 → 辅导员走双向筛选——班委选择上交哪些信息，辅导员选择接收哪些信息，辅导员也可主动下发。
6. **重构起点**：先重写总纲与计划，再动代码；班级评议排在 classId + 同步底座之后。
7. **三条底线**：本地优先、离线可用；数字由结构化工具计算，AI 只建议不写库；同仓库双产品共享业务核心，不复制业务页。
8. **G1 门控**：局域网同步仍受 G1 决策门控（2026-10-21 签字暂缓）。Phase 2-2 开工前必须在 M3 确认点由用户签字放行；未放行则先完成 Phase 2-1（classId）与 Phase 3 的离线部分。

---

## 1. 定位与整体框架

### 1.1 一句话定位

> **班干部把班级做清楚，辅导员把全校管明白，同一个体系、两份完整产品。**

### 1.2 六层框架

```text
定位层  辅导员工作平台 + 班干部工作平台（双端对等 + 数据单向）
业务层  人 / 事 / 数 / 通 / 档 五条主线
数据层  班内一致 → 上交/接收 → 辅导员正式数据（classId 唯一主键）
形态层  单安装包选角色 → 独立更新/数据/档位
技术层  共享核心 + apps/cadre + main/cadre + 统一 mutation/outbox
演进层  P0 治理 → P1 信任 → P2 闭环 → P3 能力 → P4 深度 → v3.6 单安装包
```

### 1.3 业务主线

| 主线 | 模块 |
|---|---|
| 人 | 学生档案、家庭、心理、处分 |
| 事 | 日常记录、谈话、考勤、请假、班会、**班级评议** |
| 数 | 成绩、综合测评、学业预警、班级画像 |
| 通 | 通知、信息采集、AI 助手、政策 |
| 档 | 材料归档、导出、班级档案包、备份 |

双端差异只保留四类：单班/多班、数据权威、协作（同步/上交/下发）、产品身份（政策库/信息采集/授权档位/全校报表 vs 单班工作区/成员设备/交接导出/同步）。其余业务能力两端共享。

### 1.4 数据流

```text
班委设备 A ──┐
班委设备 B ──┼─(班内增量同步, 全量互传)─► 班内一致数据（班长裁定冲突）
班长设备  ──┘
                 │ 上交（班委勾选哪些信息）
                 ▼
        辅导员端 接收（辅导员勾选接收哪些）→ 正式数据（接收后班委不可再改）
                 │ 下发（辅导员主动推回某班）
                 ▼
        班委设备（可查看被下发内容）
```

---

## 2. 现状审计（v3.3.3）

| 项 | 现状 | 影响 |
|---|---|---|
| 版本 | v3.3.3 双端已发布 | 计划基线 |
| 测试 | 437 文件 / 5881 项通过；语句 92.2%、分支 82.48% | 覆盖高，但诊断/班委关键路径有盲区 |
| 视觉 | 辅导员端 140 张快照通过 | 班委端视觉需纳入 |
| CI | GitHub Actions 启动即失败（13 次） | 发布无远端硬门禁，退回本地人工 |
| 分支 | `codex/2026q4-batch-a-stabilization` 领先远端 | 未推送积压 |
| 版本漂移 | tag 指向不一致 | 无法唯一回指代码 |
| 班委闭环 | `classId` 未落地；局域网同步未启动 | 核心价值未闭环 |
| 写入治理 | 荣誉、党团会议、评议批次、工作总结仍直接 push/splice store | outbox/同步基线不可信 |
| 诊断 | `src/main/diag` 未接线，覆盖率 0% | 看似完成实际不可用 |
| 信任合规 | 未签名、无隐私政策、加密边界未成文 | 分发合规空白 |
| 档位 | 仍四档 | 与两档模型不符 |
| 复杂度 | 153 干净 / 203 strict 存量；AiChatPanel 99KB、StudentProfileDrawer 91KB | 维护成本上升 |
| 班级评议计划 | v1.3 基于 v3.2.0/本地切角色/schema 无兼容假设 | 需按本文第 8 章重锚 |

---

## 3. 目标与不做

### 3.1 目标

1. 恢复可信门禁与单一事实源（CI、分支、版本、文档）；
2. 落地信任合规：签名、隐私、加密、诊断、自检、两档；
3. 班委端价值闭环：记录级 `classId` + 局域网增量同步（班长权威 + 上交/接收筛选）；
4. 班级评议双端按新基线交付；
5. 单安装包 + 安装时选角色。

### 3.2 不做

- 不做账号密码、统一认证、防篡改权限（本地身份/安装时选角色只是产品分工）；
- 不做公网/服务器部署，同步只走局域网；
- 不做“切换角色”残留入口；
- 不做班委端功能缩水；
- 不做评议现场模式、大而全仪表盘、自动批量生成正式记录；
- 不做 OCR、在线审批流；
- 同步不做整库覆盖，冲突不静默覆盖；
- AI 不直接写业务数据。

---

## 4. 总体路线与版本地图

```text
Phase 0 治理收口              → v3.3.4
Phase 1 信任合规 + 两档收敛    → v3.3.4
Phase 2 数据与同步底座         → v3.4.0 (classId) / v3.5.0 (LAN 同步)
Phase 3 班级评议双端           → v3.5.x / v3.6（数据层依赖 Phase 2）
Phase 4 其他 P3/P4 能力        → 逐项 3.x
Phase 5 单安装包改造           → v3.6.0（建议）
```

依赖关系：

```text
Phase 0 → Phase 1 → Phase 2-1(classId) → Phase 2-2(LAN 同步) → Phase 3(班级评议)
                                                              ↘ Phase 4 / Phase 5 可并行评估
```

### 4.1 开工前必须解决的事项（前置清单）

| ID | 前置项 | 说明 | 责任人/来源 |
|---|---|---|---|
| PRE-1 | CI 配额/权限 | GitHub Actions 13 次启动即失败；恢复前发布走本地证据链 | P0-1 |
| PRE-2 | G1 签字放行 LAN 同步 | Phase 2-2 开工前必须由用户签字；未放行则同步后置 | M3 |
| PRE-3 | 代码签名方案 | 已定：使用自签名证书（已具备），不采购正式 CA 证书 | M1 |
| PRE-4 | 更新源/自建下载源 | 双端 latest.yml 与下载源确认 | P0-4 / M1 |
| PRE-5 | 旧数据现状确认 | 班级评议增量迁移前确认现有 `reviewRounds`/材料分类存量 | Phase 3 数据任务 |

---

## 5. Phase 0 · 治理收口（0.5–1.5 天）

### 任务

| ID | 任务 | 内容 | 验收 |
|---|---|---|---|
| P0-1 | 恢复 CI | 核查 Actions 配额/权限；恢复 tag 门禁 | 一次 tag 全绿；恢复前发布需本地 verify+E2E+视觉+双端冒烟四份证据 |
| P0-2 | 推平积压 | 推送或归并未推送提交 | 分支同步、无积压 |
| P0-3 | 版本分支统一 | 定唯一主线、合并分叉、清理 tag 漂移 | 三处版本一致、tag 可唯一回指代码 |
| P0-4 | 单一事实源 | 版本只读 package.json；产品身份只读 product-editions.json；计划入口只读 docs/README | 无散落版本/产品名 |

### 门禁

```text
npm run lint / typecheck / test:run / check:docs / check:bundle / visual:check
Electron 双端 smoke
```

### 任务细节

- **P0-1**：`git log --oneline -20` 核查 Actions 配置（`.github/workflows/`）与仓库 Settings；确认 billing/spending 限制；恢复后触发一次 tag 全绿；失败时保留本地证据链流程（verify+E2E+视觉+双端冒烟）并记录 runbook。
- **P0-2**：`git status`/`git branch -a` 盘点 `codex/2026q4-batch-a-stabilization` 领先提交；逐个推送或归并；结束后远端与本地一致。
- **P0-3**：定唯一主线（建议 `main`）；`git tag` 核对 3.0–3.3 指向；文档版本（`package.json`、`docs/README.md`、CHANGELOG）三处一致；漂移 tag 归档说明。
- **P0-4**：扫描 `package.json` 之外写死版本号/产品名的位置；统一读取 `package.json` + `src/shared/product-editions.json`；`docs/README.md` 指向唯一计划入口（本文件）。

---

## 6. Phase 1 · 信任、安全与合规（1–2 天）

| ID | 任务 | 内容 | 验收 |
|---|---|---|---|
| P1-1 | 代码签名 | 自签名证书 + 两条 asar fuse | 签名有效、asar 完整性可验 |
| P1-2 | 隐私政策 | 本地/出网边界与脱敏成文 | 设置「关于」+ 安装向导入口 |
| P1-3 | 加密边界 | 敏感模块/完整备份/.ewclass/诊断包四类默认策略与密钥找回 | 敏感字段导出默认加密 |
| P1-4 | 诊断包可审查 | 反馈前预览清单 | 敏感字段绝不入包 |
| P1-5 | 启动自检 | 异常退出 + 恢复点提示 | 「恢复/继续/导出留底」可选 |
| P1-6 | 档位收敛两档 | `TIER_IDS = basic/standard`；pro/flagship 并入 standard；删除 `role.cadre`；旧码映射 standard；班委端恢复档位/试用 UI | 双端两档、旧激活码不失效 |

### 任务细节

- **P1-1**：使用**自签名证书**（已具备 `scripts/sign-windows.ps1` + 签名脚本，不采购正式 CA 证书）；两端产物（counselor/cadre）都过签名；启用两条 asar fuse（`enableEmbeddedAsarIntegrityValidation` / `onlyLoadAppFromAsar`）；`grantFileProtocolExtraPrivileges` **保留默认**（实测关闭会白屏，见 electron-builder.yml 注释）；证书私钥本地保管。**自签名仍会显示「未知发布者」，留到有真实用户后再升级 CA 证书。**
- **P1-2**：成文隐私政策（本地存储范围、出网点：更新/模型下载/反馈；脱敏口径）；挂到「设置 → 关于」与安装向导；诊断与反馈入口同步引用。
- **P1-3**：四类加密策略（敏感模块字段、完整备份 ZIP、`.ewclass`、诊断包）默认加密 + 密钥找回码；导出界面标注加密状态。
- **P1-4**：诊断包导出前预览清单（文件、模块、是否含日志/学生数据）；敏感字段白名单校验；测试断言“关闭诊断后包里不含诊断文件”。
- **P1-5**：启动检测异常退出标记 + 恢复点存在时提示「恢复/继续/导出留底」；三选项 E2E。
- **P1-6**：`features/featureFlags.js`/`tierService.js`/`tierStore.js`/`tierDoc` 收敛 `basic/standard`；`pro/flagship` 能力并入 standard；删除 `role.cadre`；旧 `pro/flagship/team` 激活码映射 standard；班委端恢复档位与试用 UI；同步 modelAccess/测试/文档。

### 附加：诊断模块二选一

- 接线：`main/index.js` 初始化 createDiagnostics、preload 暴露 diag、renderer installDiagnostics、错误/网络/启动日志有测试轮转脱敏；
- 或移出主分支，不在主分支留“已完成”假象。

---

## 7. Phase 2 · 数据与同步底座（2–5 天）

### 7.1 P2-1 记录级 classId（1–2 天）

```js
cadreWorkspace = { classId: 'cls_xxx', name, source, createdAt }
```

- 创建时生成、永不复用；
- 页面筛选按 `classId`，不再只比较班名；
- `.ewclass` manifest 使用 `classId`；
- 旧工作区一次性迁移；
- 退出/重建语义：重建不复用旧关联；同名班/改名/重建 E2E；
- 业务记录 `reviewRounds/honor/finance` 关联统一 `classId + studentId`。

### 7.2 统一写入收口（C1 延续）

优先收口直接写 store 的组件：`ClassHonorsDrawer.vue`、`PartyMeetingsPanel.vue`、`ReviewRoundsDrawer.vue`、`WorkSummaryPanel.vue`。

统一写入契约：

```js
createRecord({ collection, record, reason })
updateRecord({ collection, id, patch, expectedRevision, reason })
deleteRecord({ collection, id, expectedRevision, reason })
restoreRecord({ collection, id, versionId, reason })
// 返回 { ok, record, operationId, revision, conflict }
```

- 全部走 mutation；operationId/revision/字段 diff/操作人与设备/outbox；
- 删除有墓碑和恢复；
- 静态门禁：业务集合禁止直接 push/splice/赋值。

### 7.3 P2-2 局域网增量同步（2–4 天）

> **前置：G1 签字放行**（见 4.1 PRE-2）。未放行时本任务整体后置到 M3 之后，其余任务继续。

**拓扑（三层）：**

```text
班内：班委设备 A/B/班长 全量互传（传操作，不传整库）
班 → 辅导员：交接批次（班委勾选上交）→ 辅导员勾选接收/拒绝
辅导员 → 班：主动下发
```

**协议：**

```text
发现设备（UDP）
→ 验证班级 classId 和设备
→ 交换游标（每设备 sequence）
→ 拉取缺失操作
→ 幂等应用（operationId）
→ 自动合并（非冲突字段）
→ 生成冲突（同字段双方保留）
→ 保存会话
→ 更新游标
→ outbox 对端确认后移除
```

**冲突模型：**

- 班内冲突：**班长版本为准**；班长离线则挂起，上线后裁定；
- 班 → 辅导员：接收前的冲突由辅导员人工选择；接收后以辅导员为准；
- 外班设备不能握手；设备撤销立即生效。

**交接批次（上交/接收筛选）：**

```js
cadreHandoffBatch = {
  id, classId, fromDevice, fromMember,
  moduleList,          // 勾选的模块：评议/荣誉/资助/学生/材料
  recordIds,           // 勾选的记录
  attachmentHashes,    // SHA256
  status: 'pending' | 'accepted' | 'declined',
  sentAt, decidedAt, decidedBy
}
```

- 班委“上交”界面按模块和记录勾选，未上交显示数量提示；
- 辅导员“接收”界面按班级/设备预览、勾选接收或拒绝；
- 接收按批次幂等；接收后数据进入正式库，参与跨班汇总；
- 拒绝留在班级侧，可重新上交；
- 辅导员可下发名单/审核结果给某班。

**附件：** 按 SHA256 去重传输，缺哪个传哪个。

**断网：** 本地照常工作；恢复连接后补同步；顶部同步状态 `已同步/同步中/未连接/有 N 条冲突/待接收 N 条`。

**验收：** 2/4/8 设备、班内全量互传、班长裁定、断线续传、冲突人工处理、上交/接收双向筛选、越界拒绝。

### 任务细节

- **P2-1 classId**：改 `cadreWorkspace` 结构与创建/迁移逻辑；`.ewclass` manifest 改 classId；页面筛选改 classId；同名班/改名/重建 E2E；旧工作区一次性迁移（备份先行）。
- **写入收口**：`ClassHonorsDrawer.vue`、`PartyMeetingsPanel.vue`、`ReviewRoundsDrawer.vue`、`WorkSummaryPanel.vue` 四个组件全部改走 mutation；加静态门禁（业务集合禁 push/splice）；补 operationId/revision/墓碑测试。
- **P2-2 同步**：`src/main/cadre/` 新增/完善 `syncDiscovery/syncAuth/syncServer/syncProtocol/syncStore/classPackage`；渲染层 `apps/cadre/` 新增 `CadreSyncCenter/CadreSyncDiff/CadreConflictResolver/CadreHandoffCenter`；协议状态机纯函数 + 2/4/8 设备 E2E + 断线续传 + 越界拒绝；班长权威与交接批次按 7.3 语义实现。

---

## 8. Phase 3 · 班级评议双端（详细设计）

> 排期依赖：Phase 2-1（classId）+ Phase 2-2（同步）完成后开工；可与同步并行设计，数据层先冻结。

### 8.1 范围与角色口径

| 维度 | 辅导员端 | 班委端 |
|---|---|---|
| 页面 | 独立 `/reviews` + 按评议/按班级双视图 + 跨班汇总 | 独立 `/reviews` 单班口径 |
| 建评议/编辑/归档 | ✅ 全部班级 | ✅ 本班 |
| 参与学生/decision | ✅ | ✅ |
| 材料上传/画廊 | ✅ | ✅ |
| 关联/生成荣誉资助 | ✅ | ✅ |
| 评议包导出/回收站 | ✅ 全部班级 | ✅ 本班 |
| 上交/接收 | 接收/拒绝/下发 | 勾选上交 |
| 冲突裁定 | 接收后全局权威 | 班长本班权威 |

### 8.2 数据模型（增量迁移，不做无兼容新基线）

`reviewRounds` 追加字段：

```js
{
  id, reviewType, title, className, term, reviewDate,
  status,            // draft / reviewed / archived
  committeeMembers: [{ name, role }],
  participants: [{
    studentId, studentNo, name, className,
    status,           // 参加 / 请假 / 未参加
    decision,         // 推荐/不推荐/通过/不通过/弃权/待定
    result, remark
  }],
  resultSummary, publicityDate, reviewedAt, archivedAt,
  deletedAt, deletedReason, copiedFromRoundId,
  notes, createdAt, updatedAt,
  updatedBy: { actorId, actorRole, deviceId }
}
```

- `honor/finance` 保留 `roundId` 单关联；`studentId` 必填；
- 写入走统一 mutation；`classId` 用于防串班；
- 增量迁移：只加字段，保留现有备份/导入/还原流程；
- 不删除“导入旧版 JSON”等现有能力（旧计划该假设作废）。

**存量数据迁移（增量，非无兼容基线）：**

1. `reviewRounds` 新字段补默认值：`participants=[]`、`reviewType='综合评优'`、`decision=''`、`deletedAt=null`、`copiedFromRoundId=null` 等；
2. `reviewType` 从旧 `module`（honor/finance）映射，不删旧字段；
3. participants 回填：按 `roundId` 反查记录，有 `studentId` 按学生去重；无 `studentId` 不按姓名静默合并，标 `identityPending` 进“待确认学生”；
4. 旧材料分类显示映射（不改元数据）：`reviewPhoto→现场照片`、`committeeSheet→评议表/签到`、`reviewRecord→评议记录`；
5. 迁移幂等：同一份数据迁移两次结果一致；迁移前自动备份；失败保留原库。

### 8.3 记录详情入口修复（Phase 3 前置任务 C0）

当前缺陷：`Honor.vue` 行点击进时间线；`Finance.vue` 表格行不响应点击；`Comp.vue` 获奖/成果行进时间线；`Party/Meeting` 同。

修复：

- 新增通用 `RecordDetailDrawer.vue`（props：collection/recordId/modelValue；材料区复用 AttachmentPanel）；
- 评优/家庭困难/竞赛获奖/成果/党团/班会点行开详情，操作区保留“详情”按钮；
- 时间线改为明确动作，不再抢占整行点击；
- `RecordTable` 增加 `row-click`，复选框/行内按钮不触发行点击；
- 赛事继续用现有 `CompDetailDrawer`；
- 详情展示：关键字段、材料画廊、所属评议及跳转、学生时间线、编辑/删除；
- 键盘 Enter 打开、关闭后焦点回到触发行、返回保留滚动位置；
- 验收：全部列表点行可开详情 + 键盘 + 返回焦点。

### 8.4 命令层

```js
createRound(store, payload, ctx)
updateRound(store, roundId, patch, ctx)
addParticipants / removeParticipant / setParticipantStatus
setParticipantDecision / bulkSetParticipantDecision / setParticipantResult
linkRecordToRound / moveRecordToRound / unlinkRecord / createRecordFromParticipant
softDeleteRound / restoreRound / purgeRound / copyRoundSettings
archiveRound / reopenRound / syncParticipantsFromRecords / buildReviewIntegrity
```

- 返回 `{ ok, code, changed, data, message }`，code 含 `OK|NOT_FOUND|CONFLICT|LOCKED|INVALID|DUPLICATE|FORBIDDEN|OFFLINE`；
- 校验 edition 上下文与单班范围；批内 studentId 唯一；一条记录一个 roundId；
- 幂等；批量一次命令一次保存；`expectedRevision` 冲突拦截；保存失败不报成功。

### 8.5 状态机与门禁

| 命令 | 草稿 | 已评议 | 已归档 | 回收站 |
|---|---|---|---|---|
| 基本信息 | 允许 | 只读 | 只读 | 禁止 |
| 增删学生 | 允许 | 禁止 | 禁止 | 禁止 |
| 改状态/decision | 允许 | 禁止 | 禁止 | 禁止 |
| 批次材料 | 允许 | 允许 | 禁止 | 禁止 |
| 关联/生成记录 | 允许 | 允许 | 禁止 | 禁止 |
| 归档 | 允许 | 允许 | — | 禁止 |
| 解锁 | — | — | 允许 | 禁止 |
| 软删除 | 允许 | 允许 | 允许 | — |
| 恢复/永久删除 | — | — | — | 允许 |

- 永久删除清空 `roundId`、材料进回收站、写 `syncTombstones`；
- 名单变化：新增学生显式补入（默认未参加），转出/改名不回写快照。

### 8.6 材料分类

```text
applicationSummary（可选）/ reviewSheet（必需）/ scenePhoto（必需）/ publicity（必需）/ reviewRecord（可选）/ other
honor: certificate（必需）+ application/approval/other
finance: application/proof/approval/other
```

- 图片缩略图 + 灯箱；PDF 文件卡；缺项直补；上传队列逐文件进度、失败单独重试；
- 缩略图主进程缓存，灯箱按需读原图。

### 8.7 页面与交互（沿用 v1.3 规范）

- 页头：唯一主操作 + 保存状态 + 身份/同步状态；检查条“准备归档？还差 N 项”；
- 两栏：左批次时间线（280–320px）、右详情（≥640px）；≤1024 两级；
- 学生表：表头/姓名列固定、decision 枚举、材料行内展开、批量条固定底部、未出结果筛选；
- 材料画廊、复制设置自动建议、回收站、归档确认、空态/加载/失败/只读/冲突统一；
- 记录详情抽屉：行点击/详情按钮开详情，时间线另设按钮，关闭焦点回到触发行；
- 键盘：Enter 开详情、Space 选中、Esc 关层、←/→ 切图；125%/150%、深色、`prefers-reduced-motion`。

### 8.8 评议包固定结构

```text
<班级>-<学期>-<评议名称>/
├ 00-说明.json
├ 01-评议结果.csv      （学号/姓名/班级/参与状态/决策/结果说明/关联记录/材料完整度）
├ 02-评议表/
├ 03-现场照片/
├ 04-结果公示/
├ 05-学生材料/<学号-姓名>/
└ 06-缺失清单.txt
```

- 导出前预览人数/材料/缺失；CSV 注入防护；ZIP 路径校验；数量/体积/磁盘限制；
- 班委端导出本班评议包；辅导员端可导出全部班级汇总包。

### 8.9 验收矩阵（评议部分）

| 场景 | 必须通过 |
|---|---|
| 新建并带出全班 | participants 无重复、快照正确、classId 正确 |
| 重复添加学生 | 只保留一条 |
| 关联已有荣誉 | roundId 写入、评议页可见 |
| 关联已属于其他评议 | 移动确认，不静默覆盖 |
| 生成荣誉 | 预填学生/班级/学期/roundId（只读），双向可见 |
| 软删除/恢复/永久删除 | 状态、关联、材料、回收站符合状态机 |
| 复制设置 | 只复制类型/标题/小组/备注 |
| 归档/解锁 | 归档只读、解锁确认 |
| decision | 可筛选、可统计，result 仅说明 |
| 上交/接收 | 班委勾选上交，辅导员接收/拒绝；接收后班委不可再改 |
| 班内冲突 | 班长版本为准；班长离线挂起 |
| 评议包 | 固定目录、CSV 安全、缺失清单 |
| 双端视图 | 辅导员按评议/按班级 + 汇总；班委单班 |

### 8.10 任务分解（逐一执行顺序）

| ID | 任务 | 主要文件 | 预估 | 依赖 | 验收 |
|---|---|---|---|---|---|
| C0 | 记录详情入口 | `components/record/RecordDetailDrawer.vue`、`Honor.vue`、`Finance.vue`、`Comp.vue`、`Party.vue`、`Meeting.vue`、`RecordTable.vue` | 1 天 | 无 | 点行开详情、键盘、焦点返回 |
| C1 | 数据模型与迁移 | `reviewRounds` 新字段、`utils/backup.js` 增量迁移、`reviewRounds.js` 重写、迁移 fixture | 1–2 天 | Phase 2-1 classId | 迁移幂等、旧数据不丢、旧分类映射正确 |
| C2 | 命令层 | `utils/review/commands.js`（含 actor/scope/revision 冲突、soft-delete/复制） | 1–2 天 | C1 | 单测全过、幂等、FORBIDDEN/CONFLICT |
| C3 | 独立评议页 | `domains/reviews/domain.js`、`main.js` import、`views/Reviews.vue`、批次时间线/学生表/材料画廊/回收站/复制设置 | 3–4 天 | C2 | B0 垂直链路 + 空态/窄屏/检查条 |
| C4 | 数据互通 | 关联/生成/移动/取消/软删除/恢复/永久删除；荣誉/资助表单不再直改 roundId | 2 天 | C3 | 双向关联、移动、学生生命周期 |
| C5 | 双视图与汇总 | Honor/Finance 按评议/按班级 + 未归入评议；辅导员跨班汇总 | 2 天 | C4 | 分组/计数/深链/空态 |
| C6 | 评议包与安全 | `main/attachmentsIpc.js` 固定 path、CSV 注入/ZIP 路径/体积限制、导出预览 | 1–2 天 | C3 | 固定目录、安全检查、缺失清单 |
| C7 | 双端适配 | editions 声明、单班上下文、班长标记、上交/接收界面 | 1–2 天 | Phase 2-2 | 双端口径一致、越界拒绝 |
| C8 | 回归与收口 | E2E、视觉、双端冒烟、CHANGELOG | 1–2 天 | C1–C7 | verify 全绿、双端冒烟 |

阶段内顺序：`C0 → C1 → C2 → C3 → C4 → C5 → C6`；`C7` 依赖 Phase 2-2，可并行准备 UI；`C8` 收尾。

---

## 9. Phase 4 与 Phase 5 任务明细

### 9.1 Phase 4 · 其他 P3/P4 能力（逐项确认）

| ID | 任务 | 范围 | 验收 |
|---|---|---|---|
| P3-1 | 预警引擎增强 | 归因→时序→组合→优先级/动作 | 口径修正测试通过，不再“按条不按天” |
| P3-2 | 语义检索 | 本地向量索引，模糊召回；数字查询仍走结构化工具 | 召回对比达到设定基线，不破坏离线 |
| P3-3 | 班级画像 | 班级趋势看板，与预警引擎共用 buildContext | 看板数据与结构化查询一致 |
| P3-4 | 数据库 revisit | 十万级基准后再决定 SQLite | 基准报告 + 决策 ADR |
| P3-6 | 能力审计与性能常态化 | 双端回归 + bench/bundle 硬指标 | 指标入 CI，不漂移 |
| P4-1 | 数据层 | 照片落盘防回写、flush 只序列化 dirty 集合、统一虚拟滚动、keep-alive 内存量化 | 内存/写放大指标下降 |
| P4-2 | AI 与规则 | buildContext 索引缓存、口径 bug、embedding 选型、流式早停 | 评测与延迟基线 |
| P4-3 | 同步协议 | 冲突模型先行、幂等/重放边界、附件 SHA256 复用 | 与 Phase 2-2 协议一致 |
| P4-4 | 主进程可靠性 | 备份/导出流式、异常退出一致性、托盘模型释放 | 崩溃注入测试 |
| P4-5 | 工程质量 | fast-check 属性测试、三类故障注入、十万级 + 内存 + TTI 基准 | 基准报告入库 |

### 9.2 Phase 5 · 单安装包改造（v3.6.0，建议）

1. 安装向导增加“选择角色”（辅导员/班干部）；
2. 共享部分只放一份（模型运行时 dll/.node），按角色只解对应资源；
3. 装后沿用各自 `userData`、更新源、Release；禁止安装后切换角色；
4. **更新源保持两个，不合并**：装成辅导员 → 走 `fudaoyuan-releases` 的 latest.yml，装成班干部 → 走 `fudaoyuan-cadre-releases` 的 latest.yml；两端可独立发版、独立修 bug，不强制锁同一版本号；
5. **Release 保持两个**：两个发布仓各自保留安装包、blockmap、latest.yml、SHA256SUMS；合并安装包只影响“首次下载安装”这一步，不影响装后自动更新；
6. 旧包继续可更新，新包作为统一入口；
7. 先行 ADR + 修改 AGENTS/架构文档，再动安装器代码；
8. 验收：干净机器安装选两角色各自可用、更新源各自正确、数据目录隔离、体积增量可控。

---

## 10. 同步与数据协议（跨阶段约束）

- 传操作不传整库；操作不可变；operationId 幂等；每设备独立 sequence；对端确认后移出 outbox；
- 同字段冲突人工处理；外班设备不能握手；设备撤销立即生效；
- `.ewclass` 包必含 manifest/schemaVersion/packageId/classId/来源设备/导出人/时间范围/模块清单/记录数量/附件清单/SHA256SUMS；
- 辅导员导入：先备份 → 预览 → 新字段/冲突处理 → 用户确认 → 原子写入 → importBatchId → 整批撤销。

---

## 11. 安全与合规

- 代码签名（三条 fuse）；
- 隐私政策：本地/出网边界、脱敏；
- 加密默认策略：敏感模块、完整备份、`.ewclass`、诊断包四类；
- 诊断包预览清单，敏感字段不入包；
- 同步 PIN/授权码 + 防中间人 + 即时撤销；
- CSV 公式注入、ZIP 路径穿越、文件类型/数量/体积限制；
- 演示模式姓名/照片/CSV 打码。

---

## 12. 测试与门禁

- 单元：命令/migration/integrity/同步协议状态机/inScope/share 状态机；
- 组件：评议页、详情抽屉、学生表、材料画廊、上交/接收列表、回收站、复制设置、身份/单班上下文；
- E2E：双端全链路（辅导员多班、班委单班）；评议主链路；同步 2/4/8 设备、断线续传、冲突、越界；
- 视觉：双端、新页面、125%/150%、深色；
- 静态策略、strict 棘轮、bundle 预算、`check:docs`；
- 发布前：`npm run verify` + 全量 E2E + 视觉 + 双端安装包冒烟。

---

## 13. 里程碑与用户确认点

| 里程碑 | 位置 | 确认内容 |
|---|---|---|
| M0 | Phase 0 后 | 治理收口结果 |
| M1 | Phase 1 后 | 签名/隐私/加密/诊断/自检/两档落地方式 |
| M2 | Phase 2-1 后 | classId 主键生成与退出/重建语义 |
| M3 | Phase 2-2 前 | 同步冲突模型 + 班长权威 + 上交/接收筛选 + 设备认证 |
| M4 | Phase 3 前 | 班级评议双端范围与排期 |

---

## 14. 风险登记

| 风险 | 等级 | 应对 |
|---|---|---|
| CI 无法恢复 | 高 | 本地证据链；替代 runner |
| 分支合并回归 | 高 | 合并前全量测试 + 双端回归 |
| classId 串数据 | 高 | 一次性迁移 + 同名班 E2E + 回滚 |
| 同步信任攻击 | 高 | PIN/授权码 + 防中间人 + 即时撤销 |
| 班长离线/滥用 | 中 | 冲突挂起等班长裁定；设备撤销立即生效 |
| 上交/接收遗漏 | 中 | 未上交数量提示；接收按批次幂等 |
| 评议迁移破坏存量 | 高 | 增量迁移 + 迁移前备份 + 回滚 |
| 密钥丢失 | 中 | 找回码/密钥备份随 P1-3 |
| 大文件拆分破视觉 | 中 | 一次拆一层，视觉必须通过 |
| 时钟偏移 | 中 | 冲突清单人工兜底 |

---

## 15. 停线与回滚

- 任一里程碑验收不通过：停止，回到上一确认点；
- 双端任一回归失败：该批次不进下一批；
- 数据迁移前自动备份 + 一键回滚；
- 发布失败：保留上一版 Release/blockmap。

---

## 16. 发布版本映射

| 阶段 | 版本 | 说明 |
|---|---|---|
| Phase 0 + 1 | v3.3.4 | 治理 + 信任合规 + 两档 |
| Phase 2-1 | v3.4.0 | classId 数据边界 |
| Phase 2-2 | v3.5.0 | 局域网同步（班长权威 + 上交/接收） |
| Phase 3 | v3.5.x / v3.6 | 班级评议双端 |
| Phase 4/5 | 3.x / v3.6.0 | 其他能力 / 单安装包 |

---

## 17. 完成定义（DoD）与执行约定

每个阶段完成必须满足：

- 代码可用，主路径无控制台错误；存量迁移按 8.2 规则，不新增与计划无关的兼容分支；
- 角色/单班差异通过 edition 上下文和 capability 表达，不在业务页散写判断；
- 所有业务写入走 mutation（operationId/revision/outbox）；
- 单元/E2E/视觉/静态门禁通过；`npm run verify` 通过；
- 空态、加载、失败、只读、键盘、125%/150% 齐全；
- 文档与代码一致，`check:docs` 通过；
- 阶段可独立运行、独立验收。

执行约定：

1. 按第 21 节六个大批次 B1→B6 执行；批内按第 20 节任务顺序逐一完成，批次边界汇报；
2. 不每任务停下等确认；只在 PRE 项需要用户决策、产品口径无法从本计划推导、不可恢复失败、需要发布授权时暂停；
3. 任务间不重置工作区，每个任务独立提交，不把半成品合入主线；
4. 发布动作单独确认；
5. 全部任务通过 DoD 才算任务完成。

---

## 18. 文档同步清单（本计划变更时同步）

- `AGENTS.md`
- `docs/architecture/dual-product-boundaries.md`
- `docs/plans/active/2026Q4-product-strategy-and-master-plan-v2.md`
- `design-plans/2026Q4-class-review-v3.3-rebase.md` / 班级评议计划 v2.0
- `docs/README.md`

---

## 19. 开工前确认清单

- [ ] 定位 B（双端对等 + 数据单向）成立；
- [ ] 单安装包 + 安装时选角色，装后独立更新/数据；
- [ ] 两端都付费、各两档、30 天试用；
- [ ] 班长班级权威、班内全量互传、上交/接收双向筛选；
- [ ] 班级评议排在 Phase 2（classId + 同步）之后；
- [ ] Phase 0 先恢复 CI/分支/版本/单一事实源；
- [ ] Phase 1 完成签名/隐私/加密/诊断/自检/两档；
- [ ] PRE-2：G1 签字放行局域网同步（未放行则 Phase 2-2 后置到 M3）；
- [ ] PRE-3：代码签名方案确认（自签名，不采购正式 CA 证书）；
- [ ] PRE-4：双端更新源/下载源确认；
- [ ] 执行约定：阶段边界汇报，不每阶段停；发布单独确认。

---

## 20. 总任务清单（逐一执行顺序）

```text
Phase 0  P0-1 → P0-2 → P0-3 → P0-4
Phase 1  P1-1 → P1-2 → P1-3 → P1-4 → P1-5 → P1-6（+ 诊断二选一）
Phase 2  P2-1(classId) → 写入收口(C1) → P2-2(LAN 同步，需 G1 放行)
Phase 3  C0 → C1 → C2 → C3(B0 垂直链路先行) → C4 → C5 → C6 → C7(依赖 P2-2) → C8
Phase 4  P3-1 → P3-2 → P3-3 → P3-4 → P3-6 → P4-1 → P4-2 → P4-3 → P4-4 → P4-5（逐项确认）
Phase 5  单安装包改造（ADR → AGENTS/架构 → 安装器 → 验收）
```

执行规则：

1. 按上述顺序逐一完成，每个任务独立提交、独立验证；
2. 任务完成 = 该任务验收项全部通过 + 门禁通过（lint/typecheck/test/静态/视觉按任务相关子集）；
3. 任务之间不跨做、不并行合并提交；
4. 每完成一个 Phase 在边界汇报：改动文件、验证命令、结果、风险、下一任务；
5. 不每任务停下来等确认；只在 PRE 项需要用户决策、出现本计划无法推导的产品口径、不可恢复失败、需要发布授权时暂停；
6. 全部任务通过 DoD 后任务结束，发布动作单独确认。

---

## 21. 大批次划分（B1–B6）

任务按六个大批次执行；批内任务逐一完成，批间不重置工作区。

| 批次 | 包含 | 预估 | 版本 | 前置 |
|---|---|---|---|---|
| B1 | Phase 0 + Phase 1 | 1.5–3.5 天 | v3.3.4 | PRE-1/3/4 |
| B2 | Phase 2-1 + 写入收口 | 2–3 天 | v3.4.0 | B1 |
| B3 | Phase 2-2 局域网同步 | 2–4 天 | v3.5.0 | B2 + G1 放行 |
| B4 | Phase 3 班级评议 C0–C8 | 12–16 天 | v3.5.x / v3.6 | B3（C7 依赖 B3；C0–C6 可在 B2 后并行准备） |
| B5 | Phase 4 P3/P4 | 逐项 | 3.x | 逐项确认 |
| B6 | Phase 5 单安装包 | 待 ADR | v3.6.0 | B1–B4 验收通过 |

### B1 · 治理与信任合规

- 目标：恢复可信门禁、单一事实源、信任合规、两档收敛。
- 准入：PRE-1（CI 权限核查）、PRE-3（证书）、PRE-4（更新源）确认。
- 退出：CI 一次 tag 全绿；分支无积压；版本/文档一致；签名/隐私/加密/诊断/自检/两档六件事有测试背书；v3.3.4 发布准备就绪。

### B2 · 数据底座（classId + 写入收口）

- 目标：业务数据可以唯一标识、可以生成同步基线。
- 准入：B1 通过。
- 退出：同名班/改名/重建 E2E 通过；四个直写组件改走 mutation；静态门禁拦截直写；v3.4.0 发布准备就绪。

### B3 · 局域网同步

- 目标：班内一致 + 班长权威 + 上交/接收筛选。
- 准入：B2 通过 + G1 签字放行（PRE-2）。
- 退出：2/4/8 设备、断线续传、冲突人工处理、班长裁定、交接批次双向筛选、越界拒绝全过；v3.5.0 发布准备就绪。

### B4 · 班级评议双端

- 目标：班级评议在两端完整可用，数据随 B3 同步上交。
- 准入：B3 通过（C0–C6 可在 B2 后开始设计/开发，联调等 B3）。
- 退出：8.9 验收矩阵全过 + 双端冒烟 + 评议迁移幂等；版本按 16 节映射发布。

### B5 · 能力增强（逐项）

- 目标：预警增强、语义检索、班级画像、数据库 revisit、能力审计与性能常态化、深度优化。
- 准入：逐项用户确认（M4）。
- 退出：单项验收 + 全量回归 + 指标入库。

### B6 · 单安装包改造

- 目标：一个安装包、安装时选角色、装后独立更新/数据。
- 准入：B1–B4 验收通过 + ADR + AGENTS/架构文档修订。
- 退出：干净机器安装选两角色各自可用、更新源正确、数据目录隔离、体积增量可控。

批内提交约定：

- 每个任务独立 commit；任务验收 + 门禁通过后才进入下一任务；
- 批次退出前跑一次全量 `npm run verify` + 双端冒烟；
- 批次边界向用户汇报：改动文件、验证命令、结果、风险、下一批次；
- 批次内遇到 PRE 级决策或不可恢复失败时暂停并汇报。
