# 2026Q4 班委端协作链路收口计划

- 状态：**已完成（D-1～D-8 全部落地：入班/操作日志/接线收口/会话撤销/落盘加密/单班长/流水裁剪/推送分页；班内协作 UI 已并入 C 系列）**
- 计划版本：v1.1
- 日期：2026-10-28
- 基线：v4.2.0（版本号已升、安装包仍为 4.1.0）；代码审计于 `a07e8a94`
- 分支：`codex/2026q4-batch-a-stabilization`
- 关联：`AGENTS.md`（双产品边界）、`docs/architecture/dual-product-boundaries.md`、`docs/plans/active/2026Q4-cadre-single-class-polish-plan.md`（C-1–C-8 已完成，不重复）

## 0. 修订记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1.0 | 2026-10-28 | 依据双端只读审计建立计划（D-1–D-8） |
| v1.1 | 2026-10-28 | 产品决策落定：入班同时支持「配对码 + 发现列表点选」（D-1/D-3）；冲突数据采用**整文件加密**（D-5） |

## 0.1 背景：为什么这不是「优化」而是「没打通」

v4.1.0 的发布说明写的是「班委端……全班班委共同维护、通过局域网同步」。2026-10-28 的只读审计（逐条核对代码）显示，按现有 UI：

1. **除班长外的设备无法加入班级**：「加入已有班级」是占位提示，且 `classId` 每台机器随机生成、配对要求双方相等；
2. **同步历史取自「待发队列」**：已被任一设备 ack 的操作不再提供，第三台设备与长期离线设备补不齐；
3. **发现 / 手动 / 后台三处接线未收口**：发现的设备不能点同步、手动同步拿 IP 当设备 ID、后台入站同步超时；
4. **「成员设备」页的撤销是假动作**：只改本地 settings，主进程 session 仍然有效。

结论：当前班委协作只在「班长单机」形态成立。本计划按「先让两个人能同步，再谈体验」排序。

## 1. 任务清单

行号以 2026-10-28 基线为准，实现时以符号为准。

| ID | 优先级 | 任务 | 落点 | 改法 | 验收 | 双端影响 | 成本 |
|---|---|---|---|---|---|---|---|
| D-1 | P0 | 加入已有班级（**配对码 + 发现列表点选**两条路径） | `apps/cadre/CadreWorkspaceSetup.vue`（`joinPlaceholder`）、`apps/cadre/cadreWorkspace.js`（`newClassId`）、`main/cadre/syncRuntime.js`（`/hello`、`/pair`）、`CadreSyncDiff.vue`（发现列表） | Setup 增加「我是普通班委 → 加入已有班级」，两种入口：① 输入班长出示的配对码；② 从局域网发现列表点选班长。两条路径都先调 `/hello` 取得 hub 的 `classId` 与班名 → 本地创建工作区（`isMonitor:false`，采用 hub `classId`）→ 再 `/pair`。已存在工作区时给出「退出后重新加入」的明确路径 | ① 配对码路径：两台全新设备，班委输码后 `classId` 一致、`/pair` 成功；② 点选路径：班委在发现列表看到班长、点选后走完同一流程；两条路径产生的会话都能在同步中心看到 | 只动 cadre 文件，辅导员端零改动 | M |
| D-2 | P0 | 同步历史改 append-only 操作日志 | `main/cadre/syncStore.js`、`syncIpc.js`（`operationsSince`）、`apps/cadre/cadreSync.js`（`buildWireOperations`）、`CadreSyncCenter.vue`（推送与游标推进） | 主进程按本地 sequence 落盘保存**全部**操作，`/pull` 从日志取；只有所有 peer 游标都越过的段才裁剪。渲染层游标仅在 `mutation.applyBatch` 返回 `ok` 后推进 | 三台设备：班长产生 20 条操作，第 2 台同步后第 3 台才上线，第 3 台仍拿齐 20 条；人为让 `applyBatch` 失败一次，重试后数据不丢 | 主进程与各自渲染层共享逻辑，辅导员端不使用同步链路，无行为变化 | M |
| D-3 | P0 | 发现 / 手动 / 后台接线收口 | `CadreSyncCenter.vue`（`cadreSyncStart({port:0})`、`status.address`、`manualHost`）、`main/cadre/syncRuntime.js`（`status()`）、`syncDiscovery.js`、`CadreSyncDiff.vue`（peers 列表） | ① 保存 `listen` 返回的 `address`，`status()` 一并返回，发现广播使用真实端口；② 发现列表每行加「同步」并传 `{host, port, deviceId}`；③ 手动同步按设备 ID 找 session，不拿 IP 当 ID；④ 同步服务与入站订阅提升到 App 级常驻（页面卸载只退订展示），或在离开时显式 `cadreSyncStop()`；⑤ 顶栏显示同步状态（已连接 / N 条待同步 / N 条冲突） | 发现列表点到即同步成功；离开同步页后对端 push 不再 15 秒超时；顶栏能反映未连接与冲突数 | 只影响班委端启动开销（常驻一个本地服务），辅导员端不启用 | M |
| D-4 | P1 | 成员设备页接真实会话 | `apps/cadre/CadreMembersDevices.vue`（`revoke`）、`cadreIdentity.js`（`canWrite`）、`CadreSyncCenter.vue`（`toggleMonitor`） | 设备列表改读 `cadreSyncStatus().status.sessions`；撤销直接调 `cadreSyncRevoke` 并清理本地绑定；成员与设备合并成一张表；新增「移交班长」（旧节点关闭 + 新节点开启的显式流程），`canWrite` 要么接上写入校验，要么删除 | 在成员页撤销设备后，对端再次同步被拒绝且会话消失；移交班长后新班长能生成配对码 | 仅班委端 | S |
| D-5 | P1 | 配对与冲突的安全收敛（冲突**整文件加密**） | `main/cadre/syncRuntime.js`（`pair` 的 `isMonitor`、配对码）、`syncServer.js`（`/pair`）、`syncStore.js`（`cadre-sync.json` 落盘）、`syncCrypto.js`、`utils/staticCrypto.js`（B4-1 vault） | ① `/pair` 加单班长不变量：中枢自己不是班长时拒绝 `isMonitor:true`，已有班长时只接受显式「移交」；② `/pair` 失败计数与短时锁定；③ **`cadre-sync.json` 整文件加密**（会话 token、冲突双方完整记录、游标一体加密），密钥复用 B4-1 的 vault DEK，不另起一套；④ 锁定态下同步服务暂停并提示「解锁后继续」，不在加密不可用时降级写明文 | 第二个自封班长被拒绝；连续错 5 次配对码后暂时锁定；文件在磁盘上是密文（十六进制/二进制不可读）；锁定态启动不产生明文冲突文件；解锁后同步恢复 | 仅班委端；加密时序必须与 B4-1 启动解锁门控一致（见风险） | S–M |
| D-6 | P2 | 交接包与辅导员端契约对齐 | `apps/cadre/CadreExportCenter.vue`（`MODULES`、`attachments: []`）、`main/cadre/classPackage.js`（`ALLOWED_MODULES`）、`utils/cadre/classPackageImport.js`（`suggestedDeletes`）、`CadreHandoffCenter.vue`（批次） | ① 模块清单收敛到一处共享常量，班委端显式声明「能交 / 不交」，导出前列出未导出清单；② 附件写 `{name, sha256, size, ownerId}` 并实际打包；③ 增加交接批次（id / status / moduleList / recordIds / sentAt）与「未上交 N 条」；④ 辅导员端 `suggestedDeletes` 只对包内声明过的模块生效 | 班委导出的包导入辅导员端后，不再把成绩/综测/党建列为建议删除；带附件的导出包能在对端还原附件 | 改动跨两端：辅导员端导入逻辑需同步回归 | M–L |
| D-7 | P2 | 单班口径漏网：考勤分析面板 | `views/Attendance.vue`（`bar-legend`、`panelBars`、`panelKpis`） | 按 `useWorkspaceCapabilities().singleClass` 分支：班委端改为「本班异常时间趋势」，或隐藏条形图只留 KPI；KPI 使用当前班过滤后的集合。做法对齐 `views/Talks.vue` 的 C-4 | 班委端考勤页不再出现「班级对比」字样与多班条形图；辅导员端不变 | 共享视图，双端都必须回归 | S |
| D-8 | P2 | 同步流水裁剪、分页与附件失败清单 | `stores/mutation.js`（`outbox` / `changeLog` 只增不删）、`CadreSyncCenter.vue`（整包 push、附件注册时机） | ① 按「所有 peer 游标最小值 + 保留期」裁剪 changes/outbox；② push 按 N 条分页（服务端请求体上限 20MB）；③ 附件清单在进入页面时注册，失败项汇总为「N 个附件未同步，可重试」；④ `pendingCount` 改为维护计数，不再每次深拷贝整表 | 一万条变更后 `outbox()` 返回量有上界；附件失败可见且可重试 | 仅同步链路，辅导员端不使用 | M |

## 2. 执行顺序与依赖

1. **D-1 → D-2 → D-3** 是「能不能用」的门槛，按此顺序做；D-1 与 D-2 可并行（不同文件），D-3 依赖 D-1 的配对结果做联调。
   - D-1 拆两步：**先做配对码路径**（不依赖发现链路），D-3 修好广播端口后再开「发现列表点选」；两步共用同一套「`/hello` → 采用 classId → `/pair`」流程，点选只是入口不同。
2. D-4 依赖 D-3 的状态接口；D-5 可与 D-4 并行。
3. D-6 单独成批（跨两端），必须排在 D-1–D-3 之后，避免导出包格式再变一次。
4. D-7 与辅导员端计划 U-6 改的是同一个文件（`Attendance.vue`），**合并为同一批**，先做统计单遍化再做单班分支。
5. D-8 可在 D-2 落地后立即做（同一条数据链路）。

## 3. 测试与门禁

- 新增生产链路测试（不使用内存 `opLog` 兜底）：三设备 + 一台离线后重连，断言第三台拿齐历史；`applyBatch` 失败一次后重试数据完整。
- 配对：全新设备「加入已有班级」全流程；错误 classId、错误配对码、重复班长、配对码锁定各有断言。
- 撤销：成员页撤销后，对端 `/push` 被拒。
- 每批：定向测试 + `npm run lint && npm run typecheck && npm run typecheck:strict` + 全量 `npm run test:run`；涉及 UI 的批次加双端视觉检查。
- 收口：`npm run verify` 全绿 + 双端构建 + 双端冒烟（`smoke:cadre`）。

## 4. 发布门槛

- **D-1、D-2、D-3 完成前，班委包不得对外宣称「多人协作 / 局域网同步」**。若 4.2.0 的班委包先于本计划发包，发布说明里明确写「多人协作仍为预览」，并在 4.2.1 收口。
- D-5 涉及落盘格式（冲突文件、token），必须在第一次对外发布前定稿，避免带数据迁移。

## 5. 风险与注意

- D-2 改的是「同步历史」的语义，一旦上线，旧客户端的 outbox 补料逻辑与新日志并存会造成重复操作；`operationId` 幂等是前提，需要一条「混合版本」测试。
- D-3 把同步服务提升为常驻会改变启动内存与端口占用，需要确认 `cadreSyncStop` 在退出班级 / 退出应用时被调用。
- D-6 改了导入端的「建议删除」口径，辅导员端必须有回归用例，避免从「全列出来」变成「该删的也漏掉」。
- **D-5 整文件加密的时序**：`cadre-sync.json` 需要 vault 解锁后才可读写。启动时若处于锁定态，同步服务必须延后启动（或立即暂停），否则会出现「加密不可用 → 写明文」的降级路径。现有 `cadre-sync.json` 是明文，首次升级要做一次迁移（读明文 → 校验 → 落密文 → 写迁移标记），迁移失败要保留原文件。
- **D-5 加密范围**：整文件加密意味着写入时的原子性更关键（半写 = 整个同步状态损坏）。沿用 `atomicWrite` 的临时文件 + rename，不要在加密前就地截断。

## 6. 开放问题（需产品确认）

1. D-6 班委端「能交的模块」范围：由产品定一份白名单，还是默认全部可交、由班委勾选？
