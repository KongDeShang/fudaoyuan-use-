# 班委端 ↔ 辅导员端 数据同步与权限专项审查

- 日期：2026-12-02
- 版本：v6.2.0（package.json）
- 范围：`src/main/cadre/**`、`src/renderer/src/apps/cadre/**`、`src/renderer/src/utils/cadre/**`、`src/renderer/src/stores/mutation.js`、`src/main/cadre/classPackage*.js`、`src/renderer/src/components/import/ClassPackageImportDialog.vue`
- 方法：静态代码路径走读 + 与 `AGENTS.md` / ADR-011 / ADR-015 逐条对照
- **执行限制**：本机 `node_modules` 未安装，`npm run verify`、`vitest`、`npm run smoke` 均无法运行；下文结论全部来自代码路径推导，已尽量给出可复现的触发点，未做真机验证的内容会标注「假设 / 需补充信息」。

---

## 0. 先澄清一个事实模型（否则结论会跑偏）

用户描述里的「导员端 / 学生端」在本仓库中实际是：

| 概念 | 代码中的实体 | 是否同时在线 |
|---|---|---|
| 导员端 | `counselor` edition（辅导员工作平台） | 否 |
| 学生端 | `cadre` edition（班干部工作平台，使用者是班委成员，**没有面向普通学生的客户端**） | 班委设备之间同时在线 |
| 两端之间 | 只有 `.ewclass` 班级交接包，人工传输（U 盘/微信）+ 手工导入 | 否 |

因此「同步机制」实际有两条完全独立的通道：

```text
通道 A（类 P2P，星型）：班委设备 A ──push/pull──> 主节点设备 H <──push/pull── 班委设备 B
通道 B（离线文件）：班委端 导出 .ewclass ──人工拷贝──> 辅导员端 导入预览 → mutation 落库
```

**两条通道之间没有自动衔接**：辅导员端不监听、不拉取、不推送；班委端也不"上传"到任何服务器。这是产品设计选择（local-first），但意味着「上传」在体验上=手动导出/导入。

> 说明：以下「学生端」一律指班委端。

---

## 1. 同步机制评估（通道 A）

### 1.1 数据流向与职责划分

| 层 | 位置 | 职责 | 是否可信 |
|---|---|---|---|
| 网络/会话/密钥 | `src/main/cadre/syncServer.js`、`syncClient.js`、`syncAuth.js`、`syncCrypto.js` | HTTP 端点、token、AES-GCM 信封、二进制分块 | 主进程，渲染层拿不到长期密钥 ✅ |
| 状态持久化 | `syncStore.js`（`cadre-sync.json`，会话/游标/冲突/墓碑/操作日志，字段级 AES 加密） | 原子写 | ✅ |
| 业务落地 | 渲染层 `mutation.applyBatch`（经 IPC `cadre-sync:incoming` 回环） | 审计、幂等、revision | ✅ 设计正确 |
| 编排 | `apps/cadre/cadreSyncCycle.js`、`cadreBackgroundSync.js` | 一轮 pull→apply→push→附件 | ⚠️ 见问题 |

设计中值得肯定的部分：
- 主进程持有网络与密钥，渲染层只拿派生能力（符合 AGENTS §7）。
- 操作级增量（非整库快照），operationId 幂等，按 `deviceId` 分游标。
- 附件按 sha256 去重 + 分块 + journal 断点续传 + 传输池限流。
- `/hello` 不带业务数据，`/push` `/pull` 每次都重新校验 classId + token + 撤销状态。
- 有 `prune`、有冲突台账、有状态信号、有连接自检。

### 1.2 触发条件与更新时机

| 触发 | 入口 | 间隔 | 行为 |
|---|---|---|---|
| 应用启动（班委端） | `CadreWorkspaceGate.startSync()` | 一次 | init + start(0) |
| 后台轮询 | `cadreBackgroundSync.tick()` | 60s（最小 30s） | ensureReady → runCycle（pull→push→附件） |
| 心跳 | `pollStatus()` | 20s | 只 `/hello` 取水位，不传数据 |
| 数据变更 | `CadreBackgroundSync.vue` watch `dataRevision` | 3s 防抖 | **只重新 arm + tick，不发布 outbox** |
| 进入协作页 | `CadreCollab.onMounted` | 一次 | `refreshOutbox()`（把 outbox 写进主进程日志）+ start |
| 手动同步 | `CadreCollab.syncNow()` | 手动 | `refreshOutbox()` + runCycle |
| 加入班级 | `joinManual()` | 一次 | hello → pair → syncNow |

关键结论：**"谁把本机改动写进同步日志"这件事只在协作页挂载和手动同步时发生**，后台轮询不做（详见 S-4）。

### 1.3 幂等性

| 环节 | 机制 | 评价 |
|---|---|---|
| 入站应用 | `mutation.execute()` 先按 `operationId` 查 change-log，命中即返回 `duplicate` | ✅ |
| 主进程日志 | `appendOperations` 按 `operationId` 去重 | ✅ |
| 游标 | `advanceCursor` 只前进不后退 | ✅ |
| 附件 | 按 sha256 内容寻址 + `commitBuffer` 校验 | ✅ |
| 包导入 | `operationId = pkg:<packageId>:<collection>:<id>:<c/u>` | ⚠️ 同一文件二次导入会被判重复而静默跳过（见 M-6） |
| 重放窗口 | change-log 会被 `pruneSyncState` 按 30 天/每记录 30 条裁剪 | ⚠️ 超窗重放会**重复应用**（M-7） |

### 1.4 冲突处理

设计意图（ADR-011/015）：字段级合并、同字段人工裁定、主节点权威。
实现现状：
- `detectLocalConflicts` 只把「本地 **pending** 字段 ∩ 远端差异字段」判为冲突（`cadreSync.js:138-216`）。
- 非冲突部分整条记录落地，但 update 传的是**整条 record 而不是字段 diff**（`cadreSync.js:84-85`）。
- 冲突入台账后，主节点**自动裁定为 local**（`cadreSyncCycle.js:60-62`、`syncIncomingService.js:95-97`）。
- 裁定 UI 用 `conflict.field` 作为对象 key（`CadreCollab.vue:686-687`），而该字段可能是 `"name、phone"` 或 `"（本地有未同步改动）"`。

结论：冲突机制「有壳、缺骨」——能记账、能展示，但**不能正确落地，且存在静默丢弃**（见 S-5、S-6）。

### 1.5 失败重试

| 环节 | 现状 |
|---|---|
| push | 立即重试 1 次，仍失败则整轮失败（`cadreSyncCycle.js:448-464`） |
| pull | 不重试，失败即返回 |
| 附件下载 | 5 次重试 + journal 续传 ✅ |
| 附件上传 | 由 `blobUploader` 负责（有重试） |
| 失败后的排队 | **无退避、无死信、无"跳过这条继续"**；pending 操作永久卡住，每 60s 重复失败 |
| 用户可见性 | 只有一句 `syncSignal.error` + 协作页自检 |

### 1.6 权限校验

| 层次 | 现状 | 评价 |
|---|---|---|
| 传输层 | 6 位配对码（5 次/60s 锁定）、session token 常数时间比较、classId 一致、撤销名单 | 基本合格（明文 HTTP 传 token，见 M-1） |
| 设备层 | `cadreIdentity.canWrite()` 已实现但**全仓库无调用** | ❌ 死代码，撤销/在任状态不影响写权限 |
| 业务层 | 无任何按角色/模块的读写限制；任何已配对设备可 push 任意 collection 的 create/update/delete | ❌ 与 AGENTS §7「权限校验」预期不符 |
| 导入层 | 无签名、无来源校验、不校验 manifest.classId 与当前班级 | ❌ 见 M-2 |

### 1.7 可靠性结论

| 维度 | 评分 | 依据 |
|---|---|---|
| 传输与加密 | 良 | 有会话密钥、AAD、分块校验 |
| 幂等 | 中 | operationId 设计对，但重放窗口与包导入有坑 |
| 冲突 | 差 | 裁定写不进去 + 主节点静默丢弃 |
| 多设备可用性 | **差** | classId 不统一 + 中继历史被剪 + 无全量基线 |
| 权限 | 差 | 只有"是否配对"，没有"能改什么" |
| 可运维性 | 中 | 有诊断日志/自检，缺指标与告警 |

**综合：单机可用，双机/三机在真实使用中大概率跑不通或数据对不齐。**

---

## 2. 已实现功能与模块清单

### 2.1 同步与协作能力（已有）

1. 局域网发现：UDP 广播 + `/24` HTTP 扫描回退（`syncDiscovery.js`、`syncIpc.js:875-941`）
2. 配对：6 位加入码、单次使用、TTL 5 分钟、失败锁定、主节点唯一性拒入（`syncRuntime.js:163-190`）
3. 会话与撤销：按 deviceId 存会话、token 常数时间比较、撤销名单（`syncAuth.js`、`syncStore.js`）
4. 增量同步：`/push` `/pull`，分页（300 条/512KB），按设备游标
5. 冲突台账：入账去重、双方快照、裁定留痕（`enqueueConflict`/`resolveConflict`）
6. 附件同步：清单分页、sha256 去重、小附件批量、二进制分块 v2、断点续传、进度事件
7. 主节点接管：申请 → 原主节点确认/拒绝 → 改会话 isMonitor（A-3b-2）
8. 状态信号：上次成功、主节点水位、是否落后、是否他人正在同步、主节点离线
9. 交接包：生成/校验（SHA256SUMS、路径白名单、模块白名单、附件随包）、导入预览、未知字段审批、建议删除、敏感模块口令加密、导入恢复点
10. 可观测：`syncTrace`（本地 JSONL）、诊断事件（`diag`）、传输日志、连接自检

### 2.2 业务模块（按域注册表）

学生档案、考勤、宿舍、假期动向、校外住宿、处分、学业预警、成绩、综测、课程、课表、家庭困难、评优、科创、党团、班团组织、重点学生、主题班会、安全事件、工作任务、心理摸排、班级评议、谈心谈话（仅辅导员）、家长联系（仅辅导员）、往届毕业生（仅辅导员）、毕业生就业（仅辅导员）、班级画像（仅辅导员）、政策智库、资料库、信息采集、批量导入、操作日志、数据体检、AI 助手、本地模型、设置。

### 2.3 修改权限分类（按代码实际能力）

> **重要前提**：这里的"仅 X 可修改"是**路由可见性**（domain `editions`），不是权限校验。同一台电脑上，只要装了对应 edition，任何使用者都能改全部可见数据；跨端之间也没有字段级归属。

| 分类 | 模块 | 实现依据 | 真实约束力 |
|---|---|---|---|
| **仅辅导员可修改** | 谈心谈话 `talks`、家长联系 `pcontact`、往届毕业生 `alumni`、毕业生就业 `graduate`、班级画像 `class-profile` | `domains/*/domain.js` 声明 `editions: ['counselor']` | 仅"班委端看不到这个菜单"；包导入仍可覆盖同名字段 |
| **仅班委（学生）可修改** | 班内协作 `cadre-collab`、交接导出 `cadre-export`、单班工作区设置 `cadreWorkspace` | `editions: ['cadre']` | 同上；且班委端**没有**任何"只有班长能点"的操作 |
| **两端均可修改** | 学生、考勤、宿舍、假期、住宿、处分、预警、成绩、综测、课程、课表、困难、评优、科创、党团、组织、重点学生、班会、安全、任务、心理、评议、导入、AI 写入 | 域未声明 editions，两端都可见 | ❌ 无并发保护：辅导员导入包会按字段覆盖班委数据；班委多设备之间也会整条覆盖 |
| **只读/工具类** | 政策智库、资料库、操作日志、数据体检、帮助 | 无编辑入口或只读 | 基本符合 |

缺失的分类维度（代码中完全没有）：
- 班长 / 副班长 / 心理委员 等**职务级权限**（`member.position` 只用于展示，`CadreCollab.vue:275`）
- 敏感模块（心理、谈话、困难、处分）的**读权限分级**——任何已配对设备都能拉到
- 字段级归属（哪些字段归辅导员维护、哪些归班委维护）

---

## 3. 问题清单

严重度定义：**严重**=阻断真实使用或造成数据丢失/静默不一致；**中等**=在特定场景下出错或违反既定规则；**轻微**=体验/可维护性问题。

### 3.1 严重

#### S-1 第二台设备加入后 classId 不一致，同步必然被拒
- **位置**：`src/renderer/src/apps/cadre/CadreCollab.vue:980-1010`（`joinManual`）；`cadreWorkspace.js:56-85`（`createWorkspace` 只生成 `newClassId()`）；`syncAuth.js:68`（`session.classId !== request.classId` 即拒）；`syncRuntime.js:165-190`（`pair` 用中枢 classId 建会话）
- **机制**：本机工作区在建工作区时就生成了自己的 `classId`；加入班级时只把**中枢 classId 作为配对参数**发给中枢，从未回写本机 `workspace.classId`。于是：
  - 中枢侧会话 `classId = 中枢 classId`
  - 本机请求 `classId = 本机 classId`
  - `authorize()` 直接判「班级不一致，拒绝握手」
- **触发**：任何"第二台电脑首次加入班级"的正常流程（先建工作区 → 进协作页 → 输入地址+加入码）
- **影响**：加入提示成功，紧接着同步失败「不同班级，拒绝连接」；用户无从理解，也无法自救（工作区不能改 classId、不能退出）
- **自证**：`tests/syncLanE2E.test.js:171-172` 的注释写着"渲染层随后用 hello 拿到的 classId 绑定本地工作区（模拟 Setup → 建工作区）"——这个 UI 流程**并不存在**
- **建议**：新增"加入班级"向导（hello → 展示班级名 → **用中枢 classId 建工作区**），或在 `joinManual` 成功后显式 `workspace.classId = hubClassId` 并二次 `init`；同时把 `/hello` 的 409 文案改成可操作提示

#### S-2 主节点（中枢）剪掉刚收到、还没被其他设备拉走的中继历史
- **位置**：`syncRuntime.js:212-229`（`applyAndAck` 用**推送方**的最大 sequence 推进 `cursors[sourceDeviceId]`）；`syncRuntime.js:123-125` + `syncStore.js:374-382`（`pruneOperations({minSeqPerDevice: cursors})` 丢弃 `sequence <= cursor` 的操作）；`syncIncomingService.js:101-108`（每次入站应用后立即 `cadreSyncPrune`）
- **机制**：游标语义被混用——客户端侧游标=「我从该设备拉到了哪」，中枢侧却被写成「该设备推给了我哪」。A 推完 → `cursors[A]=A 的最大 seq` → 立刻把 A 的全部操作从日志里删掉。B 之后来拉，拿到的是空。
- **触发**：班级 ≥2 台副节点（A、B）时，A 的任何一次推送
- **影响**：**A 的改动永远到不了 B**（B 只拿得到主节点自己的改动）；且是静默的，两边都显示"同步成功"
- **建议**：中继日志的裁剪只能基于"所有对端都已确认的位点"；为每个 peer 维护 `lastServedSeq`（在 `/pull` 返回后由服务端记录），`prune` 取各 origin 设备的 `min(peer acknowledge)`；在拿到确认前，用条数上限（如 2 万）兜底而不是按推入游标裁剪

#### S-3 "先建后删/先改后删"的待发操作会把整批推送打死，且永久无法恢复
- **位置**：`cadreSync.js:44-68`（`buildWireOperations` 对 create/update/restore 从当前集合取快照，取不到就 `record: undefined`）；`cadreSync.js:78-91`（`toIncomingMutations` 只在 `create` 时带 `record`）；`mutation.js:481-488`（`record-required`）、`mutation.js:529-531`（`patch-required`）、`mutation.js:822-900`（`applyBatch` 任一步失败即整批回滚）
- **触发**：用户录入一条记录后在同步前删除；或录入后编辑、再删除；或某条 update 的源记录被另一台设备先删掉
- **机制**：wire 里的 create 没有 record → 对端 `executeCreate` 返回 `record-required` → `applyBatch` 整批回滚 → `/push` 的 `ack` 为空 → 本机判定"推送记录失败" → outbox 仍是 pending → 下一轮再推同样的坏操作 → **永久卡死**
- **影响**：该设备的同步从此 100% 失败，且用户只看到"同步没完成"
- **建议**：(a) `buildWireOperations` 剔除无法重建的 create/update（或降级为 delete）；(b) 入站改为"逐条 apply、允许跳过"，返回 `applied[] / skipped[{operationId, code}]`，让发送方把 skipped 标为 synced 并记入死信；(c) 至少对 `record-required` / `patch-required` 做兼容处理

#### S-4 主节点在后台不会发布自己的改动（"主节点改了，副节点看不到"）
- **位置**：`cadreBackgroundSync.js:57-78`（`ensureReady` 要求 `status.hub.deviceId`，主节点没有 hub → 整轮 skip）；`cadreSyncCycle.js:379-487`（一轮里只 `setAttachments`，不 `setOutbox`）；`CadreCollab.vue:861-863`、`:1167`（只有协作页挂载/手动同步才 `refreshOutbox`）
- **触发**：主节点用户在「学生档案」改数据，不打开「班内协作」页，等待副节点自动同步
- **影响**：改动不进主进程同步日志 → 副节点 `pull` 永远拿不到 → 数据单向不同步
- **附带影响**：主节点 outbox 永远 pending，`syncStatusKind` 会把主节点自己也显示成「N 条修改待主节点确认」（`syncStatusSignal.js:190`）
- **建议**：把"发布 outbox"做成 mutation 的 `onSyncDirty` 副作用（防抖 1-2s，只推增量），或在后台 tick 里统一先 `setOutbox` 再 runCycle；主节点也跑一个"自环"发布（只发布、不 pull 自己）

#### S-5 update 传整条记录快照，造成跨字段静默覆盖（lost update）
- **位置**：`cadreSync.js:50-53` + `:84-85`（`patch: op.record`）；`mutation.js:544-565`（`executeUpdate` 对 patch 里所有键无条件赋值，无 `expectedRevision`，也无 base）
- **触发**：A 改了 `phone` 并同步成功；B（尚未拉到该改动）改了同一学生的 `name`；B 的 wire 快照里 `phone` 仍是旧值
- **机制**：`detectLocalConflicts` 只保护"本地 **pending** 字段"（`cadreSync.js:141-151`），已经同步过的 `phone` 不在保护范围 → 远端整条快照把 `phone` 写回旧值
- **影响**：无任何提示的数据回退，且会再同步给第三台设备（污染扩散）
- **建议**：wire 操作携带**字段 diff**（change-log 里已有 `fields`）而不是整条 record；`create` 才需要全量快照；同时对 update 带上 `baseRevision` 做乐观锁，冲突进台账

#### S-6 主节点把冲突"自动裁定为本机"，等于静默丢弃对方修改
- **位置**：`cadreSyncCycle.js:58-63`、`syncIncomingService.js:92-98`（`if (isMonitor) resolveConflict(..., 'local')`）
- **影响**：对方那条操作被消费（游标前进、ack 成功），但值从未落地；两台设备各自认为"已同步"，永久分叉。直接违反 AGENTS §7「禁止静默丢弃冲突」
- **建议**：主节点也只能"标记为已裁定 + 生成一条新的本地操作"，或进入待确认队列并在 UI 上显示"因冲突未采纳的对方修改"；至少要把"丢弃了谁的哪条修改"写进日志与协作页

### 3.2 中等

#### M-1 传输层是明文 HTTP，token 与首包可被同网段嗅探
- **位置**：`syncServer.js:429-543`（`0.0.0.0` 明文 HTTP）、`syncClient.js:33-87`（`/hello` `/pair` 无加密）
- **影响**：同一 WiFi（尤其校园网/宿舍网）可抓 `/pair` 响应拿到 token，之后可解密全部信封、读写全班数据
- **建议**：至少在配对响应里下发一次性 DH 公钥做密钥协商（或直接上 DTLS/HTTPS 自签 + 指纹校验）；把"同网段即可信"的前提写进用户提示

#### M-2 `.ewclass` 无签名/无来源校验，导入不校验班级归属
- **位置**：`classPackage.js:156-212`（只做 SHA256SUMS，属完整性不属真实性）、`:221-285`；`ClassPackageImportDialog.vue:130-165`（直接用 `pkg.manifest` 建计划，不比对当前班级/`classId`）
- **影响**：任何人改一个字段后重算清单即可伪造"某班上交"；把 A 班的包导入到辅导员端当前查看的 B 班也不会被拦
- **建议**：manifest 增加 `exportedByDeviceId` + Ed25519 签名（设备私钥本地生成，公钥随包/首配交换）；导入前强制校验 `manifest.classId` 与目标班级，不匹配必须显式二次确认

#### M-3 冲突裁定写入的是"伪字段"
- **位置**：`cadreSync.js:202`（`field: conflictFields.join('、')`）、`CadreCollab.vue:684-692`（`patch = { [conflict.field]: remote[conflict.field] }`）
- **触发**：两端同时改了同一条的两个以上字段
- **影响**：记录里被写入一个名为 `"name、phone"` 的键（并同步扩散），真正冲突字段没被改；删除类冲突的 `field='（本地有未同步改动）'` 会走同一条路径，等于什么都没做
- **建议**：冲突结构用 `fields: string[]`，裁定按字段逐个 patch；删除冲突单独走 delete/restore 分支

#### M-4 删除冲突裁定为"保留对方"时不执行删除
- **位置**：`cadreSync.js:170-187`、`CadreCollab.vue:684`（只在 `conflict.remote && conflict.field` 时 patch；删除冲突没有 record）
- **影响**：用户点了"保留对方"，UI 提示成功，但对端那条删除永远不会生效，且冲突已关闭——数据分叉且不可追
- **建议**：删除冲突提供"接受删除 / 保留本地并告知对方"两个明确动作，分别对应 `delete` 与"生成一条反向恢复操作"

#### M-5 没有全量基线，新设备加入只能拿到"日志里还剩的操作"
- **位置**：`cadreSyncCycle.js:414-442`（只 `pull` 增量）、`syncStore.js:311-348`（`operationsSincePage` 只读日志）
- **影响**：新设备加入后本地是空库；老设备的历史（日志已被 `prune` 到 2000 条、且从未整库入日志）永远同步不过去。用户看到"同步成功、0 条"
- **建议**：增加一次性基线通道（`/snapshot`：分页导出集合快照 + 断点），或明确要求"新设备先导入本班 `.ewclass` 作为基线"并在加入向导里强制这一步

#### M-6 同一班级包二次导入会被判重复而静默跳过
- **位置**：`classPackageImport.js:107`（`operationId` 只由 packageId+collection+id+`c/u` 决定）
- **触发**：同一个 `.ewclass` 在两端各改过一些数据后再次导入
- **影响**：第二次导入"看起来成功"（`skipped`），实际一条没改；用户以为已同步
- **建议**：operationId 纳入内容指纹（如 `sha256(patch)`）或导入批次号，并在预览里把"因重复跳过"和"无变化跳过"分开计数

#### M-7 超过裁剪窗口的操作重放会重复应用
- **位置**：`mutation.js:945-1023`（30 天/每记录 30 条）
- **触发**：设备重装/恢复旧备份后，对端重发较早的操作
- **影响**：同一业务变更被应用两次（对 update 是覆盖，对 delete 是再次失败），审计失真
- **建议**：保留一份轻量的"已见 operationId"布隆/滚动窗口（如最近 50k），或把幂等键下移到数据层（记录级 lastOperationId）

#### M-8 设备撤销只在本机生效，缺少会话过期与踢下线
- **位置**：`syncStore.js:176-182`（只写 `revokedAt`）、`syncAuth.js:58-71`（无过期时间）、`syncIpc.js:239-251`
- **影响**：被撤销设备不会收到任何通知，仍可用旧 token 访问**其他**已配对设备（如果它曾与对方配对）；token 永不过期
- **建议**：会话加 `expiresAt` 与轮换；撤销时通知对端并清理本地 hub；`canWrite` 接入写入路径

#### M-9 入站操作完全信任对端自报的 `deviceId` / `sequence`
- **位置**：`syncServer.js:130-144`（`operations` 原样下发）、`syncRuntime.js:216-224`（按 op 里的 sequence 推进游标）、`syncStore.js:287-307`（日志按 op.deviceId 归档）
- **影响**：一个有 bug 或被篡改的客户端可以把操作伪装成别的设备、或塞入极大 sequence，让其他设备的游标跳过真实操作（游标投毒 → 静默丢数据）
- **建议**：服务端按已认证的 `deviceId` 强制覆盖 op.deviceId；对 sequence 做单调校验（必须 > 该设备已见最大值，且不超过合理上界）

#### M-10 班级交接包导出覆盖面远小于协议允许范围
- **位置**：`CadreExportCenter.vue:41`（只 9 个模块）、`:67-75`（非 students 模块只导出有 `studentId` 且属于本班的记录）、`:51-57`（按**班级名**匹配学生）
- **影响**：党团、组织、安全、任务、评议、课表、成绩明细、综测等模块无法导出；没有 `studentId` 的班级级记录（班会、任务）全部丢失；班级名与 `class` 字段不一致时导出为空
- **建议**：按 `manifest.moduleList` 与 `ALLOWED_MODULES` 对齐 UI；按 `classId` 而不是班级名过滤；补齐班级级记录的归属规则

#### M-11 敏感模块加密范围过窄
- **位置**：`CadreExportCenter.vue:49`（`SENSITIVE_MODULES = ['psych']`）
- **影响**：谈话、学业预警、家庭困难、处分、家长联系方式以明文 JSON 进包，任何一个 U 盘/微信文件泄露即等于整班隐私泄露
- **建议**：把 `talks/warnhelp/finance/discipline/pcontact` 纳入加密；或在 manifest 里声明字段级敏感标记，导出时统一加密

#### M-12 包导入绕过 `normalize/validate` 与 mutation（直接 `push` 数组）
- **位置**：`classPackageImport.js:110`（`record: row` 原样 create）、`:252-271`（`local.push({...})` 直接写 `store.attachments`）
- **影响**：与 Excel 导入口径不一致（Excel 走 `normalizeStudent`/`validate`）；附件元数据不进审计与同步流水，违反 AGENTS §6
- **建议**：create 前跑 `DATA_SHEETS[collection].normalize`；附件落库改走统一 mutation

#### M-13 包导入无"整批撤销"、无持久化导入报告
- **位置**：`classPackageImport.js:211-224`（`notifyAudit:false`，只写 `batchJournal`，无 `undoImport` 标记）；`ClassPackageImportDialog.vue:130-165`（只有一次性恢复点）
- **影响**：AGENTS §9 要求的"导入报告 + 整批撤销"未落地；出问题只能整机恢复备份
- **建议**：复用 `ImportDialog` 的 `undoImport` 机制；把 `plan.modules/unknownFields/suggestedDeletes` 存成导入记录并在日志页可查

### 3.3 轻微

| 编号 | 位置 | 问题 | 建议 |
|---|---|---|---|
| L-1 | `syncStore.js:92-99` | `cadre-sync.json` 损坏时静默重置，全部会话/游标丢失，对端全部 401 | 损坏时备份为 `.corrupt-<ts>` 并提示"需重新配对" |
| L-2 | `syncStatusSignal.js:186-188` | 用两端 ISO 时间比较判断"落后"，时钟偏差会导致误报"有新数据"或误报"已是最新" | 用逻辑时钟/操作计数（`head.count` 或 revision）比较 |
| L-3 | `syncIpc.js:148-166` | 入站回执 15s 超时；窗口销毁即失败，但对端只看到 400 | 主进程加一个"待渲染层就绪"的短队列，或返回 503 让对端退避 |
| L-4 | `syncServer.js:371-395` | `/push` 无条数上限（仅 20MB 体），一次超大批次会让渲染层 15s 超时整批失败 | 服务端限制 500 条/批，超出返回 `PAGE_REQUIRED` |
| L-5 | `syncStore.js:101-108` | 每次 append/advance 都整份 `JSON.stringify` + 原子写，操作多了以后主进程 I/O 抖动 | 改为分段日志 + 定期压缩，或合并写入（debounce 200ms） |
| L-6 | `blobStore.js:256-300` | `addReference` 按 `fileId` 覆盖，已配对设备可替换同 id 附件的 sha（内容替换） | 同一 fileId 已存在时校验 sha 一致，不一致拒绝并留痕 |
| L-7 | `cadreIdentity.js:135-139` | `canWrite()` 未接线，撤销设备/离任成员仍可写 | 接到 mutation 前置校验与 IPC 鉴权 |
| L-8 | `CadreCollab.vue:1-1160` | 无"退出班级/换班"入口，`clearWorkspace()` 无人调用；只能恢复出厂（清空全部数据） | 补"退出班级"向导：提示备份 → 列出将清理的数据 → 保留导出包 |
| L-9 | `syncAuth.js:19-24` | 配对码使用 `Math.random`（非加密随机） | 改 `crypto.randomInt` |
| L-10 | `syncProtocol.js:58-81` | `applyOperation` 仅测试/内存兜底使用，生产中真实逻辑在渲染层，易被误读为"协议核心" | 在文件头注明"非生产路径"，或删除以免误导 |
| L-11 | `CadreCollab.vue:686-692` | 裁定"保留对方"用 `expectedRevision: current.revision`，若期间本地又改过会直接失败且提示含糊 | 冲突裁定前先 `detectLocalConflicts` 复查，失败时给"记录已变化，请重新裁定" |
| L-12 | `syncIncomingService.js:39-41` | 附件元数据写入用 `payload.ownerRefs` 直接入账，未校验 owner 记录是否存在 | 校验 owner 存在性，缺失则挂"待归属" |

---

## 4. 距离"实际可用"还差什么

### 4.1 功能缺口

| 缺口 | 现状 | 影响 |
|---|---|---|
| 加入班级向导 | 只能"新建班级"，没有"加入已有班级" | **多设备根本用不起来**（S-1） |
| 存量数据基线 | 只有增量日志 | 新设备是空壳（M-5） |
| 退出班级/换班/毕业交接 | 无入口，只能恢复出厂 | 一届用完即报废 |
| 全量数据校验/对账 | 无"两端条数与哈希对比" | 数据分叉无法发现 |
| 冲突字段级合并 UI | 只有"保留本机/对方/手动合并" | 复杂冲突无法处理 |
| 辅导员→班委下发 | `manifest.direction==='down'` 只在校验里出现，无实现 | 辅导员无法回传（如统一模板、班级调整） |
| 移动端/远程 | 有 `sync.mobile` 开关位，无实现 | 只能同一 WiFi |
| 多班（班委端） | 单班写死 | 符合产品定位，但毕业/换班必须有出口 |

### 4.2 流程缺口

- 首次配对没有"你正在加入 XX 班（主节点：张三）确认页"，容易连错班
- 同步失败没有分级引导（网络/班级不一致/版本不一致/被撤销），只有一句 reason
- 导入前没有"将影响哪些现有记录"的明细（只有计数），没有 diff 预览
- 没有"交接完成"的状态回执（班委不知道辅导员有没有导入成功）

### 4.3 异常处理缺口

- 单条坏操作拖垮整批（S-3）
- 无死信队列、无"跳过并记录"
- 无退避（固定 60s 重试，失败会一直打）
- 渲染层未就绪时入站直接失败（L-3）
- 主进程日志损坏静默重置（L-1）

### 4.4 日志与监控缺口

- 有 `diagnostic-events.jsonl` 和 `syncTrace`，但**没有指标**：成功率、平均耗时、失败原因分布、积压条数、冲突数趋势
- 没有"同步健康"聚合页（只有连接自检的一次性输出）
- 没有"最近 N 次失败"的可读列表与一键导出（用户报障成本高）
- 没有对"对端版本过旧/协议不兼容"的结构化记录（只有 409 文案）

### 4.5 数据校验缺口

- 入站操作无 schema 校验（collection/action/字段类型/大小）
- 包导入 create 不走 `normalize/validate`（M-12）
- 无"记录必填字段完整性"校验（可导入半条学生）
- 无对端数据版本（schemaVersion）协商，字段演进时新旧端会互相写脏

### 4.6 部署运维缺口

- 有 CI（self-hosted）、electron-builder、autoUpdater、smoke、verify，基础不错
- 缺：正式代码签名（现有 `make:test-cert` 说明是测试证书）、增量更新灰度、回滚脚本、崩溃率/更新成功率回收
- 缺：同步相关的可回滚数据迁移（`cadre-sync.json` schemaVersion 目前固定 1，无迁移器）

---

## 5. 分优先级改造方案

### P0（不做就不能叫"可用"，建议 1-2 个迭代内完成）

| # | 改造 | 关键改动点 | 验收 |
|---|---|---|---|
| P0-1 | 统一 classId：加入班级即采用中枢 classId | `CadreWorkspaceSetup` 增加"加入班级"分支；`joinManual` 成功后回写 `classId` 并重新 `init`；`/hello` 409 文案可操作 | 全新第二台设备：建/加入 → 协作页显示"已同步"，`pull` 非 401；E2E 覆盖"两台独立安装" |
| P0-2 | 修正中继日志裁剪语义 | 服务端记录每个 peer 的 `lastServedSeq`；`prune` 用 `min(peerAck)`；先加条数上限兜底 | 三设备：A 改 → B 拉得到；A 改 → C 拉得到；裁剪后仍可追平 |
| P0-3 | 入站逐条应用 + 跳过 + 死信 | `applyBatch` 增加 `continueOnError`；`/push` 返回 `applied[]/skipped[]`；发送方把 skipped 标 synced 并入死信表 | "建后删"场景不再卡死；坏操作进死信并可见 |
| P0-4 | update 只发字段 diff + base | `buildWireOperations` 带 `fields`（来自 change-log）；`toIncomingMutations` 用 `fields` 作 patch；`mutation` 支持 `baseRevision` 冲突 | 两端分别改不同字段 → 合并成功；改同字段 → 台账 |
| P0-5 | 主节点改动自动发布 | `onSyncDirty` → 防抖 `setOutbox`；主节点也跑"只发布"循环 | 主节点改学生 → 60s 内副节点可见 |
| P0-6 | 冲突裁定正确落地 | `fields: string[]`；删除冲突单独分支；主节点不再"自动 local"，改为留痕/待确认 | 多字段冲突裁定后无伪字段；删除冲突有明确结果 |
| P0-7 | 新设备基线 | `/snapshot` 分页全量（或强制先导入本班 `.ewclass`） + 进度 UI | 新设备加入后条数与主节点一致 |

### P1（可用性/合规，1-2 个月内）

| # | 改造 | 说明 |
|---|---|---|
| P1-1 | 权限模型 | `device → member → position` 映射；敏感模块（psych/talks/warnhelp/finance）读写白名单；`canWrite` 接入 mutation 前置与 IPC |
| P1-2 | `.ewclass` 签名 + 班级校验 + 导入报告/整批撤销 | 见 M-2 / M-13 |
| P1-3 | 敏感模块加密范围扩大 | 见 M-11 |
| P1-4 | 撤踢链路 | 会话过期/轮换、撤销通知、被撤销端提示"已被移出班级" |
| P1-5 | 同步健康页 | 成功率、积压、最近失败、死信、冲突趋势，可导出 |
| P1-6 | 退出班级/换班向导 | 备份 → 列出清理范围 → 导出交接包 → 清空 |
| P1-7 | 导出覆盖面补齐 | 模块与 `ALLOWED_MODULES` 对齐；按 classId 过滤；班级级记录归属 |
| P1-8 | 传输层加固 | 配对期 DH 协商或自签 TLS + 指纹；至少提示"同网段可被嗅探" |

### P2（工程质量，持续）

| # | 改造 |
|---|---|
| P2-1 | 入站 schema 校验 + 条数/大小限流 + deviceId/sequence 强校验（M-9） |
| P2-2 | 幂等窗口下移（记录级 lastOperationId）或滚动 operationId 集合（M-7） |
| P2-3 | 逻辑时钟替代 ISO 时间比较（L-2） |
| P2-4 | 分段日志 + 合并写入，降低主进程 I/O（L-5） |
| P2-5 | `cadre-sync.json` 版本迁移器 + 损坏备份（L-1） |
| P2-6 | 附件引用完整性（同 fileId 校验 sha）与删除同步（L-6） |
| P2-7 | 正式代码签名、灰度发布、回滚脚本、更新成功率回收 |
| P2-8 | 把 `tests/syncLanE2E` 升级为"两台真实安装 + 三设备中继"的验收脚本，纳入 CI 门禁 |

---

## 6. 需要补充的信息（无法从代码确认）

1. **真机验收记录**：`docs/` 下有同步相关的发布补证材料吗？如果 6.2.0 曾做过双机验收，S-1 说明验收流程与用户实际流程不一致（可能是用同一份备份克隆设备，classId 天然相同）。
2. **产品意图**：是否本来就打算"第二台设备必须从主节点备份恢复"，而不是"独立安装后加入"？如果是，UI 必须在建工作区时明确说清，并去掉"加入班级"入口。
3. **辅导员端是否需要回传（direction: down）**：协议里留了口子，代码没实现，需确认是否为下一阶段范围。
4. **是否需要"普通学生"角色**：当前只有班委端，若未来要让学生自助填报，权限模型需要从"设备级"升级为"人级 + 字段级"。
5. **合规要求**：心理/谈话数据是否要求"辅导员可见、班委不可见"？当前代码做不到。

---

## 7. 一页结论

- **架构方向是对的**：操作级增量、统一 mutation、主进程持密钥、包格式带哈希清单，这些都是正确的地基。
- **但"能用"还差三步**：① 让第二台设备真的能加入（classId）；② 让主节点的改动和中继历史真的能被别人拿到（发布 + 裁剪）；③ 让单条坏数据不拖垮整条链路（逐条应用 + 死信）。
- **风险最高的不是崩溃，是"静默不一致"**：`同步成功` 的提示之下，可能既没同步到、也覆盖掉了别人已同步的字段。这一类问题必须在界面上"说出来"，而不是靠日志。
- **权限目前只有"是否配对"，没有"能改什么"**：在推广到多班委共用一台电脑、或心理数据入包之前，必须先补 P1-1 / P1-2。
