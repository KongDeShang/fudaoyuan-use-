# 2026Q4 局域网同步 v2 优化实施计划

- 状态：**代码与自动化验收完成（B0–B5 自动门禁已过；真实双机/多机网络与 Electron 端到端待发布前实机签字）**
- 日期：2026-10-29
- 基线：v4.2.2；分支 `codex/2026q4-batch-a-stabilization`
- 范围：班委端单班局域网同步的控制面、附件数据面、发现、续传、进度与验收
- 关联：`AGENTS.md`、`docs/architecture/dual-product-boundaries.md`、`DESIGN.md`
- 原则：保留现有操作日志、班长权威、单班隔离和 mutation 写入链；不在本轮引入云端、移动端或 CRDT 整体迁移
- 修订：v1.1 补齐备份/交接包边界、数据一致性、传输状态机、设备撤销、协议字段和阶段门禁

## 1. 目标

### 1.1 业务目标

1. 同一班级的 2–8 台班委电脑可以稳定同步记录和附件。
2. 任何附件在断网、页面切换、应用退出后都能从断点继续。
3. 班长电脑作为班级权威节点和中转仓库，其他设备只与班长节点同步。
4. 用户能明确看到当前文件、字节进度、速度、预计时间、失败原因和下一步。
5. 旧客户端、旧附件路径和旧 `.ewclass` 包仍可读取，不因升级丢数据。

### 1.2 性能目标

1. 附件线路体积从当前约 `1.78×` 原始大小降到 `1.01×` 以内。
2. 64MB 文件线路流量从约 114MB 降到约 64MB。
3. 同网有效载荷吞吐达到 `iperf3` 实测带宽的 60%–75%。
4. 完成 90% 后断网，恢复时不得重新下载超过剩余 10% 和校验误差范围。
5. 1000 个小附件不得退化为 1000 次串行 HTTP 请求。

### 1.3 非目标

- 不做公网中继、云盘、跨学校同步。
- 不把当前操作日志整体替换成 Yjs、Automerge、Loro、Hypercore 或 WebTorrent。
- 不改变班长权威和冲突人工处理规则。
- 不把附件正式数据写入渲染层数据库后再由主进程二次搬运。
- 不在本阶段提高单文件 64MB / 单记录 200MB 上限。

### 1.4 已定实现方向

| 决策 | 选择 | 原因 |
|---|---|---|
| 拓扑 | 班长电脑中转 | 与现有班长权威一致，避免每台设备两两同步 |
| 附件标识 | 内容 SHA-256 | 可去重、可校验、可断点续传 |
| 传输编码 | 原始二进制密文 | 避免当前双重 Base64 的 1.78 倍体积 |
| 控制协议 | 保留现有 operation log | 避免同时重写数据一致性和文件传输 |
| 传输状态 | 主进程持久化 | 页面关闭、重启和断网后仍可恢复 |
| 文件上限 | 首轮维持 64MB/200MB | 先证明流式引擎和磁盘保护可靠 |
| 外部项目 | 只借鉴协议，不复制整仓 | 保持依赖、体积和故障面可控 |

## 2. 当前基线

### 2.1 必须优先修复的阻塞

| ID | 问题 | 证据 | 影响 |
|---|---|---|---|
| LS-B1 | 附件清单响应字段不一致 | `syncServer` 返回 `manifest`，协作页读取 `entries` | 附件计划可能始终为空 |
| LS-B2 | 发布清单缺少 `storedName` | 协作页发布 `{sha256,name,size,meta}`，`syncAttachmentStore` 读取平铺 `storedName` | 服务端无法解析附件路径 |
| LS-B3 | 协作页绕过续传核心 | 页面手写 512KB 循环，未使用 `fetchChunkedAttachment` | 无完整 SHA 校验、无跨重启续传、测试与实际链路脱节 |
| LS-B4 | 只有拉取，没有明确上传到班长 | `syncNow` 先拉远端附件，没有本机附件 offer/put | 节点新建附件不会自然进入班长中转库 |
| LS-B5 | UDP 自动发现不完整 | 广播地址使用 `255.255.255.255`，但未显式调用 `send.setBroadcast(true)`；只取第一个私有 IPv4 | 自动发现可能失败，多网卡/VPN 环境可能选错地址 |

### 2.2 当前性能瓶颈

当前附件数据路径：

```text
原始块 → Base64 → JSON → AES-GCM 密文 → Base64 → HTTP
```

- 512KB 原始块实际线路约 932KB，放大 `1.778×`。
- 1MB 原始块实际线路约 1.86MB。
- 4MB 原始块实际线路约 7.46MB。
- 64MB 文件实际线路约 114MB。
- 本机基准 `scrypt` 单次约 23.5ms；每个分块客户端、服务端各派生一次，约 47ms。
- 当前 512KB 分块下，64MB 文件约 128 个请求，仅密钥派生约消耗 6 秒 CPU。

### 2.3 当前容量

- 单附件：64MB。
- 单条业务记录：最多 30 个附件、合计 200MB。
- 当前同步分块：渲染层 512KB，主进程最多允许 1MB。
- `.ewclass` 班级包：200MB。

## 3. 目标架构

```text
业务写入
  │
  ├─ mutation / operation log ───────► 班长电脑（权威操作日志）
  │
  └─ 附件元数据 + sha256 ────────────► blob offer
                                         │
班委设备 A ── 缺失分块上传 ─────────────► 班长 Blob Store
                                         │
班委设备 B ◄── 缺失分块下载 ────────────┘
```

### 3.1 控制面

继续使用现有 operation log：

- operationId 幂等；
- 设备 sequence；
- 增量游标；
- 班长权威；
- 冲突快照与人工裁定；
- 操作、游标、冲突继续留在主进程持久化。

控制面新增：

- `/v2/blobs/manifest`：分页交换附件清单；
- `/v2/blobs/want`：声明缺失 blob；
- `/v2/blobs/offer`：节点向班长声明可提供的新 blob；
- `/v2/blobs/commit`：整文件校验后提交落档。

### 3.2 数据面

新增独立二进制分块传输：

```text
magic
sha256[32]
offset
length
chunkSha256[32]
iv[12]
ciphertext
tag[16]
```

- 不再 Base64。
- AES-GCM 的 AAD 绑定 `classId + sha256 + offset + length`。
- 每块独立校验，失败只重传该块。
- 文件全部完成后校验整文件 SHA-256，再原子改名。

### 3.3 Blob Store

目录结构：

```text
<userData>/attachments/
  _legacy/<ownerType>/<ownerId>/<uuid>.<ext>   # 仅在迁移期保留旧路径
  _blobs/<sha256>                              # 已校验、不可变正式 blob
  _staging/<sha256>.part                       # 未完成分块
<userData>/cadre-sync/
  blob-state/<sha256>.json                     # 续传状态
  transfer-journal.jsonl                       # 传输审计/恢复索引
```

规则：

- 物理文件按内容寻址，同一 SHA 只存一份。
- 附件业务元数据保存 `sha256 + owner references`。
- 正式 blob 必须位于 `attachments/` 根内，确保现有完整备份、恢复、容量统计和恢复出厂流程不会漏掉文件。
- 旧 `attachments/<ownerType>/<ownerId>/<uuid>.<ext>` 继续可读；新文件优先写 `_blobs`。
- 迁移只在首次读取或下一次同步时复制/硬链接到 `_blobs`，原文件保留到一次完整备份验证成功。
- 只有完整 SHA 校验通过后才能从 `staging` 原子移动到 `blobs`。
- `_staging`、`blob-state` 和 `transfer-journal` 均不进入 `.ewclass`，也不显示为业务附件。
- 旧路径和 blob 路径同时存在时，通过 SHA 认定为同一文件，不重复上传。

### 3.4 Blob 元数据契约

```js
{
  sha256: '64 位十六进制',
  bytes: 123456,
  name: '原始显示文件名.pdf',
  ext: 'pdf',
  category: 'document',
  sensitive: false,
  ownerRefs: [
    { ownerType: 'honor', ownerId: 'hon_1' }
  ],
  storage: 'blob',                 // blob | legacy
  storedName: '_blobs/<sha256>'    // 兼容字段
}
```

规则：

- `name` 只用于展示，不参与磁盘路径。
- `ownerRefs` 是展示与引用关系，不作为数据权限白名单；班内数据可见性继续服从产品边界。
- 同一 SHA 可关联多个 owner，不复制文件。
- 附件记录删除采用既有软删除/回收站语义；blob 只有在所有引用均过期且超过保留期后才能进入垃圾回收。

### 3.5 数据一致性

本地新建附件：

```text
读取文件 → 计算 SHA → 写 staging → 校验 SHA
→ 原子移动到 _blobs → 生成附件 metadata → mutation 写入业务记录
```

接收远端附件：

```text
业务 mutation 可先落库 → 附件标记为“等待文件”
→ blob 完整校验 → 原子提交 → 将附件标记为“可用”
```

必须满足：

- 业务记录不得在本地 blob 未提交前引用一个不可恢复的临时路径。
- 远端可以先看到“附件待同步”，但打开动作必须被禁用并显示原因。
- blob commit 与附件 metadata 更新各自幂等；重复 commit 不生成重复附件。
- 进程在 metadata 写入前退出，启动扫描可以按 SHA 自愈；在 blob commit 前退出，`.part` 可继续。
- 同内容不同文件名时复用 blob，但保留独立业务显示名与 owner。

### 3.6 传输参数

| 参数 | 默认值 | 调整策略 |
|---|---:|---|
| 分块大小 | 2MB | 连续稳定后升到 4MB |
| 单文件并发 | 4 | 重试率升高时降到 2 |
| 全局并发 | 6 | 弱网降到 2；高速有线环境可到 8 |
| 小文件并行 | 8 | 小于 256KB 时启用 |
| 超时 | 30 秒空闲超时 | 不再使用固定 8 秒总超时 |
| 重试 | 最多 5 次 | 200/500/1000/2000/4000ms + jitter |
| 批次上限 | 200MB | 超出自动排入下一批 |
| 磁盘预留 | 剩余量 × 2 + 256MB | 不足时暂停而不是失败 |

调度顺序：

1. 设备认证、配对和必要控制消息。
2. 记录操作增量。
3. 附件 manifest 差集。
4. 当前界面正在打开的记录相关附件。
5. 其他小文件。
6. 大文件。

记录同步优先级高于附件；新记录操作到来时可短暂让出一个数据连接，避免大文件把实时协作拖住。

### 3.7 主进程责任

以下全部由主进程完成：

- 扫描附件元数据；
- 发布 manifest；
- 调度传输；
- 会话密钥派生与缓存；
- 网络请求；
- 分块校验；
- `.part` 写入；
- 整文件校验；
- 原子落档；
- 进度事件；
- 失败重试；
- 启动恢复。

渲染层只负责：

- 展示进度；
- 发起/暂停/重试命令；
- 在附件 metadata mutation 成功后刷新业务页面。

### 3.8 协议契约

#### 能力和版本协商

`/hello` 返回：

```js
{
  protocolVersions: [1, 2],
  blobProtocol: 2,
  maxChunkBytes: 4194304,
  capabilities: ['resume-v2', 'blob-offer-v2', 'background-sync-v2']
}
```

- 双方取交集后选择版本。
- 缺少 v2 capability 时继续使用 v1。
- v2 失败不得自动把整库改回 v1 覆盖；仅回退兼容端点。

#### v2 控制接口

| 方法 | 路径 | 作用 |
|---|---|---|
| POST | `/v2/blobs/session` | 创建或恢复 blob 传输会话 |
| POST | `/v2/blobs/manifest` | 分页交换清单，返回 `nextCursor`、`manifestVersion` |
| POST | `/v2/blobs/offer` | 声明本机可供上传的 SHA |
| POST | `/v2/blobs/want` | 声明本机缺失的 SHA |
| POST | `/v2/blobs/chunk` | 二进制分块请求/响应 |
| POST | `/v2/blobs/commit` | 校验整文件并提交 |
| POST | `/v2/blobs/cancel` | 取消会话，保留未过期 `.part` |

约束：

- 请求必须带 `classId/deviceId/transferId/sequence`。
- 清单分页默认 200 条或 256KB，先到者截止。
- `transferId` 随机生成，服务端有 TTL；过期后只能创建新会话并从持久化位图恢复。
- 所有错误返回稳定错误码：`AUTH_REVOKED`、`CLASS_MISMATCH`、`BLOB_NOT_FOUND`、`CHUNK_INVALID`、`CHECKSUM_MISMATCH`、`DISK_FULL`、`RATE_LIMITED`、`RETRY_LATER`。
- 禁止把 token 放进 URL 查询参数。

### 3.9 传输状态机

```text
queued
  → negotiating
  → transferring
  → verifying
  → committed

negotiating / transferring / verifying
  → paused
  → retrying
  → failed
  → canceled
```

状态规则：

- `committed` 只能由整文件 SHA 校验成功触发。
- `retrying` 必须保留已有已校验块。
- `paused` 可由用户、网络切换、休眠或退出触发。
- `canceled` 默认保留 `.part`；只有用户明确“放弃并删除”才清理。
- 同一 `sha256 + targetDeviceId` 同时最多一个活动会话。
- 同一会话的序号必须单调递增；重放或倒退序号拒绝。

### 3.10 存储、备份与接口兼容

- Blob 正式文件继续位于 `attachments/` 下，完整备份可直接覆盖。
- 备份恢复测试必须包含“记录元数据 + `_blobs` 文件 + 旧 UUID 路径文件”三种情况。
- `.ewclass` 导出仍按 `attachments/<sha256>` 封装，导出时从 blob store 读取。
- `.ewclass` 导入时写入 blob store；旧包仍落到 legacy 路径或自动迁移。
- `attachments:openFile/readFile/revealFile/deleteFile/restoreFile` 增加按 SHA 解析 blob 的能力。
- 工厂重置、回收站清理和容量统计必须覆盖 `_blobs`，不得出现“记录已删但 blob 永远保留”或“清理时误删仍被引用 blob”。
- 现有静态加密只覆盖集合数据，不自动覆盖附件文件；本轮不暗中扩大或缩小该策略。若要求附件静态加密，必须另立任务并覆盖备份、包导出和模型/材料读取。
- 远端传来的文件名只作为展示值经过现有 `safeFileName`；磁盘路径始终由校验后的 SHA 生成，禁止使用远端 `storedName` 或扩展名拼路径。
- 继续复用现有附件扩展名白名单；blob 提交前后都不允许把 HTML、脚本、快捷方式或可执行文件变成可打开材料。

### 3.11 安全与审计

- 配对 token 继续只保存在主进程；Blob Store 不向渲染层暴露网络 token。
- AES-GCM 请求 AAD 至少绑定 `classId/deviceId/sha256/offset/length/sequence`。
- 派生密钥在会话生命周期内缓存；设备撤销、退出班级、应用退出时立即清除。
- 已撤销设备的活动传输必须中止，不能继续读取后续分块。
- 传输日志只记录 SHA、字节数、耗时、错误码、来源设备与 operationId，不记录文件名、学生姓名或附件内容。
- 诊断包只包含传输统计和脱敏错误，不包含 blob 字节。

### 3.12 可观测指标

主进程至少暴露：

```js
{
  queuedFiles,
  activeFiles,
  completedFiles,
  failedFiles,
  bytesTotal,
  bytesTransferred,
  bytesPerSecond,
  retryCount,
  currentSha256,
  sourceDeviceId,
  lastErrorCode
}
```

- UI 使用字节和现实速度，不使用伪造百分比。
- 速度用 3–5 秒滑动窗口，避免瞬时抖动。
- 每完成一个文件写一条脱敏传输事件，供诊断包查看。

## 4. 分阶段任务

### Phase 0 · 正确性收口

#### LS-0.1 统一附件 manifest v2

**描述：** 新建共享 manifest schema 和归一化函数，修复 `manifest/entries`、平铺字段与嵌套 `meta` 的不一致。

**验收：**

- [ ] 服务端、客户端、Blob Store 使用同一 manifest 类型。
- [ ] `entries` 至少包含 `sha256/bytes/name/ownerRefs/category/sensitive`。
- [ ] 无效 SHA、路径、缺失 owner、重复 SHA 均被拒绝。
- [ ] 非法清单不会产生半截附件。

**验证：** 新增真实 HTTP + 临时目录往返测试，不使用 mocked IPC。

**依赖：** 无。

**预计落点：**
- `src/shared/syncManifest.js`（新增）
- `src/main/cadre/syncServer.js`
- `src/main/cadre/syncAttachmentStore.js`
- `tests/syncManifest.test.js`（新增）
- `tests/syncAttachments.integration.test.js`（新增）

**预计范围：** M（3–5 个文件）。

#### LS-0.2 修复 UDP 发现与多网卡选择

**描述：** 发送前显式开启广播或切换为组播；枚举可用网卡，发送并收集接收来源地址；增加 HTTP 扫描回退。

**验收：**

- [ ] Windows 下发送 `255.255.255.255` 不再静默失败。
- [ ] UDP 错误会进入自检结果，不被空 callback 吞掉。
- [ ] 多网卡和 VPN 环境返回所有可用候选地址。
- [ ] UDP 发现失败后能通过 HTTP 扫描找到同一 `/24` 网段设备。
- [ ] 不同班级仍被拒绝。

**验证：** `syncDiscovery` 单测 + 两台真实 Electron E2E。

**依赖：** 无。

**预计落点：**
- `src/main/cadre/syncDiscovery.js`
- `src/main/cadre/syncIpc.js`
- `tests/syncDiscovery.test.js`
- `tests/e2e/cadre-shell.e2e.ts`

**预计范围：** M。

### Phase 1 · Blob Store 与持久续传

#### LS-1.1 内容寻址 Blob Store

**描述：** 新增 `blobStore`，支持 legacy 路径解析、内容寻址读取、去重、原子提交和孤儿清理。

**验收：**

- [ ] 同一 SHA 只存一份物理文件。
- [ ] 原有附件 UUID 路径仍可读取。
- [ ] 断点目录不会出现在正式附件列表。
- [ ] 落档失败可回滚，原文件不受影响。

**验证：** 新建、去重、旧路径兼容、磁盘写入失败、原子改名测试。

**依赖：** LS-0.1。

**预计落点：**
- `src/main/cadre/blobStore.js`（新增）
- `src/main/cadre/syncAttachmentStore.js`
- `tests/blobStore.test.js`（新增）
- `tests/syncAttachmentStore.test.js`

**预计范围：** M。

#### LS-1.2 持久化传输状态

**描述：** 为每个 SHA 保存 `.part`、已校验分块位图、来源设备、重试数与暂停状态。

**验收：**

- [ ] 应用重启后继续缺失分块。
- [ ] 50% 中断恢复时不重传已完成块。
- [ ] 90% 中断恢复时只需补剩余块。
- [ ] 文件 SHA 不符时只清理损坏块或整个残档，不提交正式 blob。

**验证：** 断线、应用重启、源端重启、checksum 篡改测试。

**依赖：** LS-1.1。

**预计落点：**
- `src/main/cadre/transferJournal.js`（新增）
- `src/main/cadre/blobStore.js`
- `tests/transferJournal.test.js`（新增）
- `tests/attachmentResume.test.js`

**预计范围：** M。

#### LS-1.3 现有附件 IPC 接入 Blob Store

**描述：** 让添加、预览、打开、删除、恢复和存在性检查同时支持 legacy `storedName` 与内容寻址 SHA。

**验收：**

- [ ] `attachments:addFile` 对新文件先写 staging，校验后提交 blob。
- [ ] `attachments:readFile/openFile` 可按 SHA 解析 blob。
- [ ] 删除/恢复仍走现有 30 天回收站语义。
- [ ] `storedName` 兼容字段不会指向不存在或未校验的文件。
- [ ] 同内容重复添加只增加引用，不增加第二份物理文件。

**验证：** `attachmentsIpc` 单测覆盖同内容去重、旧路径、删除、恢复、非法 SHA。

**依赖：** LS-1.1。

**预计落点：**
- `src/main/attachmentsIpc.js`
- `src/main/cadre/blobStore.js`
- `tests/attachmentsIpc.test.js`
- `tests/blobStore.test.js`

**预计范围：** M。

#### LS-1.4 备份、恢复与 `.ewclass` 兼容

**描述：** 把 blob 纳入现有完整备份、恢复、材料包和班级包，保证不会因新目录被遗漏而丢附件。

**验收：**

- [ ] 完整备份包含 `_blobs`，恢复后附件可打开。
- [ ] `.ewclass` 导出从 blob store 读取并仍写入 `attachments/<sha256>`。
- [ ] 旧 `.ewclass` 导入后写 blob store，仍兼容旧 UUID 路径。
- [ ] 恢复出厂、回收站清理和容量统计覆盖 `_blobs`。
- [ ] 备份中没有未完成 `.part` 或传输状态。

**验证：** 新建完整备份 → 恢复 → 校验附件；旧包导入；导出/导入往返。

**依赖：** LS-1.1、LS-1.3。

**预计落点：**
- `src/main/backupArchive.js`
- `src/main/cadre/classPackage.js`
- `src/main/cadre/classPackageIpc.js`
- `tests/backupArchive.test.js`
- `tests/classPackage.test.js`

**预计范围：** M。

### Phase 2 · 二进制传输引擎

#### LS-2.1 二进制加密分块与密钥缓存

**描述：** 新增 v2 二进制块协议；每个 token 只派生一次密钥；加入请求序号防重放。

**验收：**

- [ ] 64MB 文件线路体积不超过约 65MB。
- [ ] 同一会话内 `scrypt` 只执行一次。
- [ ] 错误 IV、Tag、AAD 或 sequence 的块被拒绝。
- [ ] v1 JSON 端点保留，用于旧客户端回退。

**验证：** 1KB、512KB、2MB、4MB 分块加解密与篡改测试；线路尺寸断言。

**依赖：** LS-1.1。

**预计落点：**
- `src/main/cadre/syncCrypto.js`
- `src/main/cadre/syncClient.js`
- `src/main/cadre/syncServer.js`
- `tests/syncCrypto.test.js`
- `tests/syncProtocolV2.test.js`（新增）

**预计范围：** M。

#### LS-2.2 主进程流式收发与原子落盘

**描述：** 用 `fs.createReadStream/createWriteStream` 和流式校验替代完整 Buffer、Base64 与渲染层拼装。

**验收：**

- [ ] 单文件峰值内存不随文件总大小线性增长。
- [ ] 接收端按块校验、整文件校验后原子改名。
- [ ] 页面关闭不影响传输。
- [ ] 盘满、文件锁、杀软占用时给明确恢复提示。
- [ ] 读取快于网络时正确施加 backpressure，不把整个文件读入缓冲区。

**验证：** 64MB 文件、页面关闭、进程重启、磁盘空间不足测试。

**依赖：** LS-1.2、LS-2.1。

**预计落点：**
- `src/main/cadre/blobTransfer.js`（新增）
- `src/main/cadre/syncClient.js`
- `src/main/cadre/syncServer.js`
- `tests/blobTransfer.test.js`（新增）

**预计范围：** M。

#### LS-2.3 并发调度与自适应参数

**描述：** 主进程实现并发队列、空闲超时、指数退避、分块大小自适应和全局带宽限制。

**验收：**

- [ ] 64MB 文件最多 32 个 2MB 请求或 16 个 4MB 请求。
- [ ] 连续失败时自动降并发，不放大网络压力。
- [ ] 同一附件不会被重复调度。
- [ ] 取消操作在 1–2 秒内停止新请求并保留可续传状态。

**验证：** 并发去重、暂停、取消、自动降速、单批 200MB 测试。

**依赖：** LS-2.2。

**预计落点：**
- `src/main/cadre/blobTransfer.js`
- `src/main/cadre/transferScheduler.js`（新增）
- `tests/transferScheduler.test.js`（新增）
- `tests/blobTransfer.test.js`

**预计范围：** M。

#### LS-2.4 撤销、速率限制与异常隔离

**描述：** 设备撤销、会话过期、请求序号重放和异常大并发必须在主进程网络层收口。

**验收：**

- [ ] 设备撤销后 1 秒内拒绝新分块并中止活动传输。
- [ ] 会话过期后返回可恢复错误码，可重新协商后继续。
- [ ] 重放或倒退 sequence 被拒绝并留痕。
- [ ] 单设备/单班级设置并发和请求频率上限。
- [ ] 网络异常不会导致主进程崩溃或静默吞错。

**验证：** 会话撤销、重放、超限、异常断连测试。

**依赖：** LS-2.1、LS-2.3。

**预计落点：**
- `src/main/cadre/syncServer.js`
- `src/main/cadre/syncRuntime.js`
- `src/main/cadre/blobTransfer.js`
- `tests/syncAuth.test.js`

**预计范围：** M。

### Phase 3 · 上传闭环与后台同步

#### LS-3.1 附件 offer/upload 到班长电脑

**描述：** 节点新建附件后向班长电脑发布 blob offer；班长确认缺失后主动拉取或接收上传。

**验收：**

- [ ] 班长端能收到班委新增附件。
- [ ] 已有 SHA 不重复传输。
- [ ] 班长离线时 offer 持久排队，恢复后继续。
- [ ] 非本班设备无法读取 blob。

**验证：** 三个设备：A 上传、班长保存、B 下载。

**依赖：** Phase 1、LS-2.3。

**预计落点：**
- `src/main/cadre/blobOffer.js`（新增）
- `src/main/cadre/syncClient.js`
- `src/main/cadre/syncServer.js`
- `tests/blobOffer.test.js`（新增）

**预计范围：** M。

#### LS-3.2 后台同步调度

**描述：** 将发现与同步调度移入主进程，页面关闭后仍在后台运行；手动按钮只触发立即同步。

**验收：**

- [ ] 离开协作页后仍能同步。
- [ ] 页面重新打开能读回真实进度。
- [ ] 应用启动时扫描未完成传输。
- [ ] 退出班级或退出应用时安全暂停并持久化位置。

**验证：** 页面切换、启动恢复、应用正常退出和强杀恢复。

**依赖：** LS-3.1、LS-1.2。

**预计落点：**
- `src/main/cadre/syncRuntime.js`
- `src/main/cadre/transferScheduler.js`
- `src/main/cadre/syncIpc.js`
- `tests/transferScheduler.test.js`

**预计范围：** M。

#### LS-3.3 同步队列与真实进度 UI

**描述：** 协作页展示附件队列、字节数、速度、ETA、当前来源、暂停/重试和失败原因。

**验收：**

- [ ] 记录同步与附件同步分别显示状态。
- [ ] 进度单位是字节而不是仅文件数。
- [ ] 单文件失败不影响其他文件。
- [ ] 支持暂停、继续、单文件重试。
- [ ] 浅色、深色、1024/1366/1920、125%/150% 均可读。

**验证：** 组件测试 + Electron 视觉/E2E。

**依赖：** LS-3.2。

**预计落点：**
- `src/renderer/src/apps/cadre/CadreCollab.vue`
- `src/renderer/src/apps/cadre/attachmentSync.js`
- `src/renderer/src/utils/cadreSyncBridge.js`
- `src/preload/index.js`
- `tests/components/cadreCollab.test.js`

**预计范围：** M。

### Phase 4 · 小文件与元数据优化

#### LS-4.1 小文件批处理

**描述：** 小于 256KB 的附件使用文件组或单连接复用，避免每个文件一次完整握手。

**验收：**

- [ ] 1000 个 10KB 文件不产生 1000 次串行请求。
- [ ] 组内单文件仍可单独校验与重试。
- [ ] 部分失败不会整组无限重传。

**依赖：** LS-2.3。

**预计落点：**
- `src/main/cadre/blobBundle.js`（新增）
- `src/main/cadre/transferScheduler.js`
- `tests/blobBundle.test.js`（新增）

**预计范围：** M。

#### LS-4.2 操作增量优化

**描述：** `/pull` 分页；操作 JSON 在加密前压缩；同步日志改为追加写与定期 compaction。

**验收：**

- [ ] `/pull` 单页有记录数和字节上限。
- [ ] 大操作历史不会一次塞满内存。
- [ ] 普通结构文本压缩后再加密。
- [ ] 同步日志写入不再每次重写完整 JSON。

**依赖：** Phase 1 完成。

**预计落点：**
- `src/main/cadre/syncStore.js`
- `src/main/cadre/syncServer.js`
- `src/main/cadre/syncClient.js`
- `tests/syncStorePagination.test.js`（新增）

**预计范围：** M。

#### LS-4.3 Blob 引用与安全回收

**描述：** 根据附件元数据和软删除状态计算引用，避免重建、重复生成或清理演示数据后产生无法回收的孤儿文件。

**验收：**

- [ ] 多 owner 共用同一 SHA 时，任一有效引用都阻止删除。
- [ ] 演示数据清理、记录软删除、回收站恢复后引用计数正确。
- [ ] 无引用 blob 至少保留 30 天，不因一次临时读失败删除。
- [ ] 清理失败只记录错误，不删除仍可访问的记录元数据。
- [ ] 设置/数据体检可显示 blob 占用和孤儿数量。

**验证：** 多引用、软删除、恢复、演示清理、孤儿扫描与延迟回收测试。

**依赖：** LS-1.3、LS-1.4。

**预计落点：**
- `src/main/cadre/blobStore.js`
- `src/main/attachmentsIpc.js`
- `src/renderer/src/utils/demo.js`
- `tests/blobStore.test.js`
- `tests/demo.test.js`

**预计范围：** M。

### Phase 5 · 验收与发布

#### LS-5.1 性能与故障测试矩阵

| 场景 | 文件 | 设备数 | 断点 | 期望 |
|---|---|---:|---|---|
| 小文件批量 | 1KB × 200 | 2 | 无 | 小文件不串行退化 |
| 中等附件 | 5MB × 10 | 3 | 50% 断网 | 只补缺失块 |
| 上限附件 | 64MB | 2/4/8 | 90% 退出应用 | 重启后续传 |
| 班级材料 | 合计 200MB | 4 | 源端重启 | 全部校验通过 |
| 错误文件 | 1MB | 2 | SHA 篡改 | 拒绝落档 |
| 外班设备 | 任意 | 2 | 错误 classId | 全程拒绝 |
| 撤销设备 | 10MB | 2 | 传输中撤销 | 1 秒内停止且无未授权分块 |
| 目标磁盘不足 | 64MB | 2 | 写入中盘满 | 保留状态并明确提示 |
| 混合旧客户端 | 5MB | 2 | 客户端仅支持 v1 | 协商降级，不覆盖数据 |

**验收门禁：**

- [ ] 双设备真实 HTTP，不使用内存 fallback。
- [ ] 2/4/8 设备拓扑全部通过。
- [ ] 应用重启、源端重启、目标端重启均能续传。
- [ ] 拔网后恢复不产生重复业务记录。
- [ ] 附件 SHA、owner、classId 全部一致。

**依赖：** Phase 3 完成，LS-4.3 完成。

**预计落点：**
- `tests/e2e/cadre-sync-v2.e2e.ts`（新增）
- `tests/syncTransfer.integration.test.js`（新增）
- `scripts/bench-lan-sync.mjs`（新增）
- `tests/e2e/fixtures/cadreSync.ts`（新增）

**预计范围：** M。

#### LS-5.2 发布门禁

**描述：** v2 默认关闭，通过诊断开关灰度；旧 v1 保留一版作为回退。

**验收：**

- [ ] `npm run verify`、班委构建、班委 E2E、冒烟全绿。
- [ ] 生产 E2E 跑真实 HTTP 和真实附件目录。
- [ ] 新旧客户端混用时能协商降级。
- [ ] 关闭 v2 后旧附件仍可读取。
- [ ] 无未完成迁移、无孤儿 `.part`、无敏感值入诊断包。

**依赖：** LS-5.1。

**预计落点：**
- `src/renderer/src/features/featureFlags.js`
- `RELEASE_NOTES.md`
- `CHANGELOG.md`

**预计范围：** M。

发布档位：

1. `off`：默认走现有 v1，可读写旧附件。
2. `diagnostic`：仅诊断入口启用 v2，不自动后台传输。
3. `preview`：协作页启用，显示“预览”，允许暂停和回退。
4. `standard`：通过 2/4/8 设备、重启续传、备份恢复和真实网络验收后默认开启。

立即回滚条件：

- 任一文件 SHA 校验错误后仍进入正式附件。
- 同一 operation 重复应用或记录丢失。
- 恢复备份后附件打不开。
- 设备撤销后仍可读取任一分块。
- 崩溃/断电后 `.part` 无法恢复且导致原数据损坏。
- 64MB 文件线路体积超过原始大小 105%，或主进程峰值增加超过 64MB。
- 应用有效载荷吞吐连续两轮低于同网 `iperf3` 的 60%。

### 4.1 阶段检查点

#### Checkpoint 0 · 正确性

- [ ] LS-0.1、LS-0.2 通过。
- [ ] 两个临时用户目录可以完成真实附件往返。
- [ ] 发现与控制接口不再使用 mock 作为完成证据。

#### Checkpoint 1 · 可恢复存储

- [ ] LS-1.1–LS-1.4 通过。
- [ ] 旧附件、完整备份、`.ewclass` 三种数据都可读取。
- [ ] 90% 中断后关闭应用，重启可继续。

#### Checkpoint 2 · 传输引擎

- [ ] LS-2.1–LS-2.4 通过。
- [ ] 64MB 文件线路体积和峰值内存达标。
- [ ] 设备撤销后活动传输立即失效。

#### Checkpoint 3 · 双端闭环

- [ ] LS-3.1–LS-3.3 通过。
- [ ] 三台设备完成 A 上传 → 班长中转 → B 下载。
- [ ] 记录同步与附件同步状态一致，不出现假成功。

#### Checkpoint 4 · 性能与回收

- [ ] LS-4.1–LS-4.3 通过。
- [ ] 小文件批量、操作分页和 orphan 扫描达到验收值。

#### Checkpoint 5 · 发布

- [ ] LS-5.1、LS-5.2 通过。
- [ ] 双机真实网络和 2/4/8 设备 E2E 留存结果。
- [ ] 计划状态、变更说明、回滚说明和发布说明同步更新。

## 5. 协议兼容与回滚

### 5.1 兼容策略

- 新客户端优先调用 `/v2/blob/*`。
- 对端不支持 v2 时回退现有 `/attachments/*`。
- manifest 同时接受 v1 平铺字段与 v2 统一字段。
- 附件元数据保留 `storedName` 兼容字段，直到 v2 连续两个版本稳定。
- 旧 `.ewclass` 包格式不变；新同步协议不改变交接包。

### 5.2 回滚策略

- 通过 capability/feature gate 关闭 v2，不影响读取已落档 blob。
- v2 新建 blob 是新增文件，不覆盖旧附件。
- 迁移只复制或建立硬链接，验证前不删除旧文件。
- 传输中断保留 `.part`；回滚版本不会把它当正式附件。
- 如果 v2 发布失败，继续使用当前 v1 记录同步；附件功能标记为预览，不宣称完整可用。

## 6. GitHub 参考与复用决策

| 项目 | 复用方式 | 结论 |
|---|---|---|
| [LocalSend Protocol](https://github.com/localsend/protocol) | 参考会话、文件令牌、二进制传输、发现回退 | 采用设计，不复制代码 |
| [tus-node-server](https://github.com/tus/tus-node-server) | 参考 offset、暂停与续传语义 | 首轮不引入；若后续采用，需补 SHA 校验 |
| [ws](https://github.com/websockets/ws) | 持久双向通道 | 第二阶段按基准决定，不作为首轮前置 |
| [Hypercore](https://github.com/holepunchto/hypercore) | append-only + sparse replication | 当前不采用，迁移成本过高 |
| [WebTorrent](https://github.com/webtorrent/webtorrent) | 多节点块互传 | 当前不采用，2–8 台设备收益不足 |
| [Syncthing](https://github.com/syncthing/syncthing) | 块校验、续传、设备状态参考 | 仅参考协议与交互，不嵌入 |

不下载整仓代码进入项目。若后续确有采用必要，只通过 npm 安装明确依赖，并单独做包体积、进程稳定性和升级回归。

## 7. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| 清单契约再次漂移 | 附件全量为 0 | 共享 schema + 真实 HTTP 集成测试 |
| Windows 文件锁/杀软 | 原子改名失败 | `.part` + 重试 + 明确错误 + 不删除已校验数据 |
| 多网卡/VPN | 找不到设备 | 多接口广播、mcast、HTTP 扫描、手动地址 |
| 磁盘写满 | 传输到一半失败 | 开工前磁盘预算；失败保留可恢复状态 |
| 密钥重复派生 | 大文件 CPU 占满 | 会话级缓存 + 撤销时清理 |
| 班长离线 | 新附件无法分发 | offer 与 manifest 持久排队，上线后继续 |
| 旧客户端混用 | 协议不兼容 | v2 capability 协商与 v1 回退 |
| 记录已同步、附件失败 | 用户误以为全部完成 | 控制面与附件面独立状态，禁止假成功 |
| 小文件过多 | 请求海量增加 | 批处理/多路复用 |
| 新 blob 目录遗漏备份 | 恢复后附件无法打开 | `_blobs` 放在现有附件根内并做备份往返测试 |
| Blob 引用计数错误 | 误删仍在使用或永久泄漏 | 30 天延迟回收、双次扫描、只删无引用项 |
| 附件静态加密口径不一致 | 用户误以为附件已随静态加密保护 | 明示当前策略；如纳入加密，单独设计备份/导出兼容 |
| 升级中半迁移 | 旧路径与新路径并存或重复 | `storage: legacy/blob` 显式标记、SHA 去重、验证后清理旧文件 |

## 8. 完成定义

- [ ] 所有任务验收项通过。
- [ ] 真实 Electron 双机/多机 E2E 通过，非 mock。
- [ ] `npm run verify`、班委端构建、班委端冒烟通过。
- [ ] 64MB 文件完成且线路体积不超过原始大小 105%。
- [ ] 90% 断点恢复不重传完整文件。
- [ ] 记录、附件、冲突、设备撤销均有审计和可解释状态。
- [ ] 旧附件路径、旧同步客户端和旧 `.ewclass` 包兼容。
- [ ] 发布说明明确 v2 开关、限制和回退方式。

## 9. 执行顺序

```text
LS-0.1 ─┬─ LS-1.1 ─┬─ LS-1.2 ─ LS-2.2 ─ LS-2.3 ─┬─ LS-2.4 ─ LS-3.1
        │          ├─ LS-1.3 ─ LS-1.4            │
        │          └─ LS-2.1 ─────────────────────┘
        │
LS-0.2 ─┘

LS-3.1 ─ LS-3.2 ─ LS-3.3
LS-2.3 ─ LS-4.1
Phase 1 ─ LS-4.2
LS-1.3 + LS-1.4 ─ LS-4.3
全部 ─ LS-5.1 ─ LS-5.2
```

### 9.1 实施批次

| 批次 | 包含任务 | 退出条件 |
|---|---|---|
| B0 正确性补丁 | LS-0.1、LS-0.2 | 真实附件往返与双机发现通过 |
| B1 可恢复存储 | LS-1.1–LS-1.4 | 旧附件、备份、班级包兼容且可续传 |
| B2 高性能传输 | LS-2.1–LS-2.4 | 64MB 体积、内存、撤销和并发门禁通过 |
| B3 班长中转 | LS-3.1–LS-3.3 | A → 班长 → B 闭环与 UI 进度通过 |
| B4 扩展优化 | LS-4.1–LS-4.3 | 小文件、操作分页和回收策略通过 |
| B5 发布 | LS-5.1、LS-5.2 | 多机矩阵、冒烟与回滚演练通过 |

建议每批独立提交，B0/B1/B2 之间必须人工检查点；B3 之后才允许对用户开放 v2。

### 9.2 并行边界

可以并行：

- LS-0.2 发现修复与 LS-0.1 manifest 契约。
- LS-1.1 Blob Store 单测与 LS-2.1 加密帧纯逻辑。
- LS-3.3 UI 原型与 LS-3.1 后端 offer 协议，但先冻结状态字段。
- 文档、测试夹具、诊断字段定义。

必须串行：

- manifest/schema 冻结。
- Blob Store 落档语义。
- 传输状态机和持久化目录。
- 从 v1 附件路径迁移到 blob 引用。
- 发布开关与回滚演练。

## 10. 开工前确认

- [ ] 是否按本计划执行 Phase 0–5 全部内容。
- [ ] 是否只先执行 Phase 0（正确性）和 Phase 1（可恢复性）。
- [ ] 是否允许首轮完全不引入新依赖。
- [ ] 是否维持单文件 64MB、单记录 200MB 上限。
- [ ] 是否接受 v2 分阶段灰度、v1 保留一个版本。

## 11. 运行模式与发布门禁

附件 v2 由主进程环境变量 `EW_SYNC_BLOB_V2_MODE` 控制，合法值与用途：

| 值 | 行为 | 使用场景 |
|---|---|---|
| `off` | `/v2/blobs/*` 返回 404，`hello` 只宣告 v1 | 紧急回退；旧附件仍可读写 |
| `diagnostic` | v2 可用，但仅用于诊断和人工验证 | 新机排障、内测 |
| `preview` | 默认值；协作页启用断点续传，连接自检显示“预览模式” | 灰度发布 |
| `standard` | v2 作为正式传输路径 | 真机矩阵签字后启用 |

当前自动化已经覆盖：

- 2/4/8 设备真实回环 HTTP 拓扑：A 上传到班长，其他设备从班长下载并校验；
- 4MB 二进制分块、中文文件名、同内容多业务归属、批量小附件；
- 90% 中断后新建下载器继续补齐；应用重启所需的 `.part + blob-state` 持久化；
- 拉取分页在解密前截止，游标对象与数字两种历史形状兼容；
- `off` 模式 capability 降级、旧附件路径、完整备份和 `.ewclass` 兼容；
- 设备撤销、越界分块、错误 SHA、重放 nonce、非法班级和请求频率门禁。

发布前仍需在真实 Windows 双机和 4/8 设备环境完成：同网吞吐对比 `iperf3`、休眠/拔网/杀进程恢复、Windows 文件锁与杀毒软件占用、125%/150% 缩放下真实进度 UI 验收。该项未签字前不得把默认值改为 `standard`。

## 12. 执行记录

| 日期 | 批次 | 结果 |
|---|---|---|
| 2026-10-29 | B0 | LS-0.1 完成：共享 manifest v2、公开清单脱敏、真实 HTTP 分块往返测试；LS-0.2 完成：UDP 监听后广播、多网卡候选、`/24` HTTP 扫描回退。定向 37 项通过，strict 398/398。 |
| 2026-10-29 | B1（存储层） | 完成内容寻址 Blob Store、附件引用计数、持久传输状态与脱敏 journal；现有附件 IPC、预览打开、软删除/恢复、完整备份、材料包和 `.ewclass` 导入已兼容。定向 49 项通过。跨重启续传需在 B2 主进程传输引擎接通后完成最终验收。 |
| 2026-10-29 | B2 | 完成 v2 二进制加密分块、会话密钥缓存、签名头、防重放、频率限制、主进程流式下载到 staging、分块/整文件校验、4 路并发和 2/4MB 分块；真实 HTTP 二进制往返与断点续传单测通过。 |
| 2026-10-29 | B3 | 完成附件上送到班长、状态回拉、4MB 分块和中文文件名 UTF-8 安全头；同内容多 owner 合并；协作页按真实字节显示总进度、速度、ETA 和失败数；入站附件与记录接线移到应用外壳，离开协作页仍可接收。 |
| 2026-10-29 | B3/B4 | 将同步一轮抽成 `cadreSyncCycle` 单一实现，协作页与后台轮询共用；真实小附件按每批最多 100 个批量传输，失败项回退逐文件续传；操作日志分页在解密前按字节截止；全局附件请求并发限制为 6。 |
| 2026-10-29 | B4 | Blob Store 提供 30 天孤儿审计；连接自检显示活动/排队传输、续传状态和孤儿文件数量；诊断只输出 SHA、字节和错误码，不包含文件内容或业务名称。 |
| 2026-10-29 | B5（自动） | `off / diagnostic / preview / standard` 灰度开关完成；2/4/8 设备真实回环 HTTP 拓扑、双层小附件批量、协议关闭回退、RFC 游标兼容和 4MB 体积门禁通过。真实双机/多机与 Electron 实机签字仍为发布前阻塞项。 |
