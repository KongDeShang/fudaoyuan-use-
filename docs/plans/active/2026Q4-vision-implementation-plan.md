# 教育工作台 · 实施落地细化计划

> 状态：**待确认后开工**
>
> 基线：v3.6.0
>
> 上级：`2026Q4-product-vision-and-master-plan.md`（愿景，回答“做什么/为什么”）
>
> 本文回答“怎么做”：把愿景六阶段细化到文件与验收。开工顺序与门禁以本文为准。

## 0. 现状与差距（v3.6.0 实测）

已就位：单安装包选角色（ADR-010 + `src/main/edition.js` + installer.nsh `customRolePage`）、档位两档、classId、统一 mutation、班级评议离线 C0–C6、隐私/诊断接线、两条 asar fuse、CI 自托管 runner。

差距：

1. 发布仍是「统一包 + 独立班委包」，不是「统一包 + 两个产品更新包」三产物；
2. 版本号仍是单一 `package.json.version`，未按产品独立；
3. 局域网同步未做（只有 `.ewclass` 打包）；
4. 授权只有档位、没有「角色」字段，旧码未作废；
5. 完整备份 ZIP 不加密、诊断包无预览、启动无自检。

## 1. 总览

```text
Phase A 品牌与统一包收口 → Phase B 独立版本 → Phase C 局域网同步
      → Phase D 授权角色+档位 → Phase E 班级评议同步适配 → Phase F 信任合规补缺
```

依赖：A→B；C 依赖 B；D 可与 C 并行；E 依赖 C；F 的 F1–F3 可随时并行。

### 1.1 总任务清单与工期（17 项，合计 10–17 天）

| ID | 任务 | 预估 | 依赖 | 验收 | 回滚 |
|---|---|---|---|---|---|
| A1 | 统一包独立输出目录 release-unified | 0.5d | 无 | 三目录各一套 setup.exe+blockmap | 还原 build 脚本 |
| A2 | 统一包品牌「教育工作台」 | 0.5d | A1 | 向导名=教育工作台，装后=各自产品 | 还原 installer.nsh |
| A3 | 三产物发布流水线 | 0.5d | A1,A2 | 一条命令出三产物+两 latest.yml | 还原 release.js |
| B1 | 每产品 version 字段 | 0.5d | A | 两产品各自版本 | 还原 product-editions |
| B2 | 构建读产品版本 | 0.5d | B1 | 打包内 version=产品版本 | 还原 builder |
| B3 | latest.yml/__APP_VERSION__/app.getVersion 按产品 | 0.5d | B1,B2 | 版本三处一致 | 还原 vite/release |
| C1 | 同步协议 ADR 冻结 | 0.5d | B | ADR-011 落地 | 无 |
| C2 | 主进程同步模块 | 1.5–2.5d | C1 | 单测：发现/配对/增量/幂等/outbox | 删除新模块 |
| C3 | 渲染同步 UI | 1–1.5d | C2 | 组件 + E2E | 删除新组件 |
| C4 | 班长权威 + 上交接收 | 1–1.5d | C2,C3 | 2/4/8 设备、班长裁定、双向筛选 | 删除新功能 |
| D1 | license payload 加 product | 0.5d | 无(可并行) | VALID_PRODUCTS + payload 结构 | 还原 license |
| D2 | 验签角色+档位、旧码作废 | 0.5d | D1 | 跨产品码拒、旧码作废 | 还原 license |
| D3 | 授权/试用 UI 按角色档位 | 0.5d | D1,D2 | 4 种码正确展示 | 还原 UI |
| E1 | 评议上交/接收适配 | 2–3d | C4 | 评议随同步上交接收 | 还原 |
| F1 | 完整备份加密 | 0.5–1d | 无(可并行) | 加密导出→恢复回归 | 还原 backupArchive |
| F2 | 诊断包预览 | 0.5d | 无(可并行) | 导出前清单、敏感不入包 | 还原 appIpc |
| F3 | 启动自检 | 0.5d | 无(可并行) | 异常退出+恢复点提示 | 还原主进程 |
| F4 | 语义检索/画像/数据库 | 各 1–3d | 逐项确认 | 各自基准 | 按项回滚 |

> 工期为净工作量，不含确认等待。发布动作（tag/Release/推送）不计入，单独确认。

**双端联动任务**（两端必须一起改、一起提交、一起回归）：`C4`（班长权威 + 上交/接收，班委上交、辅导员接收）、`D1–D3`（授权角色+档位，4 种码一体）、`E1`（班级评议双端）。`A/B` 为共享/双端发布底座，`F1–F3` 为共享信任合规。

## 2. Phase A · 品牌与统一包收口（第一刀，1–2 天）

目标：发布只留「1 统一包 + 2 产品更新包」，统一包以「教育工作台」命名，装后两个产品各自更新。

### A1 拆分三产物构建

- `package.json` 新增 `electron:build:unified` 走独立输出目录（当前统一包写进 `release/`，与辅导员更新包混在一起）。
- `build-windows-installer.mjs`：`unified` 模式输出到 `release-unified/`，产物名 `edu-workbench-<version>-setup.exe`（保留 ASCII 前缀）；`counselor` / `cadre` 模式保持 `release/` / `release-cadre/`。
- 验收：三个目录各有一个 setup.exe + blockmap；统一包目录与辅导员目录不再互相覆盖。

### A2 统一包品牌为「教育工作台」

- 新增 `electron-builder.unified.yml`（extends 基础配置，productName=教育工作台，extraMetadata.name 独立），或复用 counselor 配置并在 installer.nsh 欢迎页标题写「教育工作台」。
- `build/installer.nsh`：安装向导欢迎/完成页显示「教育工作台」；`customRolePage` 文案「选择角色：辅导员 / 班干部」。
- 验收：安装向导标题为「教育工作台」；装后应用窗口/托盘/快捷方式为所选产品名（辅导员工作平台 / 班干部工作平台）。

### A3 三产物发布流水线

- `release.js`：依次跑 `electron:build:unified` + `electron:build:win` + `electron:build:cadre`；为三个目录各生成 latest.yml（统一包只用于下载，不参与 auto-update 的 latest.yml；两个产品更新包各生成自己的 latest.yml）。
- `verify-package.mjs`：校验统一包含双端入口、两个产品包入口各自正确。
- 验收：一条命令产出三产物 + 两个最新更新源；统一包下载链接与两个更新源各自正确。

### Phase A 门禁

`npm run verify` + 双端 `smoke` + 干净机器装两角色各自可用。

## 3. Phase B · 独立版本（1–2 天）

- `product-editions.json` 每个产品加 `version`；`productEdition.js` 提供 `getProductVersion(edition)`。
- `build-windows-installer.mjs` / electron-builder 用 `extraMetadata.version` 覆盖打包版本。
- `vite.config.mjs` 的 `__APP_VERSION__` 改为读产品版本；`release.js` 按产品版本生成 latest.yml。
- 验收：两个产品可不同版本号；`app.getVersion()` 与界面版本 = 产品版本；两 latest.yml 各自正确。

## 4. Phase C · 局域网同步（3–5 天，最大头）

### C1 协议冻结（ADR）

定义冲突模型（班长权威 / 上交接收）、配对码、增量交换、幂等、断线续传、越界拒绝；出 ADR-011。

### C2 主进程同步模块

`src/main/cadre/` 新增：`syncDiscovery.js`（UDP 发现）、`syncAuth.js`（6 位配对码 + 设备撤销）、`syncServer.js`（HTTP 局域网）、`syncProtocol.js`（操作游标/增量拉取/幂等应用）、`syncStore.js`（会话/游标/冲突）。

### C3 渲染同步 UI

`apps/cadre/` 新增：`CadreSyncCenter.vue`（状态 + 立即同步）、`CadreSyncDiff.vue`、`CadreConflictResolver.vue`、`CadreHandoffCenter.vue`（上交/接收）。

### C4 班长权威 + 上交接收

班长标记 `isMonitor` 进工作区；班内冲突以班长为准；班委→辅导员按交接批次上交/接收；复用 mutation/outbox。

### Phase C 门禁

2/4/8 设备 E2E、班长裁定、上交/接收双向筛选、断线续传、越界拒绝、附件 SHA256 去重。

## 5. Phase D · 授权「角色+档位」（1–2 天）

- `license.js`：`VALID_PRODUCTS=['counselor','cadre']`；payload 加 `product`；验签校验 product+tier；无 product 的旧码一律拒绝并提示作废。
- `licenseIpc.js` / `tierStore.js` / 设置页：按「角色+档位」显示授权与升级、试用到回落按产品。
- 验收：4 种码各自激活；跨产品码被拒；旧码明确作废。

## 6. Phase E · 班级评议同步适配（2–3 天）

- 评议批次/荣誉/资助纳入上交/接收模块清单；班委单班口径、辅导员跨班汇总。
- 验收：评议随同步上交，接收后进正式数据，双端口径一致。

## 7. Phase F · 信任合规补缺（2–3 天）

- F1 完整备份加密：`backupArchive.js` 对 ZIP 内 backup.json 走 AES-GCM；导入自动识别解密。
- F2 诊断包预览：`appIpc.js` 导出前返回清单，设置 UI 弹预览确认；敏感字段不入包。
- F3 启动自检：主进程正常退出清标记，异常退出留标记；启动检测到「异常退出 + 有恢复点」弹「恢复/继续/导出留底」。
- F4 语义检索 / 班级画像 / 数据库 revisit：逐项单列（各带基准与验收）。

## 8. 里程碑

| 里程碑 | 位置 | 确认 |
|---|---|---|
| M0 | Phase A 后 | 三产物 + 品牌 |
| M1 | Phase B 后 | 独立版本 + 流水线 |
| M2 | Phase C 前 | 同步协议 ADR |
| M3 | Phase D 后 | 4 种码 + 旧码作废 |
| M4 | Phase E/F 前 | 单项范围排期 |

## 9. 执行约定（确认后，连续执行到全部完成）

1. 按总任务清单顺序 `A1 → A2 → A3 → B1 → … → F4` **逐项完成**，每项：改代码 → 跑对应验收 → 独立提交。
2. **不在每项任务停下等确认**；只在以下四种情况暂停并汇报：
   - 里程碑 M0–M4（阶段验收点）；
   - 出现计划无法推导的产品口径（需用户拍板）；
   - 不可恢复的失败；
   - 需要推送/合并/发布，而用户尚未授权。
3. 每个 Phase 边界跑一次全量 `npm run verify` + 双端 smoke 作为阶段门禁。
4. 全部任务通过各自验收 + DoD，才算完成；发布动作（tag/Release/推送）单独确认，不计入“做完功能”。
5. 期间不重置工作区、不把半成品合入主线；旧包与旧 Release 始终保留可回退。

### 确认后的第一刀（Phase A 第一步）

1. `package.json` 新增 `electron:build:unified` 独立输出脚本（指向 `release-unified/`）；
2. `build-windows-installer.mjs`：`unified` 模式输出到 `release-unified/`；
3. `release.js`：`electron:build:unified` + `electron:build:win` + `electron:build:cadre` 三连跑，各生成 latest.yml；
4. `.gitignore` / `eslint.config.mjs` / `cleanup-release-workspace.mjs` 补 `release-unified`；
5. 本地 `npm run verify` + 双端 smoke + 干净机器装两角色验证 → 汇报 M0。

## 10. 可持续迭代与独立发布保障（贯穿所有阶段与未来改动）

目标：**今后任何修改、打磨，都保证两个产品能各自正常迭代、各自正常发布，互不拖累、互不弄坏。**

### 10.1 影响面判定（按“改动语义”分三类，不只看文件路径）

- 判定依据是**改的是什么能力/语义**，不是文件落在哪个目录：

| 类别 | 判据 | 要求 |
|---|---|---|
| 共享能力 | 业务逻辑、数据模型、AI、导入导出、mutation、schema | 两端一起改 + 双端回归 |
| 单端差异 | 产品名称/安装器/更新源/角色选择/单班上下文 | 只改对应端 + 该端回归 |
| 双端联动功能 | 班级评议、授权「角色+档位」、局域网同步、上交/接收 | **两端必须一起改、一起提交、一起回归**，不允许先改一端留另一端漂移 |

- 每个任务开工前先标注「单端 / 双端 / 共享」；「双端」任务做成一个原子改动（一个提交覆盖两端 + 双端测试）。
- 静态检查兜底：diff 命中共享目录时，CI 强制双端回归；命中产品专属目录时，若任务已标注「双端联动」，仍强制双端回归。
- 这是「单一事实源」的延伸：把“这个功能是不是两端都得改”显式写进任务，而不是靠文件路径猜。

### 10.2 双端 CI 门禁（每次 push / tag 必跑）

CI 对每次提交和 tag 至少跑：

```text
npm run verify（辅导员端）
npm run build:cadre
双端 smoke（smoke + smoke:cadre）
双端 verify:package / verify:package:cadre
双端视觉基线（visual:check 按产品各一份）
```

- 任一产品失败 → 整个门禁红，不允许合并/发布；
- 发布 tag 必须同时通过两端，不允许“只验辅导员端就发”的路径。

### 10.3 独立发布自动化（一条命令，互不混）

- `release.js` 支持「发布辅导员」/「发布班干部」/「发布两者」，每个产品独立：独立版本号、独立 latest.yml、独立 Release、独立 blockmap、独立更新源。
- 发布脚本永不把两个产品的产物、版本、更新源混在一起；三产物各归各的目录与发布仓。
- 发布失败可回退：旧 Release/blockmap 永久保留。

### 10.4 防漂移（单一事实源 + 测试钉死）

- 版本、产品名、appId、userData、更新源只从 `product-editions.json` 读；测试断言不存在第二处硬编码（沿用并扩展现有 productEdition 测试）。
- `check:docs` 扩展到「三产物 + 独立版本」口径：README 的模块数/域数/版本、CHANGELOG、RELEASE_NOTES 三处一致。
- 每次改动登记「影响面」（共享 / 辅导员 / 班委），CHANGELOG 按产品分别记录。

### 10.5 双端回归基线

- 视觉基线按产品分开：辅导员端 140 张 + 班委端独立一份（Phase A 后补齐）。
- E2E 按产品分开：辅导员多班口径 + 班委单班口径，各自跑。
- 数据/协议回归：共享 mutation、schema 迁移、`.ewclass`、同步协议改动必须双端跑。

### 10.6 验收（保障本身也验）

- 任意一次“只改共享核心”的提交，CI 自动跑双端且全绿；
- 任意一次“只改班委端”的提交，辅导员端不被连带改坏；
- `release.js` 能只发一个产品而不碰另一个；
- 两产品版本、更新源、数据目录在任意时刻互不干扰。
