# 班委端 ↔ 辅导员端 同步问题修复与验收说明

- 适用版本：v6.2.0（当前仓库）
- 依据文档：`docs/audits/2026-12-02-cadre-sync-and-permission-review.md`
- 读者：班干部（日常使用与自检）、辅导员（审核与验收）、代码助手（按提示词实施）
- 版本：第 1 版

---

## 一、这份文档怎么用

### 1.1 给班干部

你不需要懂代码。你只需要做三件事：

1. **看"问题现象"**：确认自己是不是遇到过。遇到过就在《验收总表》（第七章）对应行打勾。
2. **按"验收标准"操作一遍**：每条都是"几步操作 + 应该看到什么"，照着做就能判断修没修好。
3. **修好之后日常这么用**（重要）：
   - 每天至少打开一次「班内协作」页，看一眼右上角状态是不是"已是最新"；
   - 状态显示"主节点离线 / N 条待确认 / 有冲突"时，**当天必须处理完再关机**；
   - 换电脑、重装、清理数据之前，先「交接导出」一份 `.ewclass`，再让辅导员导入一份存档；
   - 出现"同步没完成"，先把屏幕上的原话截图，再点「连接自检」，把自检结果一起发给技术支持——这两样比"同步坏了"有用得多。

### 1.2 给辅导员

1. 导入前先确认**班委发来的是哪个班**（第 3 章 M-2 会要求界面显示来源班级）；
2. 导入前先备份（系统会强制创建恢复点，但建议另存一份）；
3. 导入后看一眼《导入报告》是否与班委说的条数一致；
4. 对敏感模块（心理、谈话、困难、处分）单独确认是否加密；
5. 用《验收总表》逐条签字，不接受"应该好了"。

### 1.3 术语对照（看到技术词时查这里）

| 文档里出现的词 | 大白话 |
|---|---|
| 主节点 / 中枢 | 班里那台"传话"的电脑，负责把大家的改动转给别人 |
| 副节点 | 除主节点外的其他班委电脑 |
| classId / 班级编号 | 这个班的"身份证号"，两台电脑编号不一样就握不上手 |
| 同步 / 增量同步 | 只交换"谁改了哪一条"，不整库复制 |
| 冲突 | 两台电脑改了同一条记录的同一个地方 |
| 基线 | 新电脑加入时，把老电脑已有的全部数据先抄一份过来 |
| 死信 / 未能同步 | 某条数据因为格式问题被跳过，单独放在一个清单里等处理 |
| `.ewclass` | 班委交给辅导员的"班级交接包"，一个加密/带校验的文件 |
| 签名 | 证明"这个包确实是某台电脑导出的、没被人改过" |
| 撤销设备 | 把某台电脑从班级里踢出去，之后它不能再同步 |

### 1.4 修复总原则（所有人先读这四条）

1. **先备份，再动手**。任何修复上线前，班委端导出一次交接包、辅导员端做一次备份。
2. **一次只改一类问题**。按第六章的批次推进，不要一次改十条，出问题无法定位。
3. **修完必须双端回归**。辅导员端不能被改坏，班委端功能不能被删。
4. **没有验收记录 = 没修**。每条都要有人（班干部操作、辅导员签字）在总表上留痕。

---

## 二、三个必须先说清楚的事实

1. **本项目没有"学生个人端"**。只有"辅导员端"和"班干部端（班委成员使用）"。所谓"学生上传数据"，实际是班委在自己电脑上录入，再通过局域网同步给主节点，最后打包交给辅导员。
2. **两条通道互不相通**。局域网同步只在班委电脑之间；辅导员端不联网、不拉取，只认 `.ewclass` 文件。所以"上传"在体验上等于"导出 + 拷贝 + 导入"。
3. **现在的真实状态**：一台电脑自己用没问题；两台以上一起用，大概率同步不上或数据对不齐，而且界面不会告诉你"对不齐"。

---

## 三、严重问题（P0：不修就不能多人使用）

> 第一批必须全部完成。这六条任何一条没修，都不建议把软件发给多个班委同时用。

---

### S-1 第二台电脑加不进班级（班级编号不一致）

**严重度**：严重 · **建议批次**：第一批

- **问题现象**：第二台电脑在「班内协作」里输入主节点地址和 6 位加入码，界面先提示"已加入班级，正在自动同步…"，紧接着报"同步没完成：不同班级，拒绝连接"。之后每次自动同步都失败，一条数据也同步不过来。主节点"已连接设备"里能看到这台电脑，但它的数据永远是空的。
- **影响对象**：所有第二台及之后的班委电脑；需要多人汇总的班长；最终收数据的辅导员（收到的是残缺班级）。
- **修复目标**：新电脑加入后，本机记录的班级编号与主节点完全一致；协作页显示"与主节点同步 HH:MM · 已是最新"；两端学生条数一致。
- **处理方式**：加入流程改成"先问主节点是哪个班 → 给用户看一眼班级名 → 再按主节点的编号建工作区"，不要自己先编号再敲门。对已经建错的老设备，提供一次"重新对齐班级编号"的补救，但必须先备份、且只在确认本机没有正式数据时允许。
- **验收标准**：
  1. 找一台没装过的电脑，全新安装班委端；
  2. 在协作页输入主节点 IP 与加入码；
  3. 确认页显示主节点的班级名（与主节点一致）；
  4. 确认后 1 分钟内，协作页显示"与主节点同步 HH:MM · 已是最新"；
  5. 两边「学生档案」条数一致，随便点开一个学生，字段一致；
  6. 主节点「已连接设备」里该设备显示在线，不再出现"不同班级"提示。
- **注意事项**：不能偷偷改老设备的班级编号——本地已有数据会被当成"另一个班的数据"混进来。老设备要么先导出交接包再重装，要么在明确提示"将清空本机并重新加入"后执行。
- **给代码助手的提示词**：

```text
【任务】修复"第二台设备加入班级后同步被拒（班级编号不一致）"。

【现象与根因】
- 现象：新设备在 CadreCollab 的"加入班级"里配对成功，但随后 runCadreSyncCycle 的 hello/pull 返回 409「不同班级，拒绝连接」。
- 根因：本机 workspace.classId 在建工作区时由 cadreWorkspace.newClassId() 本地生成；加入班级只把中枢 classId 作为配对参数（CadreCollab.vue joinManual），从未回写本机 workspace.classId。而 src/main/cadre/syncAuth.js 的 authorize() 严格比较 session.classId 与 request.classId。

【期望结果】
1. 新增"加入已有班级"入口：输入 host/port + 6 位加入码 → 调 cadre-sync:hello 拿到 { classId, peer.name } → 展示确认页（班级名、主节点设备名）→ 用户确认后用中枢 classId 创建工作区，而不是本地生成。
2. 已存在工作区但 classId 与中枢不一致时，给出阻断式提示，不静默修改。
3. 加入成功后立刻 init 并跑一次 runCycle，UI 明确显示"已加入 XX 班"。

【修改位置】
- src/renderer/src/apps/cadre/CadreWorkspaceSetup.vue（新增"加入班级"分支与确认页）
- src/renderer/src/apps/cadre/cadreWorkspace.js（createWorkspace 已支持传入 classId；新增 adoptClassId(input)，仅在空库或用户显式确认清空时允许）
- src/renderer/src/apps/cadre/CadreCollab.vue（joinManual：先 hello 再 pair；配对成功后按需 adoptClassId + cadreSyncInit 重新绑定）
- src/renderer/src/apps/cadre/CadreWorkspaceGate.vue（工作区就绪后 init 需读取最新 classId）
- 主进程参考：src/main/cadre/syncRuntime.js（pair/init）、src/main/cadre/syncIpc.js（cadre-sync:init / hello / pair）

【约束】
- 遵守 AGENTS.md §5：一个安装实例只绑定一个班级，不得提供跨班切换。
- 不得在业务页散写产品判断，不得复制页面或复制一套新的同步通道。
- 不得在未提示的情况下清空本地业务数据。
- 复用现有 hello / pair / IPC，不新增第二套网络实现。

【路径不确定时】
先按项目结构定位实际的"工作区创建 / 加入班级 / 同步初始化"实现，说明你定位到的文件与依据，再动手。

【验收检查】
- 单测：tests/cadreWorkspace.test.js 增加 adoptClassId 用例（空库允许、有数据拒绝、确认后可执行）。
- 集成：tests/syncLanE2E.test.js 增加"两台独立安装、classId 不同 → 加入 → pull 成功"用例。
- 手工：全新设备加入后 1 分钟内显示已同步；两端学生条数一致；主节点日志无"不同班级"。
- 回归：npm run lint / npm run typecheck / npm run test:run / npm run build 全部通过。
```

---

### S-2 别人改的数据传不到第三台电脑，但两边都显示"同步成功"

**严重度**：严重 · **建议批次**：第一批

- **问题现象**：班里三台电脑 A、B、C（A 是主节点）。B 改了学生电话，C 永远看不到；B 和 C 的协作页却都显示"已是最新"。
- **影响对象**：三人以上的班委；需要合并多人记录再交给辅导员的班级。
- **修复目标**：任何一个成员的改动，其他成员在下一次同步（默认 1 分钟内）都能看到；没有"显示成功但没到"的情况。
- **处理方式**：主节点相当于"传话本"。现在它有个毛病——A 刚说完，它立刻在传话本上划掉这句话，说"A 已经说过了"，等 C 来抄就没了。改成：**等所有成员都抄走之后，才允许划掉**；同时保留一个条数上限兜底，防止传话本无限变大。
- **验收标准**：
  1. 三台电脑都在线，B 把某学生电话从 111 改成 222，不点手动同步；
  2. 等 2 分钟；
  3. 在 C 上打开该学生，电话应为 222；
  4. 在 A 上同样应为 222；
  5. 三台的协作页都不显示"待主节点确认"或"主节点有新数据"。
- **注意事项**：不能用"B 推送到了哪一条"当作"B 已经抄到哪一条"——这是两个方向。裁剪必须等所有成员的"已抄到位置"都超过该条之后才能做。
- **给代码助手的提示词**：

```text
【任务】修复"主节点按推送序号裁剪中继日志，导致 A 的改动到不了 B/C"。

【现象与根因】
- 现象：三设备场景下，B 的改动只有主节点 A 有，C 永远拉不到；A/B/C 都显示同步成功。
- 根因：src/main/cadre/syncRuntime.js 的 applyAndAck() 在收到 push 后用「推送方的最大 sequence」推进 cursors[sourceDeviceId]；随后 syncIncomingService 调用 cadreSyncPrune，src/main/cadre/syncStore.js 的 pruneOperations({minSeqPerDevice: cursors}) 把 sequence <= cursor 的操作全部删除。游标语义被混用：客户端游标是"我拉到了哪"，这里被写成"对方推给了我哪"。

【期望结果】
1. 中继日志的裁剪只看"所有 peer 都已拉取到的位点"（peerAck），不再看推送位点。
2. 在没有任何 peer 确认前，只受条数上限（建议 20000）约束，不按序号删除。
3. 新增可观测数据：每个 peer 的 lastServedSeq / lastServedAt，供状态页显示"某成员落后多少条"。

【修改位置】
- src/main/cadre/syncRuntime.js（applyAndAck 不再推进业务游标；pruneSyncLog 改为使用 peerAck）
- src/main/cadre/syncStore.js（新增 peers / served 结构；pruneOperations 入参改为 {peerAck, maxEntries}；SCHEMA_VERSION 1→2 并写迁移）
- src/main/cadre/syncServer.js（/pull 返回后记录本次服务的最大 sequence，按 body.deviceId 归属到 peerAck）
- src/renderer/src/apps/cadre/syncIncomingService.js、src/renderer/src/apps/cadre/cadreSyncCycle.js（prune 调用改为传 peerAck，不得再传 {}）
- src/main/cadre/syncIpc.js（cadre-sync:prune 透传 peerAck）

【约束】
- AGENTS.md §7：同步单位是不可变操作，禁止整库快照覆盖，禁止静默丢弃。
- 迁移必须向后兼容：旧 cadre-sync.json（schemaVersion=1）能直接读，升级后不丢会话与操作日志。
- 不得把 peerAck 放在渲染层计算，它属于主进程状态。

【路径不确定时】
先定位实际的"游标 / 裁剪 / pull 服务"实现，说明定位到的文件与依据再改。

【验收检查】
- 单测：tests/syncStore.test.js 覆盖"peerAck 未推进时不裁剪""全部 peer 追平后才裁剪""超过 maxEntries 时按最旧裁剪"。
- 集成：新增三设备用例（A 中枢、B/C 节点）：B push → C pull 必须拿到该操作；C 未 pull 前不得被裁剪。
- 手工：按 S-2 的验收标准在真机三台走一遍。
- 回归：npm run test:run（重点 tests/sync*.test.js、tests/cadreSync*.test.js）。
```

---

### S-3 录一条又删掉，之后同步一直失败，永远恢复不了

**严重度**：严重 · **建议批次**：第一批

- **问题现象**：班委新加了一个学生，发现录错又删掉，然后点同步，提示"同步没完成：推送记录失败"。之后每次自动同步都失败，连别的正常数据也发不出去。
- **影响对象**：出现该操作的设备（整台设备同步瘫痪）；依赖它汇总的班长。
- **修复目标**：一条有问题的数据只影响它自己，其他数据照常同步；被跳过的数据单独进"未能同步"清单，能看到原因。
- **处理方式**：接收端改成"一条一条处理"，遇到坏的跳过并回一句"这条为什么没收"；发送端把被跳过的标记为已处理，放进"未能同步"清单，不再无限重发。协作页要能看到"N 条未能同步 → 查看原因"。
- **验收标准**：
  1. 在 A 上新建一个学生，保存后立即删除；
  2. 点一次手动同步；
  3. 不再出现"推送记录失败"；
  4. 协作页出现"1 条未能同步"，点开能看到"缺少记录内容"之类的原因；
  5. 同时在 A 上改另一个学生的姓名，B 能正常收到。
- **注意事项**："跳过"不等于"悄悄丢掉"。必须留痕、必须可见、必须能导出给技术支持。不能把跳过直接当成功。
- **给代码助手的提示词**：

```text
【任务】修复"单条坏操作导致 applyBatch 整批回滚，push 永久失败"。

【现象与根因】
- 现象：用户"新建后删除"或"编辑后删除"，之后该设备 push 永远失败（"推送记录失败"），outbox 永久 pending。
- 根因：src/renderer/src/apps/cadre/cadreSync.js 的 buildWireOperations 对 create/update 从当前集合取快照，记录已被删除时得到 record: undefined；toIncomingMutations 只在 action==='create' 时带 record，update 时 patch 也是 undefined。接收端 src/renderer/src/stores/mutation.js 的 executeCreate 返回 record-required、executeUpdate 返回 patch-required，而 applyBatch 是"任一步失败即整批回滚"。

【期望结果】
1. 入站支持"逐条应用 + 允许跳过"：applyBatch 增加 continueOnError，返回 {results, skipped:[{operationId, code, message}]}。
2. /push 响应增加 skipped[]；发送端把 skipped 的 operationId 标记为已处理（markOutboxSynced），并写入死信表（本地持久化，可在协作页查看/导出/重试）。
3. 发送端在 buildWireOperations 阶段就过滤掉无法重建的 create（记录已不存在）与无字段 diff 的 update，避免制造坏包。
4. 协作页显示"N 条未能同步"，点开有原因与时间；不得静默。

【修改位置】
- src/renderer/src/stores/mutation.js（applyBatch 增加 continueOnError；保持默认行为不变，避免影响导入等现有调用）
- src/renderer/src/apps/cadre/cadreSync.js（buildWireOperations 过滤；applyIncomingOperations 透传选项）
- src/renderer/src/apps/cadre/cadreSyncCycle.js（push 结果处理 skipped → markOutboxSynced + 死信）
- src/renderer/src/apps/cadre/syncIncomingService.js（入站同样允许跳过）
- src/main/cadre/syncRuntime.js（applyAndAck 汇总 applied/skipped；失败不得推进游标）
- src/main/cadre/syncServer.js（/push 返回 skipped）
- 新增：src/renderer/src/apps/cadre/syncDeadLetter.js（死信读写，建议落在 store.mutations 或 localStorage，二选一并说明理由）
- UI：src/renderer/src/apps/cadre/CadreCollab.vue（未能同步清单入口）

【约束】
- 默认 continueOnError=false，现有调用方（导入、批量删除、AI 写入）行为不得改变。
- 死信必须可追溯：operationId、collection、recordId、原因码、时间、来源设备。
- 不得为了"让同步通过"而伪造成功；skipped 必须留痕。

【验收检查】
- 单测：tests/mutationContract.test.js 增加 continueOnError 用例；tests/cadreSyncCycle.test.js 增加"建后删"不再导致整轮失败、且死信 +1。
- 集成：构造一条 record-required 的坏操作，push 后其他正常操作仍落地。
- 手工：按 S-3 验收标准执行。
- 回归：npm run test:run（重点 mutation、import、cadreSync 相关）。
```

---

### S-4 主节点自己改的东西，别人永远收不到（除非打开协作页）

**严重度**：严重 · **建议批次**：第一批

- **问题现象**：班长在自己电脑上把学生姓名改了，一直没打开「班内协作」页；其他班委等了一下午也没看到新名字。只要班长打开一次协作页，数据马上就过去了。
- **影响对象**：主节点使用者（通常是班长）；全班。
- **修复目标**：任何一台电脑改完数据，最迟 1 分钟内其他电脑能看到，不需要用户去点某个页面。状态栏也不该长期显示"N 条修改待主节点确认"（尤其在主节点自己身上）。
- **处理方式**：把"登记改动"从"打开页面才做"改成"改完就自动做"（延迟一两秒合并，避免频繁写盘）。主节点也要参与"发布"，不能只等着别人来拉。
- **验收标准**：
  1. 班长在主节点上改一个学生姓名，**全程不打开协作页**；
  2. 等 2 分钟；
  3. 副节点刷新学生档案，看到新姓名；
  4. 主节点状态栏不出现"N 条修改待主节点确认"；
  5. 连续快速改 10 条，不出现卡顿或重复写入。
- **注意事项**：自动发布要防抖、要静默失败重试，不要每改一个字就弹一次错误提示。
- **给代码助手的提示词**：

```text
【任务】修复"主节点本地改动不进入同步日志，副节点拉不到"。

【现象与根因】
- 现象：主节点编辑业务数据后，副节点 pull 只能拿到主节点"打开过协作页之后"的改动。
- 根因：只有 CadreCollab.onMounted 与手动 syncNow 会调用 refreshOutbox()（cadre-sync:set-outbox）。后台轮询 src/renderer/src/apps/cadre/cadreBackgroundSync.js 的 tick() 只跑 runCycle（pull→push→附件），从不发布本机 outbox；而主节点没有 hub，ensureReady 直接返回"尚未加入主节点"，整轮被跳过。

【期望结果】
1. 业务写入后自动发布本机 outbox 到主进程日志（防抖 1000~2000ms，合并多次改动）。
2. 主节点也能以"仅发布 / 仅服务"的方式参与，不再因为没有 hub 而整轮跳过。
3. 发布失败不弹窗，只记录到 syncSignal.error 与诊断日志，下一轮重试。

【修改位置】
- src/renderer/src/apps/cadre/cadreBackgroundSync.js（tick 内先发布 outbox，或订阅 store 变更触发发布；主节点路径允许"无 hub 也执行发布"）
- 新增建议：src/renderer/src/apps/cadre/syncOutboxPublisher.js（防抖 + 串行 + 失败重试，纯逻辑可测）
- src/renderer/src/stores/appStore.js（onSyncDirty 目前只 markDirty('syncState')，可在此处或 App.vue 接线发布器）
- src/renderer/src/apps/cadre/CadreCollab.vue（保留手动入口，但不再作为唯一发布点）
- 参考：src/renderer/src/utils/cadreSyncBridge.js（cadreSyncSetOutbox）、src/main/cadre/syncIpc.js（cadre-sync:set-outbox）

【约束】
- 不得把整库数据塞进 setOutbox：只允许 buildWireOperations 产出的 pending 操作。
- 发布器必须是串行的，避免并发 setOutbox 造成重复追加。
- 主节点"仅发布"不得触发对自身的 pull/push。
- 不得在业务页面散写产品判断。

【验收检查】
- 单测：新增 tests/syncOutboxPublisher.test.js（防抖合并、失败重试、串行、空 outbox 不发送）。
- 集成：tests/cadreBackgroundSync.test.js 增加"主节点 tick 会发布 outbox"用例。
- 手工：按 S-4 验收标准执行，观察不打开协作页也能同步。
- 回归：npm run test:run（cadreBackgroundSync、syncStatusSignal）。
```

---

### S-5 两个人改同一个人，会悄悄把对方的修改改回旧值

**严重度**：严重 · **建议批次**：第一批

- **问题现象**：A 把学生电话改成 222 并同步成功；B 那边还没同步到，改了同一个学生的姓名。等 B 同步过去，A 上的电话变回了 111（旧值），没有任何提示。
- **影响对象**：多人同时维护同一批学生的班级；后续交给辅导员的数据会带着旧值。
- **修复目标**：只同步"真正改了的那几个字段"；不同字段的修改互不覆盖；只有同一字段被两人同时改，才进"需要处理"。
- **处理方式**：同步时不再发"整条记录的复印件"，改发"我改了哪几个字段、改成什么"。接收端只动这几个字段。新建记录仍发完整内容。
- **验收标准**：
  1. 断网或暂停同步，让 B 落后；
  2. A 改学生电话为 222，同步；
  3. B 改同一学生姓名为"张三丰"，同步；
  4. 两端最终：电话 222、姓名 张三丰（两个改动都在）；
  5. 若两人都改电话，协作页出现"1 处需要处理"，而不是静默覆盖。
- **注意事项**：新建记录必须仍然带完整内容，否则新设备收到的是空记录。删除、恢复的语义不变。
- **给代码助手的提示词**：

```text
【任务】修复"update 携带整条记录快照，造成跨字段静默覆盖（lost update）"。

【现象与根因】
- 现象：两端分别修改同一条记录的不同字段，后同步的一方会把先同步的一方的字段改回旧值。
- 根因：src/renderer/src/apps/cadre/cadreSync.js 的 buildWireOperations 对 create/update 都取当前记录快照；toIncomingMutations 把 op.record 整体作为 patch。src/renderer/src/stores/mutation.js 的 executeUpdate 对 patch 的所有键无条件赋值，且不校验 baseRevision。detectLocalConflicts 只保护"本地 pending 字段"，已同步字段不在保护范围。

【期望结果】
1. update 只发送字段 diff：op.fields = [{field, old, new}]（可直接复用 changeLog 里已脱敏的 diff）。
2. 接收端 update 只 patch 这些字段；未涉及的字段一律不动。
3. create 仍然发送完整 record；delete/restore 语义不变。
4. update 可选携带 baseRevision，用于发现"基于旧版本修改"，命中则进冲突台账而不是直接覆盖。

【修改位置】
- src/renderer/src/apps/cadre/cadreSync.js（buildWireOperations 输出 fields；toIncomingMutations 用 fields 构造 patch；detectLocalConflicts 基于 fields 判定）
- src/renderer/src/stores/mutation.js（executeUpdate 支持 baseRevision；patch 仅包含字段值）
- src/main/cadre/syncProtocol.js（若保留 wire 类型定义，同步更新注释/类型）
- src/main/cadre/syncRuntime.js（fallbackApply 需能处理 fields，保持纯协议测试通过）
- 测试：tests/cadreSync.test.js、tests/syncProtocol.test.js、tests/syncLanE2E.test.js

【约束】
- 向后兼容：收到只有 record、没有 fields 的旧格式时，仍按原逻辑降级处理（并在日志标注 legacy）。
- 字段 diff 中的敏感字段沿用现有脱敏规则（DEFAULT_SENSITIVE_FIELD_PATTERN），不得把明文敏感值写进 wire。
- 不得绕过 mutation 直接改数组。

【验收检查】
- 单测：新增"两端改不同字段 → 合并成功""两端改同字段 → 进冲突""legacy 无 fields 包仍可应用"。
- 集成：双设备交叉编辑同一记录，断言最终字段值。
- 手工：按 S-5 验收标准执行。
- 回归：npm run test:run（cadreSync、sync*）。
```

---

### S-6 冲突时主节点偷偷替用户做决定，对方的修改消失了

**严重度**：严重 · **建议批次**：第一批

- **问题现象**：两台电脑改了同一条记录的同一个地方。主节点自动"选了自己"，对方那条修改从此消失。协作页不提示，两边都显示同步成功。
- **影响对象**：所有发生冲突的班级；数据一旦分叉，后续交给辅导员的数据不可信。
- **修复目标**：任何被丢弃的修改都必须看得见、说得清（谁改的、什么时候、丢了什么、谁决定的）。
- **处理方式**：取消"主节点自动用本机"的做法。冲突一律进「需要处理」清单，由人选择"用我的 / 用对方的 / 手动合并"，选择结果写进日志。如果确实要自动处理，也必须生成一条"已丢弃对方修改"的记录并展示。
- **验收标准**：
  1. 人为制造一次同字段冲突；
  2. 协作页出现"1 处需要处理"，能看到双方的旧值/新值；
  3. 选择"保留对方"后，本机字段变成对方的值，记录里出现处理人、处理时间；
  4. 选"保留本机"时，另一台电脑下次同步能看到一条"你的修改未被采纳"的提示或日志；
  5. 全程没有任何"静默消失"。
- **注意事项**："已同步"不等于"已一致"。冲突没处理完，不能显示"已是最新"。
- **给代码助手的提示词**：

```text
【任务】取消"主节点自动裁定为本机"，让冲突处理可见、可追溯。

【现象与根因】
- 现象：发生冲突时，主节点直接把冲突标记为 resolved(local)，对方的操作被消费（游标前进、ack 成功），但从未落地。
- 根因：src/renderer/src/apps/cadre/cadreSyncCycle.js 的 receiveIncomingOperations 与 src/renderer/src/apps/cadre/syncIncomingService.js 在 isMonitor 时调用 resolveConflict({resolution:'local'})。

【期望结果】
1. 删除上述自动裁定逻辑；冲突一律保持 open，除非用户明确处理。
2. 冲突记录增加 resolvedBy / resolvedAt / discardedSide，并在协作页展示。
3. 选择"保留本机"时，为被丢弃的一方生成一条可读记录（谁、哪个字段、原值），并在下一次同步时以只读提示形式送达对方（可实现为一条 system 类型的本地通知记录，或协作页"最近被覆盖的修改"列表）。
4. 存在 open 冲突时，syncStatusKind 不得返回 up_to_date。

【修改位置】
- src/renderer/src/apps/cadre/cadreSyncCycle.js
- src/renderer/src/apps/cadre/syncIncomingService.js
- src/renderer/src/apps/cadre/CadreCollab.vue（resolveConflict 落审计、传 resolvedBy）
- src/renderer/src/apps/cadre/CollabConflictLedger.vue（展示处理人/时间/被丢弃方）
- src/renderer/src/apps/cadre/syncStatusSignal.js（有 open 冲突时不判 up_to_date）
- src/main/cadre/syncStore.js（resolveConflict 写入 resolvedBy/discardedSide）

【约束】
- AGENTS.md §7：禁止静默丢弃冲突，禁止"最后同步者覆盖"。
- 冲突裁定本身必须产生变更记录（现有 mutation 审计链路）。
- 不得新增第二套冲突存储；沿用 syncStore.conflicts。

【验收检查】
- 单测：tests/cadreSync.test.js 冲突用例；tests/syncStatusSignal.test.js 增加"有 open 冲突时不是 up_to_date"。
- 集成：双设备制造冲突，断言不会自动 resolved。
- 手工：按 S-6 验收标准执行。
```

---

## 四、中等问题（P1：影响可靠性与合规，第二批）

> 第二批建议在第一版修完、真机双机/三机验收通过后再开始，避免同时改动面过大。

---

### M-1 同一个 WiFi 下，懂技术的人能截获"通行证"读全班数据

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：班委在宿舍/教室连同一个 WiFi 同步。同一网络里会抓包的人，可以拿到两台电脑配对时的"通行证"，之后能解密并读取全班的姓名、学号、心理记录。
- **影响对象**：使用公共/校园 WiFi 的班级；心理、谈话等敏感数据。
- **修复目标**：即使有人在同一网络抓包，也拿不到明文数据，也无法拿旧包重放。
- **处理方式**：配对时用一次性的密钥交换（双方各出一半，拼成只有两台知道的钥匙），之后的通信全部用这把钥匙加密。界面明确提示"只在可信 WiFi 下配对"。
- **验收标准**：
  1. 用抓包工具（如 Wireshark）观察一次完整同步；
  2. 看不到学生姓名、学号、手机号等明文；
  3. 把抓到的包原样重发，对端拒绝，不产生重复数据；
  4. 正常同步功能不受影响（速度、附件均正常）。
- **注意事项**：不能改成"必须连公网/必须有服务器"——局域网直连是这个产品的前提。
- **给代码助手的提示词**：

```text
【任务】加固局域网同步的传输层：配对期密钥协商，避免 token 与首包明文暴露。

【现象与根因】
- /hello 与 /pair 走明文 HTTP；/pair 响应直接返回 session token；后续信封密钥由该 token scrypt 派生。同网段嗅探到 token 即可解密全部载荷。见 src/main/cadre/syncServer.js、src/main/cadre/syncClient.js、src/main/cadre/syncCrypto.js。

【期望结果】
1. 配对阶段增加一次性 ECDH（或 X25519）密钥协商：客户端发送临时公钥，服务端返回临时公钥 + 用协商密钥加密的 token；token 不再明文出现。
2. 协商密钥仅用于本次会话，进程内缓存，不落盘；会话结束清除。
3. 保留旧协议兼容：旧客户端走原明文路径，但服务端记录 legacy 标记并在 UI 提示"对方版本过旧，建议升级"。
4. 增加 nonce/时间窗校验，拒绝重放（同一 nonce 二次使用直接 409）。

【修改位置】
- src/main/cadre/syncCrypto.js（新增 deriveSharedKey / 信封 v3）
- src/main/cadre/syncServer.js（/pair 协商分支、nonce 去重表）
- src/main/cadre/syncClient.js（pairWith 协商流程）
- src/main/cadre/syncRuntime.js（pair 支持协商参数，保留旧分支）
- src/shared/（如需协议常量，放共享层而不是复制）
- 测试：tests/syncCrypto.test.js、tests/syncServer.test.js、tests/syncClient.test.js、tests/syncLanE2E.test.js

【约束】
- 不得引入需要联网的第三方服务或证书颁发机构。
- 不改变 /push /pull 的业务语义。
- 密钥不得写入日志、诊断包、localStorage。

【验收检查】
- 单测：协商成功/失败、重放拒绝、旧客户端降级。
- 集成：双设备协商后完成一次 push/pull 与一次附件传输。
- 手工：抓包无明文 token 与姓名。
```

---

### M-2 交接包可以被人改完再冒充，导入也不看是哪个班

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：任何人拿到 `.ewclass` 后，改掉几条成绩，重新生成校验清单，辅导员端照样能导入，看不出被改过。把 A 班的包导入到辅导员正在看的 B 班，也不会被拦。
- **影响对象**：辅导员（数据可信度）；班委（被冒名）。
- **修复目标**：能确认"这个包是谁导出的、属于哪个班、有没有被改过"；导错班会被明确拦住。
- **处理方式**：导出时用本机专用密钥给包签个名；导入时先验签、再比对班级，不匹配时红色警告并要求二次确认；签名信息在导入预览里可见（导出人、设备、时间、班级）。
- **验收标准**：
  1. 正常导出→导入：预览显示"来源：张三 · 机械2401班 · 2026-12-02 15:30 · 签名有效"；
  2. 用文本编辑器改包里任意一个数字后导入：提示"包已被修改或损坏"，不允许继续；
  3. 把 A 班的包导入 B 班：红色提示"班级不一致（A 班 / 当前 B 班）"，需手动勾选"我确认要导入到当前班级"才能继续；
  4. 重复导入同一个包：仍然只生效一次。
- **注意事项**：签名密钥要能备份/迁移；设备重装后旧包验签失败的提示必须写清楚（"该包由已重装的设备导出"），不能只说"校验失败"。
- **给代码助手的提示词**：

```text
【任务】为 .ewclass 增加来源签名与班级校验。

【现象与根因】
- 现有 src/main/cadre/classPackage.js 只做 SHA256SUMS（完整性），不做真实性校验；manifest 有 classId 字段但导入端 src/renderer/src/components/import/ClassPackageImportDialog.vue 与 src/renderer/src/utils/cadre/classPackageImport.js 均未比对当前班级。

【期望结果】
1. 导出：用设备私钥（首次导出时生成，存 userData，权限 0600）对 canonical(manifest) 签名，写入 manifest.signature = { alg:'ed25519', publicKey, value, deviceId }。
2. 导入：验签失败 → 阻断并给出可读原因（被修改 / 公钥不匹配 / 该设备已重装）。
3. 导入：manifest.classId 与当前班级不一致 → 阻断式警告 + 二次确认（记录到导入报告）。
4. 导入预览展示：导出人、设备、导出时间、班级、签名状态。

【修改位置】
- src/main/cadre/classPackage.js（canonical 序列化、验签函数，保持纯函数）
- src/main/cadre/classPackageIpc.js（导出签名、导入验签）
- src/main/cadre/（新增 deviceSigningKey.js：生成/读取/备份设备签名密钥）
- src/renderer/src/components/import/ClassPackageImportDialog.vue（展示与二次确认）
- src/renderer/src/utils/cadre/classPackageImport.js（把签名/班级结论写进计划与导入报告）
- 测试：tests/classPackage.test.js、tests/classPackageIpc.test.js、tests/classPackageImport.test.js

【约束】
- 不得把私钥写入包、日志或诊断包。
- 保持向后兼容：无 signature 的旧包按"未签名"处理（黄条提示，不阻断），并在报告中标注。
- 不得改变 ZIP 内部路径白名单与附件寻址规则。

【验收检查】
- 单测：签名/验签往返；篡改任意字节后验签失败；旧包未签名可导入但标记。
- 集成：导出→导入全链路；跨班导入触发二次确认。
- 手工：按 M-2 验收标准执行。
```

---

### M-3 冲突处理会在记录里写入"姓名、电话"这种怪字段

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：两台电脑同时改了同一条记录的两个字段。处理完冲突后，这条记录里多了一个叫"姓名、电话"的字段，值还是空的；真正该改的两个字段反而没变。
- **影响对象**：发生过多人冲突的记录；导出给辅导员时会把怪字段一起带过去。
- **修复目标**：多字段冲突逐个字段处理，记录里不出现任何非业务字段。
- **处理方式**：冲突里保存"字段列表"而不是拼成一串；处理时按列表逐个改。
- **验收标准**：
  1. 制造"同一条记录两个字段都被两端修改"；
  2. 协作页显示"2 个字段有出入"；
  3. 选择"保留对方"后，两个字段都变成对方的值；
  4. 打开该记录详情，没有任何名字奇怪的字段；
  5. 再次导出交接包，包里也看不到怪字段。
- **注意事项**：删除类冲突（一方删、一方改）不走这条路径，见 M-4。
- **给代码助手的提示词**：

```text
【任务】修复冲突裁定写入伪字段。

【现象与根因】
- src/renderer/src/apps/cadre/cadreSync.js 的 detectLocalConflicts 把多个冲突字段写成 field: conflictFields.join('、')；src/renderer/src/apps/cadre/CadreCollab.vue 的 resolveConflict 用 { [conflict.field]: conflict.remote[conflict.field] } 构造 patch，于是写入名为"name、phone"的键。

【期望结果】
1. 冲突结构改为 fields: string[]（保留 field 字符串用于展示/兼容）。
2. 裁定"保留对方"时按 fields 逐个取远端值构造 patch。
3. 历史数据兼容：读到只有 field 字符串的旧冲突时，按 '、' 拆分并过滤掉非业务键。
4. 不产生任何非业务字段（meta 键白名单继续生效）。

【修改位置】
- src/renderer/src/apps/cadre/cadreSync.js（conflict 结构、buildConflictResolution）
- src/renderer/src/apps/cadre/CadreCollab.vue（resolveConflict）
- src/renderer/src/apps/cadre/CollabConflictLedger.vue（展示多字段）
- src/main/cadre/syncStore.js（enqueueConflict 支持 fields 数组，去重键同步调整）
- 测试：tests/cadreSync.test.js、tests/syncStore.test.js

【约束】
- 不得修改业务记录已有字段；patch 必须经过 mutation。
- 兼容旧冲突记录，不得因结构变化导致历史冲突丢失。

【验收检查】
- 单测：多字段冲突 → patch 含两个正确字段；旧格式拆分正确。
- 手工：按 M-3 验收标准执行，检查记录 JSON 无怪键。
```

---

### M-4 "保留对方"处理删除冲突时，其实什么都没发生

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：A 删了一条记录，B 同时改了这条记录。B 点"保留对方"，界面提示成功，但记录还在，A 那边的删除也没生效。
- **影响对象**：发生过删除冲突的班级；"该删的没删"会一直留在数据里。
- **修复目标**：删除类冲突必须有明确结果——要么删、要么留，并且对方能知道结果。
- **处理方式**：删除冲突单独提供两个动作："接受删除（进回收站，可恢复）"和"保留并告知对方"；两个动作都要留痕。
- **验收标准**：
  1. A 删除某条考勤，B 同时修改同一条；
  2. 协作页出现"删除与修改冲突"；
  3. B 选"接受删除"→ B 上该记录进入回收站，可从回收站恢复；
  4. B 选"保留"→ A 下次同步收到一条"删除被对方否决"的提示，记录恢复；
  5. 两种选择都能在日志里查到操作人。
- **注意事项**：删除必须走软删除（回收站），不能直接真删。
- **给代码助手的提示词**：

```text
【任务】修复删除类冲突裁定不生效。

【现象与根因】
- src/renderer/src/apps/cadre/cadreSync.js 删除冲突写入 field:'（本地有未同步改动）' 且没有 record；src/renderer/src/apps/cadre/CadreCollab.vue resolveConflict 只在 conflict.remote && conflict.field 时做 update patch，导致"保留对方"既不删也不改，仅把冲突标记 resolved。

【期望结果】
1. 删除冲突区分类型：kind: 'delete-vs-update'，携带 localRecord 与 remoteDeleteAt。
2. 裁定"接受删除" → mutation.deleteRecord（进回收站）。
3. 裁定"保留" → mutation.updateRecord 恢复/保留，并生成一条"删除被否决"提示记录。
4. 两种裁定都写审计（reason='冲突裁定：接受删除/拒绝删除'）。

【修改位置】
- src/renderer/src/apps/cadre/cadreSync.js（冲突结构）
- src/renderer/src/apps/cadre/CadreCollab.vue（resolveConflict 增加 delete 分支）
- src/renderer/src/apps/cadre/CollabConflictLedger.vue（按 kind 显示不同按钮）
- src/renderer/src/stores/mutation.js（复用 deleteRecord/restoreRecord，不新增写入路径）

【约束】
- 必须软删除，可从回收站恢复。
- 不得在冲突处理里直接操作数组。
- 不得让"已 resolved"但未落地的状态存在（裁定成功才关闭冲突）。

【验收检查】
- 单测：delete-vs-update 两种裁定各自产生正确的 mutation 调用与审计。
- 集成：双设备制造删除冲突，断言最终状态。
- 手工：按 M-4 验收标准执行。
```

---

### M-5 新电脑加入后是空的，历史数据一条都没有

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：新班委的电脑加入班级后，学生档案是空的。等了一周，也只有这一周新改的几条，以前的数据全没有。
- **影响对象**：中途加入的班委；学期中换电脑的情况。
- **修复目标**：新设备加入后能拿到完整历史（或明确要求先导入本班交接包作为底座）。
- **处理方式**：加入时提供"同步全部历史数据"选项，分页传输并显示进度；或者明确提示"请先导入班委导出的本班交接包，再加入"。不能出现"加入成功但空库"。
- **验收标准**：
  1. 主节点有 50 名学生、200 条考勤；
  2. 新设备加入，选择"同步全部数据"；
  3. 进度条走完，学生 50、考勤 200，抽查 3 条内容一致；
  4. 中途断网再恢复，能接着传，不从头再来；
  5. 加入完成后状态显示"已是最新"。
- **注意事项**：全量传输要限速、要能中断续传，不能把主节点卡死；大附件建议单独提醒"稍后同步"。
- **给代码助手的提示词**：

```text
【任务】为新增设备提供全量基线（bootstrap），避免"加入后空库"。

【现象与根因】
- 现有同步只有增量：src/renderer/src/apps/cadre/cadreSyncCycle.js 仅 pull 增量；src/main/cadre/syncStore.js 的 operationsSincePage 只读操作日志，且日志受 prune 上限约束，主节点的历史数据从未整体进入日志。

【期望结果】
1. 新增 /snapshot 通道（分页）：按 collection 导出快照（含 revision），支持 cursor + limit + maxBytes，断点续传。
2. 新增 /snapshot/status 返回 { total, done, collections } 供进度展示。
3. 客户端加入流程：检测本地为空 → 提示"正在拉取全部历史（约 N 条）" → 分页应用（走 mutation.applyBatch，operationId 用 snap:<collection>:<id>:<revision> 保证幂等）。
4. 断网可续传；已完成的分页不重复拉取（本地记录 cursor）。
5. 基线完成后自动切回增量同步。

【修改位置】
- src/main/cadre/syncServer.js（/snapshot 路由、分页）
- src/main/cadre/syncRuntime.js（暴露 snapshot 依赖；复用 attachments 注入模式）
- src/renderer/src/apps/cadre/cadreSyncCycle.js（基线阶段）
- 新增：src/renderer/src/apps/cadre/syncBootstrap.js（分页、进度、续传、幂等 operationId）
- src/main/cadre/syncStore.js（记录 snapshot cursor）
- UI：src/renderer/src/apps/cadre/CadreCollab.vue（进度条与"稍后继续"）

【约束】
- 必须走 mutation.applyBatch，禁止直接赋值数组。
- 分页大小可配（建议 200 条 / 512KB），必须限流，避免主节点阻塞。
- 幂等：重复拉同一页不得产生重复记录或重复审计。
- 不得把基线做成"整库快照覆盖"（AGENTS.md §7）：只允许"缺失则创建、相同则跳过"。

【验收检查】
- 单测：分页边界、断点续传、幂等重放。
- 集成：主节点 500 条记录 → 新设备基线 → 条数与抽查字段一致。
- 手工：按 M-5 验收标准执行（含中途断网）。
```

---

### M-6 同一个交接包再导一次，提示成功但什么都没变

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：班委补录了几条，把**同一个**包又发了一次；辅导员导入后提示成功，但补录的内容没进来。
- **影响对象**：辅导员（以为已更新）；班委（以为已上交）。
- **修复目标**：预览里能分清"因为重复而跳过"和"因为没有变化而跳过"；该更新的必须更新。
- **处理方式**：判断"是不是同一次导入"不能只看包序号，要看内容是否变化；预览里分开计数。
- **验收标准**：
  1. 导入一次包，记下条数；
  2. 班委改一条记录后，用**同一个文件**再导一次（模拟补发）；
  3. 预览显示"更新 1 条"，确认后该字段真的变了；
  4. 什么都没改时再导一次：预览显示"0 新增 0 更新，N 条无变化"。
- **注意事项**：不能为了"能重复导入"而让同一批数据被应用两次（幂等仍然要保证）。
- **给代码助手的提示词**：

```text
【任务】修复班级包二次导入被误判重复而静默跳过。

【现象与根因】
- src/renderer/src/utils/cadre/classPackageImport.js 的 operationId = `pkg:${packageId}:${collection}:${id}:${existing?'u':'c'}`，只由包号与记录 id 决定，不含内容指纹；mutation.execute 命中同 operationId 即返回 duplicate，导致同包二次导入的更新被丢弃，且预览计数与实际不符。

【期望结果】
1. operationId 纳入内容指纹：`pkg:${packageId}:${collection}:${id}:${action}:${sha256(canonical(patch|record))}`。
2. 预览区分三类：新增 / 更新 / 无变化（内容相同） / 重复（同内容已导入过），分别计数并展示。
3. 重复导入同一内容仍然只生效一次（幂等不变）。

【修改位置】
- src/renderer/src/utils/cadre/classPackageImport.js
- src/renderer/src/components/import/ClassPackageImportDialog.vue（预览文案与计数）
- 测试：tests/classPackageImport.test.js

【约束】
- 必须保持幂等：同内容重复导入不得产生第二次写入或第二条审计。
- canonical 序列化要稳定（键排序），不得依赖对象属性顺序。
- 不改变 existing 记录按学号/姓名去重的规则。

【验收检查】
- 单测：同包同内容二次导入 → 0 变更；同包改一条 → 该条更新；计数分类正确。
- 手工：按 M-6 验收标准执行。
```

---

### M-7 重装或恢复旧备份后，旧操作会被再执行一遍

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：某台电脑重装系统、或从一个月前的备份恢复后，对端把以前的改动又推过来一次，导致同一条记录被改了两遍（审计里出现两条一样的记录）。
- **影响对象**：重装/恢复备份的设备及其对端。
- **修复目标**：同一次修改无论被送来多少次，只生效一次。
- **处理方式**：记住"最近处理过哪些操作编号"，即使主流程记录被清理也能识别重复；或者把"最后处理过的编号"写进记录本身。
- **验收标准**：
  1. 制造一条旧操作，重复发送 10 次；
  2. 数据只变一次；
  3. 审计里只有一条对应记录；
  4. 正常的"两次真实修改"仍然产生两条记录（不能误杀）。
- **注意事项**：不能把所有历史操作永久保存（会无限增长），要用滚动窗口或记录级标记。
- **给代码助手的提示词**：

```text
【任务】加强幂等：避免 change-log 裁剪后旧操作被重复应用。

【现象与根因】
- src/renderer/src/stores/mutation.js 的 execute() 仅通过 syncState().changes 判断 operationId 是否见过；pruneSyncState 会按 30 天 / 每记录 30 条裁剪，超窗后同一 operationId 会被当作新操作再次执行。

【期望结果】
1. 增加滚动幂等窗口：最近 N 个已应用 operationId（建议 20000，持久化，环形/分片存储），与 change-log 独立。
2. 记录级兜底：应用后在记录上写 lastOperationId（仅内部字段，不进导出与 UI）。
3. 两层任一命中即判 duplicate。

【修改位置】
- src/renderer/src/stores/mutation.js（execute 幂等判断、pruneSyncState 同步维护窗口）
- src/renderer/src/stores/appStore.js（若需独立持久化键，沿用现有 persistence 机制，不新开存储）
- 导出/同步白名单需排除 lastOperationId（检查 src/renderer/src/utils/dataSheets.js 与 classPackage 的字段过滤）
- 测试：tests/mutation.property.test.js、tests/mutationSyncPrune.test.js

【约束】
- 不得把窗口写进用户可见日志。
- 记录上的 lastOperationId 不得进入班级包、导出 Excel、AI 查询结果。
- 存储增长必须有上限。

【验收检查】
- 单测：裁剪后重放旧 operationId → duplicate；两次真实修改 → 两条记录。
- 手工：模拟重装（清空 changes 保留数据）后重放，数据不变。
```

---

### M-8 把设备踢出去之后，它还能连别的电脑；通行证永不过期

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：班长在协作页撤销了某台电脑，但这台电脑自己毫无提示，仍然能正常打开数据；如果它之前和别的班委电脑配对过，还能继续连过去。配对时发的"通行证"也没有有效期限制。
- **影响对象**：离任班委、丢失/转手的电脑。
- **修复目标**：撤销即失效；被撤销的设备下次同步被拒并看到明确提示；通行证有有效期。
- **处理方式**：给通行证加有效期（如 30 天，使用中自动续期）；撤销时向该设备推送一条"你已被移出班级"的通知，并把本地对班级的连接清掉。
- **验收标准**：
  1. 主节点撤销 B；
  2. B 在 1 分钟内收到提示"你已被移出班级，请联系班长重新加入"，同步停止；
  3. B 再点同步：明确提示"设备已被撤销"，而不是"连接失败"；
  4. B 无法再访问主节点数据；
  5. 重新加入需要新的加入码。
- **注意事项**：撤销不能删除 B 上已有的本机数据（那是学生的东西），只切断连接并明确告知。
- **给代码助手的提示词**：

```text
【任务】让设备撤销可感知、会话可过期。

【现象与根因】
- src/main/cadre/syncStore.js revokeSession 只写 revokedAt；src/main/cadre/syncAuth.js 无过期时间；src/main/cadre/syncIpc.js cadre-sync:revoke 不通知对端。被撤销端只能看到下一次请求的 401，且不会被主动告知。

【期望结果】
1. Session 增加 expiresAt（默认 30 天）与 lastSeenAt；/pull /push 命中过期返回 401 + code='SESSION_EXPIRED'，客户端自动走"重新配对"引导。
2. 撤销后，被撤销端在任意一次请求中收到 403 + code='DEVICE_REVOKED'；渲染层据此清空 hub 会话、停止后台同步并展示"已被移出班级"。
3. 撤销动作不动本地业务数据，只清连接。
4. 主节点协作页展示每台设备的 lastSeenAt 与状态（在线/离线/已撤销）。

【修改位置】
- src/main/cadre/syncStore.js（session 字段、迁移）
- src/main/cadre/syncAuth.js（过期与撤销原因码）
- src/main/cadre/syncServer.js（错误码透出）
- src/main/cadre/syncIpc.js（revoke 返回影响范围）
- src/main/cadre/syncClient.js（识别 code 并回传）
- src/renderer/src/apps/cadre/cadreBackgroundSync.js、syncStatusSignal.js（收到 DEVICE_REVOKED 后停止并提示）
- src/renderer/src/apps/cadre/CadreCollab.vue（设备状态展示）

【约束】
- 不得删除或清空被撤销设备的业务数据。
- 错误码要稳定（用于 UI 判断），文案可改。
- 会话过期不能影响正在进行的同步（续期在请求头或响应中完成）。

【验收检查】
- 单测：过期拒登、撤销拒登、原因码正确。
- 集成：撤销后客户端收到明确 code 并停止重试。
- 手工：按 M-8 验收标准执行。
```

---

### M-9 同步时完全相信对方自报的"我是谁、我发到第几条"

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：正常使用不会遇到；但一旦某台电脑的软件出 bug 或被人改动，它可以冒充别的设备发数据，或者报一个很大的"第几条"，让其他电脑以为"已经收到过了"，从而漏掉真实数据。
- **影响对象**：全班数据完整性；排查问题时会被误导。
- **修复目标**：以"已经验过的身份"为准，不信对方自报；序号必须严格递增且在合理范围。
- **处理方式**：服务端收到数据后，把"这条是谁发的"强制改成已验证的设备；序号超过合理范围或倒退的，整条拒收并记录原因。
- **验收标准**：
  1. 构造一条冒充 B 设备的推送，服务端拒绝或改写为真实来源；
  2. 构造一个超大序号，服务端拒绝并记录；
  3. 正常同步不受影响；
  4. 协作页/诊断里能看到"拒绝的异常请求"计数。
- **注意事项**：不要因为加严校验把老版本客户端全部拒绝——老版本走兼容分支但要打标记。
- **给代码助手的提示词**：

```text
【任务】服务端强校验入站操作的来源身份与序号。

【现象与根因】
- src/main/cadre/syncServer.js 的 /push 把 body.operations 原样交给 applyOperations；src/main/cadre/syncRuntime.js applyAndAck 依据 op.sequence 推进游标；src/main/cadre/syncStore.js appendOperations 以 op.deviceId 归档。三者都信任对端自报值。

【期望结果】
1. ops[].deviceId 一律覆盖为已认证的 body.deviceId（或直接拒绝不一致的请求，二选一并说明理由）。
2. ops[].sequence 校验：必须 > 该设备已见最大值，且 <= 已见最大值 + 10000（防跳变）；不合法整条拒收，返回 code='INVALID_SEQUENCE'。
3. 统计并记录 rejected 请求（数量、原因、设备），进入诊断事件。
4. 兼容：无法判定时按 legacy 处理并打标，不静默放行。

【修改位置】
- src/main/cadre/syncServer.js（/push 入参校验）
- src/main/cadre/syncRuntime.js（applyAndAck 规范化 deviceId/sequence）
- src/main/cadre/syncStore.js（记录每设备 maxSequenceSeen）
- src/main/cadre/syncIpc.js（诊断暴露 rejected 计数）
- 测试：tests/syncRuntime.test.js、tests/syncServer.test.js、tests/syncLanE2E.test.js

【约束】
- 不得改变正常客户端的 wire 格式。
- 拒绝必须给出稳定 code，便于客户端提示与统计。
- 不得把整批都拒掉：只拒异常条目，其余照常（与 S-3 的逐条语义一致）。

【验收检查】
- 单测：冒充 deviceId、跳变 sequence、倒退 sequence 三种输入。
- 集成：正常双设备同步不受影响。
```

---

### M-10 导出交接包时，很多模块根本导不出去

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：班委想交"党团发展""主题班会""工作任务""安全事件"，发现导出页只有 9 个模块可选；有些模块即使选了，导出的也是空的。另外，如果班委端填的班级名和辅导员端不一致（比如多了个空格），导出的学生是 0 条。
- **影响对象**：需要完整交接的班级；辅导员（收到的数据不全）。
- **修复目标**：协议允许交接的模块都能选、都能导出；班级匹配用编号而不是名字；没有学生归属的班级级记录也有明确归属规则。
- **处理方式**：导出页的模块列表与后台白名单对齐；按班级编号筛选；对班会、任务这类"不挂在某个学生身上"的记录，按"本班"归属导出，并在预览里标注。
- **验收标准**：
  1. 导出页可选模块数量 = 后台允许清单（30 个）；
  2. 每个模块都能导出成功，不报"没有对应数据"；
  3. 导出预览里能看到"班级级记录 N 条（班会、任务等）"；
  4. 班级名前后有空格时，学生仍然能导出；
  5. 辅导员导入后，班会/任务能在对应页面看到。
- **注意事项**：模块变多后包会变大，需要保留 200MB 上限提示与附件缺失提示。
- **给代码助手的提示词**：

```text
【任务】修复班级交接包导出覆盖面不足与班级匹配方式错误。

【现象与根因】
- src/renderer/src/apps/cadre/CadreExportCenter.vue 的 MODULES 只有 9 个，而 src/main/cadre/classPackage.js 的 ALLOWED_MODULES 允许 30 个；
- 同文件 filterRecords 用 `s.class === workspace.name` 匹配学生（按班级名，且未 trim），其他模块用 record.studentId ∈ 本班学生集合，导致无 studentId 的班级级记录（meeting/tasks 等）被丢弃。

【期望目标】
1. 导出模块列表由 ALLOWED_MODULES 单一来源驱动（或新增共享常量，禁止两处各写一份）。
2. 学生按 classId/规范化班级名匹配（trim + 全半角/空格归一），不再裸比较字符串。
3. 班级级记录（无 studentId 的 meeting/tasks/safety 等）纳入导出，manifest 标注 scope:'class'。
4. 预览展示：模块清单、条数、班级级记录条数、附件数、缺失附件数。

【修改位置】
- src/renderer/src/apps/cadre/CadreExportCenter.vue
- src/main/cadre/classPackage.js（如需扩展 manifest 字段，保持向后兼容；旧包无 scope 时按 student 处理）
- src/renderer/src/utils/dataSheets.js（若需要"哪些集合是班级级"的元数据，统一放这里，不要在页面里硬编码）
- 测试：tests/classPackage.test.js、tests/classPackageIpc.test.js、tests/classPackageImport.test.js

【约束】
- 不得放宽 ZIP 路径白名单与模块白名单。
- 不得把 settings/logs/草稿/回收站放进交接包。
- manifest 变更必须保证旧版本仍能导入（字段可选）。

【验收检查】
- 单测：30 模块全部可构建；无 studentId 记录被纳入；班级名带空格仍匹配。
- 手工：导出→导入全链路，核对条数。
```

---

### M-11 谈话、预警、困难、处分这些敏感内容，在包里是明文

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：导出的交接包里只有"心理摸排"设置了口令加密。谈话记录、学业预警、家庭困难、处分、家长联系方式都是明文，用记事本打开就能看到。
- **影响对象**：学生隐私；辅导员（一旦文件外泄要担责）。
- **修复目标**：所有含个人敏感信息的模块统一加密；没有口令打不开。
- **处理方式**：把敏感模块清单统一维护（心理、谈话、预警、困难、处分、家长联系），导出时只要包含其中任意一个，就要求设置口令并整包加密；导入时统一要求输入口令。
- **验收标准**：
  1. 导出一个包含"谈心谈话"的包；
  2. 用记事本/解压工具打开，搜不到"谈话内容""家庭困难"等字样；
  3. 导入时必须输入口令，输错无法导入；
  4. 只导出学生名单时，不强制设口令（避免日常操作变重）。
- **注意事项**：口令丢失无法找回，导出界面必须二次确认"请务必记住口令"。
- **给代码助手的提示词**：

```text
【任务】扩大交接包敏感模块的加密范围。

【现象与根因】
- src/renderer/src/apps/cadre/CadreExportCenter.vue 的 SENSITIVE_MODULES 只有 ['psych']；src/renderer/src/components/import/ClassPackageImportDialog.vue 依赖 manifest.sensitiveModules 决定是否要求口令。

【期望结果】
1. 敏感模块清单集中定义（建议 src/shared/ 或 utils/constants），至少包含：psych、talks、warnhelp、finance、discipline、pcontact。
2. 导出包含任一敏感模块 → 必须设置口令，且整包相关模块加密；manifest.sensitiveModules 记录实际加密模块。
3. 导入时按 manifest.sensitiveModules 统一要求口令；口令错误给出可读提示（不区分"口令错"与"包损坏"以外的细节）。
4. 不含敏感模块时保持现状（不强制口令）。

【修改位置】
- src/renderer/src/apps/cadre/CadreExportCenter.vue
- src/renderer/src/components/import/ClassPackageImportDialog.vue
- 敏感清单：优先 src/shared/（若已有 constants 目录则复用）
- src/renderer/src/utils/crypto.js（如需支持多模块共用一次派生密钥，避免每个模块都 scrypt）
- 测试：tests/classPackage.test.js、tests/crypto.test.js、tests/classPackageImport.test.js

【约束】
- 不得把口令写入包、日志或诊断包。
- 加密格式必须与现有 decryptBackup 兼容（旧包仍可导入）。
- 不得因为加密改变 SHA256SUMS 的校验语义。

【验收检查】
- 单测：含 talks 的包必须加密；口令错误不可解；不含敏感模块不加密。
- 手工：按 M-11 验收标准执行（记事本搜索）。
```

---

### M-12 包导入没有走和学生名单导入一样的检查

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：用 Excel 导入学生时，缺姓名、学号重复会被拦下；但用班级包导入时，同样的坏数据能直接进去。包里的附件也不进"操作日志"，出了问题查不到是谁加的文件。
- **影响对象**：辅导员端数据质量；审计可追溯性。
- **修复目标**：两条导入路径的校验标准一致；附件写入也留痕。
- **处理方式**：包导入在生成预览时就跑与学生导入相同的规范化与校验；附件落库改走统一写入通道，并记录到操作日志。
- **验收标准**：
  1. 构造一个缺姓名的学生放进包，导入预览显示"1 条将被跳过：缺少姓名"；
  2. 学号重复的记录被合并或标记，不产生重复学生；
  3. 导入后操作日志里出现"班级包导入"以及附件新增记录；
  4. 撤销导入能回到导入前状态。
- **注意事项**：校验变严后，老包可能被拦，需要给出"哪些记录、为什么"的清单，而不是一句"导入失败"。
- **给代码助手的提示词**：

```text
【任务】让班级包导入复用学生名单导入的规范化与校验，并让附件写入走统一通道。

【现象与根因】
- src/renderer/src/utils/cadre/classPackageImport.js 的 create 分支直接 `record: row`，未调用 DATA_SHEETS[collection].normalize/validate；附件通过 `local.push({...})` 直接写 store.attachments，绕过 mutation，因此没有审计与同步流水。

【期望结果】
1. 预览阶段对每条记录执行 DATA_SHEETS[collection].normalize（存在时）与 validate（存在时），不合法记录进入 skipped 并给出原因。
2. 导入结果返回 skippedDetails:[{collection, id, reason}]，预览可展开查看。
3. 附件元数据通过 mutation.applyBatch（collection:'attachments'）写入，operationId 稳定（att-pkg-<sha>-<ownerType>-<ownerId>）。
4. 导入动作产生一条可读的批次日志（复用 batchJournal）。

【修改位置】
- src/renderer/src/utils/cadre/classPackageImport.js
- src/renderer/src/components/import/ClassPackageImportDialog.vue（展示 skippedDetails）
- src/renderer/src/utils/dataSheets.js（仅复用，不复制规则）
- 参考：src/renderer/src/utils/importRows.js（现有 Excel 导入的规范化流程）
- 测试：tests/classPackageImport.test.js、tests/importRows.test.js

【约束】
- 不得复制第二套字段映射；必须复用 DATA_SHEETS。
- 附件写入必须经过 mutation，禁止直接 push。
- 校验失败不得导致整批回滚（与 S-3 的逐条语义一致）。

【验收检查】
- 单测：缺姓名/重复学号/未知字段三种情况；附件写入产生审计。
- 手工：按 M-12 验收标准执行。
```

---

### M-13 包导入之后既不能一键撤销，也没有留下导入报告

**严重度**：中等 · **建议批次**：第二批

- **问题现象**：辅导员导错了包，只能整机恢复备份，把当天其他工作也一起丢掉。导入完成后也没有一份"这次导了什么、改了多少条"的记录可以给领导看。
- **影响对象**：辅导员；需要留痕的交接流程。
- **修复目标**：导入可整批撤销；导入结果有持久化报告可查、可导出。
- **处理方式**：导入时记录这一批的所有操作编号；日志页提供"撤销本次导入"；同时生成一份导入报告（来源、班级、模块、新增/更新/跳过、附件、异常），可在日志页查看与导出。
- **验收标准**：
  1. 导入一个包（新增 3 条、更新 2 条）；
  2. 日志页出现"班级包导入：新增 3、更新 2、跳过 0"，有"撤销本次导入"按钮；
  3. 点击撤销 → 新增的 3 条消失、更新的 2 条恢复原值；
  4. 报告可以导出成文件，内容与预览一致；
  5. 撤销本身也留一条日志。
- **注意事项**：撤销只回滚这一批，不能影响导入后用户手工做的其他修改（冲突时提示"部分记录已被后续修改，无法自动回滚"）。
- **给代码助手的提示词**：

```text
【任务】为班级包导入增加整批撤销与持久化导入报告。

【现象与根因】
- src/renderer/src/utils/cadre/classPackageImport.js 的 applyClassPackageImport 使用 notifyAudit:false，只写 batchJournal，没有可供撤销的 undo 标记；src/renderer/src/components/import/ClassPackageImportDialog.vue 只有一次性恢复点（整机备份）。

【期望结果】
1. 复用现有撤销机制：参考 src/renderer/src/components/import/ImportDialog.vue 与 src/renderer/src/stores/actions.js 的 undoImport，为班级包批次写入 undoImport 所需数据（addedIds / updated before 快照）。
2. 日志页（src/renderer/src/views/Logs.vue）显示该批次并可一键撤销；撤销生成新的审计记录。
3. 生成导入报告（JSON + 可读文本），持久化到 store（建议 settings 或独立集合，需说明选择理由），包含：packageId、来源设备/导出人、班级、时间、各模块新增/更新/跳过、附件数、skippedDetails、签名状态。
4. 报告可导出（复用现有导出通道）。
5. 撤销时检测"记录已被后续修改"，冲突则只回滚可回滚部分并列出未回滚项。

【修改位置】
- src/renderer/src/utils/cadre/classPackageImport.js
- src/renderer/src/components/import/ClassPackageImportDialog.vue
- src/renderer/src/views/Logs.vue（撤销入口与报告查看）
- src/renderer/src/stores/actions.js（复用/扩展 undoImport，不新写一套回滚）
- 测试：tests/classPackageImport.test.js、tests/importUndo.test.js、tests/logsPanel.test.js

【约束】
- 不得直接操作数组；回滚走 mutation。
- 不得影响导入后用户的其他修改（必须做冲突检测）。
- 报告不得包含敏感字段明文（沿用脱敏规则）。

【验收检查】
- 单测：导入→撤销→数据回到导入前；后续修改存在时只部分回滚并给出清单。
- 手工：按 M-13 验收标准执行，并导出报告检查内容。
```

---

## 五、轻微问题（P2：体验与可维护性，第三批）

> 这批不阻断使用，但会让人"查不出问题"或"越用越慢"。建议与前两批同版本收尾。

---

### L-1 同步配置文件损坏后，所有设备都要重新配对，且没有任何提示

**严重度**：轻微 · **建议批次**：第三批

- **问题现象**：电脑异常断电后，同步突然全部失败，协作页显示"设备未配对"，之前配好的设备清单也没了。
- **影响对象**：异常断电/强制关机的设备。
- **修复目标**：配置损坏时自动留一份坏文件，并明确提示"需要重新配对"，而不是静默清空。
- **处理方式**：读到坏文件先改名备份，再初始化；界面上给一次性提示。
- **验收标准**：人为把同步配置文件改坏 → 启动后协作页提示"同步配置损坏，已备份，请重新配对" → 备份文件存在 → 重新配对可恢复。
- **注意事项**：不要把坏文件直接删掉，技术支持需要它定位原因。
- **给代码助手的提示词**：

```text
【任务】syncStore 读取失败时保留现场并告知用户。

【现象与根因】src/main/cadre/syncStore.js 的 load() 在 JSON.parse 失败时直接 normalizeState(null)，会话/游标/冲突全部丢失且无提示。

【期望结果】读取失败 → 将原文件重命名为 cadre-sync.corrupt-<timestamp>.json → 记录诊断事件（level=error） → 通过 status 暴露 restoreHint，渲染层在协作页提示"同步配置损坏，已备份为 xxx，请重新配对"。

【修改位置】src/main/cadre/syncStore.js、src/main/cadre/syncRuntime.js（status 暴露）、src/renderer/src/apps/cadre/CadreCollab.vue。
【约束】不得删除坏文件；不得因此阻断应用启动；诊断日志不得包含 token。
【验收检查】单测：损坏文件 → 生成 .corrupt 备份 + 状态可读；手工：改坏文件后重启看提示。
```

---

### L-2 电脑时间不准时，会误报"主节点有新数据"或误报"已是最新"

**严重度**：轻微 · **建议批次**：第三批

- **问题现象**：某台电脑系统时间快/慢几分钟，协作页就一直显示"主节点有新数据 · 本机尚未同步"，怎么点都消不掉；或者反过来，明明落后却显示"已是最新"。
- **影响对象**：系统时间不准的电脑（常见于长期不联网的机器）。
- **修复目标**：判断"是否落后"不依赖两台电脑的时钟。
- **处理方式**：用"操作条数/序号"比较，而不是比较时间字符串；时间只用于展示。
- **验收标准**：把一台电脑时间调快 10 分钟 → 同步后状态显示"已是最新"（不再误报落后）→ 时间只作为"上次同步 15:30"这类展示。
- **注意事项**：历史记录里的时间戳不要改，避免审计失真。
- **给代码助手的提示词**：

```text
【任务】同步状态判定改为基于计数而非跨机时间比较。

【现象与根因】src/renderer/src/apps/cadre/syncStatusSignal.js 的 syncStatusKind 用 Date.parse(monitorHeadAt) > Date.parse(lastSuccessAt)+1500 判断 behind，跨机时钟偏差会误判。

【期望结果】引入 head.count / localAppliedCount 比较；时间仅用于文案展示；保持现有状态枚举不变，避免 UI 大改。

【修改位置】src/renderer/src/apps/cadre/syncStatusSignal.js、src/main/cadre/syncStore.js（getHead 已有 count）、src/renderer/src/apps/cadre/cadreSyncCycle.js（completeSync 传 count）。
【约束】不得修改已存时间戳；不得新增第二套状态来源。
【验收检查】单测：时钟快/慢 10 分钟两种情况下状态判定正确。
```

---

### L-3 后台同步时正好关窗口，这次推送会失败

**严重度**：轻微 · **建议批次**：第三批

- **问题现象**：偶发"同步没完成"，重开就好；多发生在关闭/最小化窗口、或正在切页面的时候。
- **影响对象**：偶发；不影响数据正确性。
- **修复目标**：一次失败不产生"坏状态"，下一轮自动恢复；用户不需要理解原因。
- **处理方式**：接收端暂时无法处理时，回一个"请稍后重试"的明确信号，让发送端下一轮再来，而不是当成永久失败。
- **验收标准**：同步过程中强制关闭窗口 → 重开后 1 分钟内自动同步成功 → 不出现死信、不出现"待确认"堆积。
- **注意事项**：不要靠延长超时解决，要能"重来"。
- **给代码助手的提示词**：

```text
【任务】渲染层未就绪时给对端可重试信号。

【现象与根因】src/main/cadre/syncIpc.js 的 applyViaRenderer 在窗口不存在/15s 超时时 reject，syncServer.routeRequest 统一返回 400，发送端视为失败并立即重试一次，之后整轮失败。

【期望结果】超时/无窗口 → 返回 503 + code='RENDERER_NOT_READY' + retryAfterMs；发送端识别该 code 时不标记失败、不写死信，直接结束本轮，下一轮重试。

【修改位置】src/main/cadre/syncIpc.js（错误码）、src/main/cadre/syncRuntime.js（透出）、src/main/cadre/syncServer.js（状态码）、src/renderer/src/apps/cadre/cadreSyncCycle.js（识别 code）。
【约束】不得把 503 当成成功；不得无限快速重试（沿用 60s 周期）。
【验收检查】单测：模拟窗口销毁 → 返回 503/RENDERER_NOT_READY；集成：下一轮恢复成功。
```

---

### L-4 一次推送太多条会让对端超时，整批白推

**严重度**：轻微 · **建议批次**：第三批

- **问题现象**：积压很多改动后（比如断网一天），同步特别容易失败，重试几次才能成功。
- **影响对象**：长时间离线后首次同步的设备。
- **修复目标**：大批量自动分页，单片失败不影响整体。
- **处理方式**：服务端限制单次条数，超出就让对方分页再来；客户端按页推送并逐页确认。
- **验收标准**：积压 2000 条改动 → 同步一次成功（自动分多页）→ 进度可见 → 中途失败可从已确认的位置继续。
- **注意事项**：分页后仍要保证顺序（同一记录的多次修改不能乱序）。
- **给代码助手的提示词**：

```text
【任务】/push 增加条数与字节上限，超限要求分页。

【现象与根因】src/main/cadre/syncServer.js 的 /push 不限制 operations 数量（仅 readJsonBody 20MB）；渲染层 applyViaRenderer 15s 超时会把整批判失败。

【期望结果】服务端限制 500 条/批，超出返回 413 + code='PAGE_REQUIRED' + maxOperations；客户端 CadreSyncCycle 按 200 条分页推送，逐页等待 ack 后再推下一页；单页失败可从此页重试。

【修改位置】src/main/cadre/syncServer.js、src/renderer/src/apps/cadre/cadreSyncCycle.js。
【约束】同一记录的多次操作必须保持原顺序；分页不得改变 operationId。
【验收检查】单测：501 条 → PAGE_REQUIRED；集成：2000 条分页推送全部 ack。
```

---

### L-5 同步配置每次改动都整份重写，数据多了会拖慢电脑

**严重度**：轻微 · **建议批次**：第三批

- **问题现象**：用了一学期后，每次同步电脑都会卡一下；任务管理器里能看到磁盘在狂写。
- **影响对象**：长期使用、记录很多的班级。
- **修复目标**：写盘次数与数据量解耦，界面不卡。
- **处理方式**：合并短时间内的多次写盘；操作日志分段存放，不再每次重写整个文件。
- **验收标准**：连续操作 100 次（改 100 条学生）→ 写盘次数明显下降（可看诊断日志）→ 同步不卡顿 → 断电后数据不丢。
- **注意事项**：合并写盘必须保证"要么全写成功、要么保持旧文件"，不能出现半截文件。
- **给代码助手的提示词**：

```text
【任务】降低 syncStore 写盘放大。

【现象与根因】src/main/cadre/syncStore.js 的 save() 在每次 appendOperations/advanceCursor/enqueueConflict 时都 JSON.stringify 全量 state 并原子写，O(n) 每次。

【期望结果】1) 写盘防抖 200ms 合并；2) operations 分段（如按 500 条一个 segment 文件），prune 只重写受影响 segment；3) 保持原子写与启动可恢复。

【修改位置】src/main/cadre/syncStore.js、src/main/atomicWrite.js（如需追加写）。
【约束】崩溃后不得出现半截 JSON；不得改变对外 API 与文件语义（迁移需兼容旧单文件格式）。
【验收检查】单测：合并写盘次数、断电模拟（写入中途抛错）后旧文件可读；手工：批量操作观察卡顿。
```

---

### L-6 已配对设备可以替换同编号附件的内容

**严重度**：轻微 · **建议批次**：第三批

- **问题现象**：正常不会发生；但理论上，一台设备可以发一个"编号相同、内容不同"的附件，把别人电脑上的材料换掉。
- **影响对象**：材料附件可信度。
- **修复目标**：同一附件编号只对应同一份内容。
- **处理方式**：写入前校验编号与内容是否匹配，不匹配就拒收并记录。
- **验收标准**：构造"同编号不同内容"的上传 → 被拒 → 原附件仍可正常打开 → 诊断里有拒绝记录。
- **注意事项**：正常的"同内容不同编号"应当允许（去重）。
- **给代码助手的提示词**：

```text
【任务】附件引用写入时校验 fileId 与 sha256 的一致性。

【现象与根因】src/main/cadre/blobStore.js 的 addReference 以 fileId 为键直接覆盖，未校验已存在 fileId 的 sha256 是否一致。

【期望结果】若 state.refs[fileId] 已存在且 sha256 不同 → 返回 {ok:false, reason:'FILE_ID_CONFLICT'} 并记录事件；相同则按去重返回。

【修改位置】src/main/cadre/blobStore.js、src/main/cadre/syncIpc.js（错误透出）。
【约束】不得影响同内容去重；不得删除已有 blob。
【验收检查】单测：同 id 不同内容拒绝；同 id 同内容去重；不同 id 同内容允许。
```

---

### L-7 写好的"能不能改"检查函数没有任何地方调用

**严重度**：轻微（但和 P1 权限强相关）· **建议批次**：第三批（与 P1-1 合并做）

- **问题现象**：代码里有一个"这台设备能不能写"的函数，但从来没被用过。所以"撤销设备""成员离任"对写权限没有任何影响。
- **影响对象**：权限模型；离任成员/丢失设备。
- **修复目标**：这个检查真正生效——离任成员的设备不能写入。
- **处理方式**：在"要写入"的入口统一调用它；不通过就拒绝并提示。
- **验收标准**：把某成员标记为离任 → 该设备再改数据 → 提示"你已不在班委名单中，无法修改"，数据不变。
- **注意事项**：读权限另说，不要一刀切把人也挡在外面看数据。
- **给代码助手的提示词**：

```text
【任务】让 cadreIdentity.canWrite 真正接入写入路径。

【现象与根因】src/renderer/src/apps/cadre/cadreIdentity.js 的 canWrite 全仓库无调用；mutation 写入不校验成员在任状态。

【期望结果】在 mutation 服务外层增加 guard（或 useCrud 统一入口）：班委端写入前校验 canWrite(currentDeviceId)，不通过返回 {ok:false, reason:'MEMBER_INACTIVE'}；管理员/主节点保留"移出成员"操作。

【修改位置】src/renderer/src/apps/cadre/cadreIdentity.js（补 currentDeviceId 解析）、src/renderer/src/stores/appStore.js（注入 guard）、src/renderer/src/stores/mutation.js（可选 guard 钩子）。
【约束】不得阻断只读浏览；不得影响辅导员端；guard 失败必须给出可读原因。
【验收检查】单测：离任成员写入被拒、在任成员正常；手工：标记离任后尝试编辑。
```

---

### L-8 绑定班级后没有"退出/换班"的出口，只能恢复出厂

**严重度**：轻微（但影响一届用完后的处置）· **建议批次**：第三批

- **问题现象**：班委换届、毕业、转专业，想换班发现没有入口，只能"恢复出厂设置"，而恢复出厂会把本机数据全清掉。
- **影响对象**：换届/毕业的班级；二手电脑转交。
- **修复目标**：提供"退出班级"：先导出交接包 → 列出将清理的数据 → 确认后清空并允许重新绑定。
- **验收标准**：协作页/设置页有"退出班级" → 点击后强制先导出或确认已备份 → 显示"将删除：学生 x 条、考勤 y 条…" → 确认后回到建工作区界面 → 可以创建/加入新班。
- **注意事项**：必须有二次确认与备份拦截；不能一键就把数据清了。
- **给代码助手的提示词**：

```text
【任务】补齐"退出班级/换班"流程。

【现象与根因】src/renderer/src/apps/cadre/cadreWorkspace.js 的 clearWorkspace 无调用方；AGENTS.md §5 要求退出前提示备份并说明清理范围。

【期望结果】1) 设置页与协作页提供"退出班级"；2) 强制路径：导出交接包（或勾选"我已另行备份"）→ 展示清理范围（各集合条数）→ 二次确认 → 清空本班数据与同步会话 → 回到建工作区；3) 全过程写审计。

【修改位置】src/renderer/src/apps/cadre/cadreWorkspace.js、src/renderer/src/apps/cadre/CadreCollab.vue、src/renderer/src/views/Settings.vue、src/main/userDataPurge.js（如有清理能力则复用）。
【约束】不得静默清空；不得删除授权/模型等与本班无关的数据；必须保留"导出后再退出"的默认路径。
【验收检查】单测：未备份时被拦截、确认后清理范围正确；手工：退出后能新建另一个班。
```

---

### L-9 加入码用的随机数不够"随机"

**严重度**：轻微 · **建议批次**：第三批

- **问题现象**：理论上加入码可被预测（概率很低，但属于安全习惯问题）。
- **影响对象**：配对安全性。
- **修复目标**：加入码用密码学安全随机数生成。
- **验收标准**：连续生成 1000 个加入码，分布均匀、无重复模式；配对逻辑不变。
- **注意事项**：仍然保留 5 次错误锁定。
- **给代码助手的提示词**：

```text
【任务】加入码改用密码学安全随机数。

【现象与根因】src/main/cadre/syncAuth.js 的 generatePairCode 默认 Math.random。

【期望结果】使用 crypto.randomInt(0, digits.length)，保留注入随机源以便测试；不改变位数与字符集（不含 0/1）。

【修改位置】src/main/cadre/syncAuth.js、tests/syncAuth.test.js。
【约束】保持可注入；不得改变码长与过期策略。
【验收检查】单测：注入随机源可复现；默认路径不抛错。
```

---

### L-10 有一个"看起来是核心协议"的文件其实生产不用，容易误导维护者

**严重度**：轻微 · **建议批次**：第三批

- **问题现象**：维护者以为改这个文件就能改冲突逻辑，实际线上跑的是另一份，改了没效果。
- **影响对象**：后续维护与交接。
- **修复目标**：让人一眼看出哪份是真正生效的。
- **验收标准**：文件头明确写"仅测试/内存兜底使用，生产路径见 xxx"；或在文档的架构图里标注。
- **注意事项**：不要直接删除（还有测试依赖），先标注再看是否合并。
- **给代码助手的提示词**：

```text
【任务】消除"协议核心"文件的误导性。

【现象与根因】src/main/cadre/syncProtocol.js 的 applyOperation 仅用于运行时内存兜底与单测，真实冲突/合并逻辑在 src/renderer/src/apps/cadre/cadreSync.js。

【期望结果】在文件头与导出注释中明确"非生产路径"，列出生产对应实现与测试；在 docs/architecture/ 下的同步说明中同步标注。

【修改位置】src/main/cadre/syncProtocol.js（注释）、docs/architecture/（如需补充说明）。
【约束】不得改变行为；不得删除仍被测试引用的导出。
【验收检查】文档一致性检查（npm run check:docs）通过。
```

---

### L-11 处理冲突时如果记录刚被别人改过，操作会失败且提示含糊

**严重度**：轻微 · **建议批次**：第三批

- **问题现象**：点"保留对方"，弹出"写入对方的值失败"，不知道为什么。
- **影响对象**：处理冲突的用户。
- **修复目标**：失败时告诉用户"这条记录刚被改过，请重新处理"，并自动刷新冲突内容。
- **验收标准**：制造"处理冲突时记录又被改"→ 提示可读 → 冲突仍在列表 → 重新处理后成功。
- **注意事项**：不要自动重试覆盖，避免二次丢数据。
- **给代码助手的提示词**：

```text
【任务】冲突裁定失败时给出可操作提示。

【现象与根因】src/renderer/src/apps/cadre/CadreCollab.vue 的 resolveConflict 用 expectedRevision: current.revision 调 updateRecord，失败时只弹 result.conflict.message。

【期望结果】识别 revision-mismatch → 提示"该记录已被修改，已为你刷新，请重新裁定" → 重新拉取冲突快照（保留冲突 open）→ 不关闭冲突。

【修改位置】src/renderer/src/apps/cadre/CadreCollab.vue（仅渲染层，无需改动主进程）。
【约束】不得自动覆盖；不得在失败时把冲突标记 resolved。
【验收检查】单测：revision 冲突时不 resolved；手工：按验收标准操作。
```

---

### L-12 收到的附件没有校验"它到底属于哪条记录"

**严重度**：轻微 · **建议批次**：第三批

- **问题现象**：附件能落到本机，但它标注的"所属学生/记录"可能已经不存在了，于是变成一条挂空的附件，谁也看不到。
- **影响对象**：附件可维护性。
- **修复目标**：附件必须有有效归属；找不到归属的进"待归属"清单。
- **验收标准**：构造一个 ownerId 不存在的附件 → 不进入正常列表 → 出现在"待归属附件"里 → 可手动指定或删除。
- **注意事项**：不要直接丢弃，可能是同步顺序导致的暂时现象。
- **给代码助手的提示词**：

```text
【任务】入站附件校验业务归属。

【现象与根因】src/renderer/src/apps/cadre/syncIncomingService.js 的 applyReceivedBlobMetadata 直接以 payload.ownerRefs 写入 attachments，不校验 owner 记录是否存在。

【期望结果】写入前校验 store[ownerType] 中存在 ownerId；不存在则写入 pendingOwner=true 的记录，并在附件页"待归属"分组展示；后续该记录到达时自动回填。

【修改位置】src/renderer/src/apps/cadre/syncIncomingService.js、附件列表组件（components/attachments/ 下）。
【约束】不得丢弃附件；不得绕过 mutation 写入。
【验收检查】单测：owner 不存在 → pendingOwner；owner 后到 → 自动回填。
```

---

## 六、修复批次与上线顺序

| 批次 | 内容 | 前置条件 | 完成后必须做 |
|---|---|---|---|
| 第一批 | S-1 ~ S-6 | 全员备份；准备 3 台测试电脑（1 主 2 副） | 三机真机验收；辅导员端导入一次回归 |
| 第二批 | M-1 ~ M-13 | 第一批验收通过并稳定运行 1 周 | 双机 + 跨班包导入验收；敏感数据抽查 |
| 第三批 | L-1 ~ L-12 | 第二批验收通过 | 连续使用 1 周观察卡顿与误报；整理诊断日志 |

**每批上线的固定动作**：
1. 班委端导出交接包（保底）；
2. 辅导员端做一次完整备份；
3. 灰度：先给 1 个班用 3 天；
4. 观察诊断日志里 `cadre-sync` 相关错误是否上升；
5. 无异常再全量。

**回滚**：任一批出问题，恢复到上一版本安装包 + 用备份还原数据；同步配置（`cadre-sync.json`）如已升级 schema，回滚前先导出。

---

## 七、验收总表（打印/截图填写）

> 班干部负责"操作"，辅导员负责"确认"。每条都要有日期与签字。

| 编号 | 验收要点（一句话） | 班干部操作 | 结果 | 日期 | 辅导员确认 |
|---|---|---|---|---|---|
| S-1 | 全新第二台电脑能加入并同步 | 加入后看状态与条数 | □通过 □不通过 | | |
| S-2 | 三人班级，B 改的 C 能看到 | 三机等 2 分钟 | □通过 □不通过 | | |
| S-3 | 建后删不再卡死同步 | 建一条→删→同步 | □通过 □不通过 | | |
| S-4 | 主节点不打开协作页也能同步 | 改一条→等 2 分钟 | □通过 □不通过 | | |
| S-5 | 两端改不同字段都保留 | 交叉改电话/姓名 | □通过 □不通过 | | |
| S-6 | 冲突必须人工处理且留痕 | 制造冲突→处理 | □通过 □不通过 | | |
| M-1 | 抓包看不到明文 | 技术员配合 | □通过 □不通过 | | |
| M-2 | 改包/跨班导入会被拦 | 改一个字节再导入 | □通过 □不通过 | | |
| M-3 | 多字段冲突无怪字段 | 两字段冲突→裁定 | □通过 □不通过 | | |
| M-4 | 删除冲突有明确结果 | 一方删一方改 | □通过 □不通过 | | |
| M-5 | 新设备能拿到全部历史 | 加入→看条数 | □通过 □不通过 | | |
| M-6 | 同包二次导入能更新 | 改一条再导同包 | □通过 □不通过 | | |
| M-7 | 旧操作重放只生效一次 | 技术员配合 | □通过 □不通过 | | |
| M-8 | 撤销设备立即失效并提示 | 撤销→看对方 | □通过 □不通过 | | |
| M-9 | 冒充/异常序号被拒 | 技术员配合 | □通过 □不通过 | | |
| M-10 | 30 个模块都能导出 | 全模块导出 | □通过 □不通过 | | |
| M-11 | 谈话/预警等已加密 | 记事本搜索 | □通过 □不通过 | | |
| M-12 | 坏数据被拦且附件留痕 | 构造缺姓名记录 | □通过 □不通过 | | |
| M-13 | 导入可撤销、有报告 | 导入→撤销 | □通过 □不通过 | | |
| L-1 | 配置损坏有备份有提示 | 技术员配合 | □通过 □不通过 | | |
| L-2 | 时间不准不误报 | 调快 10 分钟 | □通过 □不通过 | | |
| L-3 | 关窗口后能自动恢复 | 同步中关窗口 | □通过 □不通过 | | |
| L-4 | 积压 2000 条也能一次同步 | 断网一天后同步 | □通过 □不通过 | | |
| L-5 | 大量操作不卡顿 | 连续改 100 条 | □通过 □不通过 | | |
| L-6 | 同编号不同内容被拒 | 技术员配合 | □通过 □不通过 | | |
| L-7 | 离任成员不能改数据 | 标记离任后编辑 | □通过 □不通过 | | |
| L-8 | 能退出班级并换班 | 退出→新建 | □通过 □不通过 | | |
| L-9 | 加入码随机性 | 技术员配合 | □通过 □不通过 | | |
| L-10 | 文档标注清晰 | 查阅文档 | □通过 □不通过 | | |
| L-11 | 裁定失败有可读提示 | 制造冲突后抢改 | □通过 □不通过 | | |
| L-12 | 无归属附件进待归属 | 构造孤儿附件 | □通过 □不通过 | | |

---

## 八、附录 A：给代码助手的通用约束（每条提示词都默认附加）

```text
【项目背景】
edu-workbench：Electron + Vue 3 单仓库双产品（辅导员端 counselor / 班委端 cadre），共享业务核心。
同步相关代码：src/main/cadre/**（主进程网络与状态）、src/renderer/src/apps/cadre/**（渲染层编排与 UI）、src/renderer/src/stores/mutation.js（唯一写入通道）。

【开工前必读】
AGENTS.md、DESIGN.md、docs/architecture/dual-product-boundaries.md、docs/adr/0011-lan-incremental-sync.md、docs/adr/0015-cadre-sync-topology-and-authority.md。

【硬约束】
1. 不得复制 views/stores/domains/ai-core；不得复制整套页面做"第二个产品"。
2. 所有业务写入必须走 src/renderer/src/stores/mutation.js；禁止页面直接 push/splice/Object.assign 记录。
3. 产品判断不得散落在 views/components（禁止 if(isCadre) 之类）；差异走 edition、能力开关、上下文。
4. 同步必须是增量操作；禁止整库快照覆盖；禁止"最后同步者覆盖"。
5. 敏感值（PIN、token、授权码、同步密钥、口令）不得进日志、诊断包、localStorage。
6. 改完必须通过：npm run lint、npm run typecheck、npm run typecheck:strict、npm run test:run；涉及 UI 再跑 npm run build。
7. 新增/修改同步逻辑必须有单测；跨设备行为要有集成用例（tests/sync*.test.js / tests/cadreSync*.test.js）。
8. 若你定位到的文件路径与文档不一致，先说明实际路径与判断依据，再动手；不要凭猜测改文件。

【交付要求】
输出：改动文件清单、每个文件改了什么（一句话）、新增/修改的测试、手工验收步骤、已知限制与回滚方式。
```

---

## 九、附录 B：给班干部的一页速查

**每天**
- 打开软件 → 看右上角同步状态；
- 显示"已是最新"→ 正常；
- 显示"N 条待确认"→ 点「立即同步」；
- 显示"主节点离线"→ 确认班长电脑开机且在同一 WiFi；
- 显示"有冲突"→ 点进「需要处理」，看清楚两边值再选。

**每周**
- 导出一次交接包交给辅导员（哪怕没改动，作为存档）；
- 看一眼「班内协作 → 已连接设备」，有没有不认识的设备；
- 看一眼「未能同步」清单（如果有），把原因截图发给技术支持。

**换电脑 / 重装 / 毕业**
1. 先导出交接包；
2. 让辅导员导入并存档；
3. 再执行"退出班级"；
4. 新电脑重新"加入班级"（不要自己新建一个同名班）。

**报障时请提供**
1. 屏幕原话（截图）；
2. 「连接自检」的完整结果；
3. 出问题的两台电脑分别是谁（主节点/副节点）；
4. 最近一次成功同步的时间。

---

## 十、附录 C：本文档与代码的对应关系

| 文档章节 | 代码位置 | 测试位置 |
|---|---|---|
| S-1 | `apps/cadre/CadreCollab.vue`、`CadreWorkspaceSetup.vue`、`cadreWorkspace.js`、`main/cadre/syncAuth.js` | `tests/cadreWorkspace.test.js`、`tests/syncLanE2E.test.js` |
| S-2 | `main/cadre/syncRuntime.js`、`syncStore.js`、`syncServer.js` | `tests/syncStore.test.js`、`tests/syncRuntime.test.js` |
| S-3 | `stores/mutation.js`、`apps/cadre/cadreSync.js`、`cadreSyncCycle.js` | `tests/mutationContract.test.js`、`tests/cadreSyncCycle.test.js` |
| S-4 | `apps/cadre/cadreBackgroundSync.js`、`stores/appStore.js` | `tests/cadreBackgroundSync.test.js` |
| S-5 | `apps/cadre/cadreSync.js`、`stores/mutation.js` | `tests/cadreSync.test.js`、`tests/syncLanE2E.test.js` |
| S-6 | `cadreSyncCycle.js`、`syncIncomingService.js`、`syncStatusSignal.js` | `tests/cadreSync.test.js`、`tests/syncStatusSignal.test.js` |
| M-1 | `main/cadre/syncCrypto.js`、`syncServer.js`、`syncClient.js` | `tests/syncCrypto.test.js`、`tests/syncServer.test.js` |
| M-2 | `main/cadre/classPackage.js`、`classPackageIpc.js`、`components/import/ClassPackageImportDialog.vue` | `tests/classPackage*.test.js` |
| M-3/M-4 | `apps/cadre/cadreSync.js`、`CadreCollab.vue`、`CollabConflictLedger.vue` | `tests/cadreSync.test.js` |
| M-5 | `main/cadre/syncServer.js`、`syncRuntime.js`、`cadreSyncCycle.js` | 新增 `tests/syncBootstrap.test.js` |
| M-6/M-12/M-13 | `utils/cadre/classPackageImport.js`、`ClassPackageImportDialog.vue`、`components/import/ImportDialog.vue` | `tests/classPackageImport.test.js` |
| M-7 | `stores/mutation.js` | `tests/mutation.property.test.js`、`tests/mutationSyncPrune.test.js` |
| M-8/M-9 | `main/cadre/syncStore.js`、`syncAuth.js`、`syncServer.js`、`syncIpc.js` | `tests/syncAuth.test.js`、`tests/syncRuntime.test.js` |
| M-10/M-11 | `apps/cadre/CadreExportCenter.vue`、`main/cadre/classPackage.js` | `tests/classPackage.test.js` |
| L-1 ~ L-12 | 见各条"修改位置" | 见各条"验收检查" |

---

**文档维护**：每完成一条，把该条标题后的状态改为「已修复 · 验收日期」，并在第七章总表签字。未签字的条目不得在发布说明里写成"已解决"。

