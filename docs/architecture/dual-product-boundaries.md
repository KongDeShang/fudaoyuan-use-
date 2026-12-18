# 双产品架构与长期维护边界

> 状态：有效
>
> 上级约束：`AGENTS.md`
>
> 适用产品：辅导员工作平台、班干部工作平台
>
> 目的：让两个产品共享成熟业务能力，同时避免复制代码、产品判断散落、数据串库和同步协议失控。

## 1. 架构结论

本项目采用同仓库双产品：

```text
┌─────────────────────────────────────────────────────┐
│                   共享业务核心                       │
│ 学生档案 / 业务记录 / 编辑 / 导入 / AI / 备份 / UI │
└──────────────────────┬──────────────────────────────┘
                       │
          ┌────────────┴────────────┐
          │                         │
┌─────────▼─────────┐     ┌─────────▼──────────────┐
│   辅导员工作平台   │     │ 班干部工作平台          │
│ 多班、授权、政策等 │     │ 单班、协作、同步、汇总  │
└───────────────────┘     └────────────────────────┘
```

这不是两套业务系统，而是一套共享业务核心 + 可共享的应用外壳 + 两个独立产品身份。班干部端除单班工作区和必要产品设置外，业务能力与辅导员端保持一致；它可以复用 App.vue、Settings.vue、侧栏、顶栏和命令面板，不要求维护第二套外壳。

## 2. 目录所有权

### 2.1 共享核心

以下区域默认同时服务两个产品：

```text
src/renderer/src/App.vue                共享应用外壳（允许两端复用）
src/renderer/src/views/                 业务页面
src/renderer/src/components/            通用组件
src/renderer/src/domains/               业务域
src/renderer/src/stores/                数据仓库与持久化
src/renderer/src/utils/                 通用业务工具
src/renderer/src/ai-core/               AI 规则与查询
src/renderer/src/styles/                设计系统
src/main/llm/                           本地模型
src/main/backupIpc.js                   备份
src/main/zip.js                         ZIP
src/main/atomicWrite.js                 原子写
```

修改共享核心时：

- 默认认为会影响两个产品。
- 必须检查辅导员端行为是否变化。
- 必须检查班委端单班上下文是否成立。
- 不得为了班委端临时需求改变所有用户的业务语义。

### 2.2 产品级差异

两个产品只在“单班/多班”和产品身份上产生差异；政策智库、信息采集、数据体检、AI、导入导出等共享能力默认两端都可用。

产品级差异包括：

- 跨班管理、多班统计和跨班筛选
- 授权、试用与档位在产品配置中的取值
- 产品名称、appId、userData、安装包、更新源和 Release
- 班委端的单班上下文、成员设备、交接导出和同步专属流程

这些差异：

- 放在现有业务域或产品配置中。
- 通过 edition 声明、capability 或单班上下文表达。
- 通过 registry 过滤菜单和路由。
- 不在班委业务页里写隐藏逻辑。

### 2.3 班委端专属

共享外壳统一放在 `App.vue`、`components/layout/` 和 `Settings.vue`；班委端只新增“单班上下文 + 班委协作”文件：

```text
src/renderer/src/apps/cadre/
  CadreWorkspaceGate.vue
  CadreWorkspaceSetup.vue
  CadreOnboarding.vue
  CadreMembersDevices.vue
  CadreExportCenter.vue
  CadreSyncCenter.vue
  CadreSyncDiff.vue
```

> 2026-11-03 变更：`CadreConflictResolver.vue`（冲突裁定并入 `CadreSyncCenter`/`CadreSyncDiff` 流程）与 `CadreHandoffCenter.vue`（"接收下发"未接线）经零引用检查后删除（计划 V/C 批 C-1，见 `docs/plans/active/2026-11-03-verification-trust-and-cleanup-plan.md`）。git 历史可找回；"接收下发"能力待真机验收后按需重建。

这些文件只能承担：

- 单班工作区创建、锁定、退出提示
- 成员和设备管理
- 同步和冲突界面
- 交给辅导员的导出界面
- 班委端必要的产品设置项（通过共享 Settings 的能力插槽/条件配置，不复制整页）

这些文件不得：

- 复制学生页、成绩页或记录页。
- 重写通用 CRUD。
- 重写 AI 会话。
- 重写导入字段映射。
- 复制整套 `Settings.vue`。
- 在共享业务页散写班委判断。

### 2.4 班委协作主进程

建议目录：

```text
src/main/cadre/
  syncDiscovery.js
  syncAuth.js
  syncServer.js
  syncProtocol.js
  syncStore.js
  classPackage.js
```

职责：

- UDP 局域网发现。
- HTTP/受控协议同步。
- 设备认证与会话。
- 增量操作交换。
- 冲突数据接收。
- `.ewclass` 打包。

不负责：

- 业务表单校验。
- 业务页面状态。
- AI 提示词。
- 直接修改 Vue store。

### 2.5 产品身份

产品身份必须集中在单一配置：

```text
src/shared/product-editions.json
src/shared/productEdition.js
```

至少包含：

- edition
- productName
- shortName
- appId
- userDataName
- releaseRepo
- updateYml

禁止在组件、页面、IPC 或工具中硬编码产品名称和更新地址。

## 3. 改动落点决策树

```text
这次改动是什么？
│
├─ 学生/成绩/考勤/谈话等业务能力
│  └─ 修改共享业务文件；两端回归
│
├─ 只有辅导员使用的功能
│  └─ 域定义声明 counselor；共享核心只加可复用能力
│
├─ 只有班委使用的页面或流程
│  └─ 放在 apps/cadre
│
├─ 班委同步/设备/冲突
│  └─ 放在 main/cadre + 班委 adapter
│
├─ 两个产品名称、安装或更新差异
│  └─ 只改产品配置与打包配置
│
├─ 两个产品数据格式差异
│  └─ 先写兼容方案和迁移，不得直接分叉 schema
│
└─ 想在业务页写产品判断
   └─ 停止；改为上下文、能力接口或域注册
```

## 4. 允许与禁止的复用方式

### 4.1 正确复用

| 需求 | 正确做法 |
|---|---|
| 班委端需要学生页 | 直接复用 `Students.vue`，传入单班上下文 |
| 班委端需要编辑记录 | 复用 `EditorModal.vue` 和 `useCrud` |
| 班委端需要导入 Excel | 复用 `ImportCenter.vue`、`ImportDialog.vue` |
| 班委端需要 AI | 复用 `AiChatPanel.vue`、`ai-core`、`main/llm` |
| 班委端需要备份 | 复用 `backupIpc.js`、`backupFlow.js` |
| 班委端需要导出 ZIP | 复用 `zip.js`、`atomicWrite.js` |
| 班委端需要单班状态 | 在共享外壳中注入单班上下文，不复制业务页 |

### 4.2 错误复用

| 错误做法 | 后果 |
|---|---|
| 复制 `Students.vue` 到班委目录 | 两份页面开始漂移 |
| 复制整个 `stores/` | 两套数据状态无法同步 |
| 复制 AI 核心 | 规则和模型行为不一致 |
| 在产品页写大量 edition 判断 | 页面职责失控 |
| 为班委端另造字段映射 | 导入结果不一致 |
| 复制 `Settings.vue` | 安全、备份和重置逻辑分叉 |

## 5. 产品适配接口

### 5.1 路由与域

```js
getDomains({ edition })
getMenus({ edition, allow })
getRoutes({ edition })
domainAt(path, { edition })
```

域定义只声明：

```js
editions: ['counselor']
```

或：

```js
editions: ['counselor', 'cadre']
```

未声明时默认双产品可见。

### 5.2 上下文

共享页面不应自己判断 edition，而应读取统一上下文：

```text
currentEdition
currentWorkspace
canManageWorkspace
writeStrategy
```

页面只关心：

- 当前班级是什么。
- 如何打开编辑器。
- 如何调用写入服务。
- 当前用户能否执行管理动作。

页面不关心：

- 当前是哪个安装包。
- 同步协议如何实现。
- 对方设备如何认证。

### 5.3 写入服务

```js
createRecord({ collection, record, reason })
updateRecord({ collection, id, patch, expectedRevision, reason })
deleteRecord({ collection, id, expectedRevision, reason })
restoreRecord({ collection, id, versionId, reason })
```

所有写操作必须返回：

```js
{
  ok,
  record,
  operationId,
  revision,
  conflict
}
```

## 6. 数据边界

### 6.1 单班模式不强制全表迁移

班委端第一阶段：

- `settings.workspaceClass` 固定当前班。
- 业务记录继续使用现有 `className` / `class` 字段。
- `classId` 写在工作区、变更批次、同步会话和导出包。
- 不要求所有历史记录立即补 `classId`。

原因：

- 复用现有页面成本最低。
- 避免 20 多个集合同时迁移。
- 单班安装实例天然只属于一个班级。

### 6.2 班委集合命名空间

```text
cadreWorkspace
cadreMembers
cadreDevices
cadreChangeLog
cadreRecordVersions
cadreRecycleBin
cadreSyncSessions
cadreConflicts
cadreExportBatches
```

规则：

- 不与现有业务集合混用。
- 加入持久化快照。
- 加入备份和迁移测试。
- 辅导员端默认不显示，但备份要兼容。

### 6.3 数据源关系

```text
班委端各设备
    │ 班内局域网增量同步（全量互传；班长设备为班级权威，冲突以班长为准）
    ▼
班委班内一致数据
    │ 交接批次上交（班委勾选上交哪些信息）
    ▼
辅导员端预览与审核（辅导员勾选接收哪些，可拒绝，也可主动下发）
    │
    ▼
辅导员正式业务数据
```

辅导员端正式数据是最终数据源；接收后班委端不可再改。

## 7. 同步边界

同步核心原则：

- 传操作，不传整库。
- 操作不可变。
- operationId 幂等。
- 每设备有独立 sequence。
- 对端确认后才移出 outbox。
- 同字段冲突人工处理。
- 外班设备不能握手。
- 设备撤销立即生效。

### 7.1 三层拓扑

```text
班内：班委设备 A/B/班长 全量互传（传操作，不筛选）
      班内冲突：班长设备版本为准；班长离线则挂起，上线后裁定
班 → 辅导员：交接批次（班委勾选上交模块/记录）→ 辅导员勾选接收或拒绝
辅导员 → 班：主动下发（名单、审核结果等）
```

- 班委端「上交」界面按模块与记录勾选，未上交显示数量提示；
- 辅导员端「接收」界面按班级/设备预览、勾选接收或拒绝；
- 接收按交接批次幂等；接收后数据进入正式库，参与跨班汇总；
- 拒绝的信息留在班级侧，可重新上交；
- 交接批次复用 `.ewclass` manifest 的模块清单语义（classId/packageId/模块清单/记录数量/附件清单/SHA256SUMS）。

同步流程：

```text
发现设备
→ 验证班级和设备
→ 交换游标
→ 拉取缺失操作
→ 幂等应用
→ 自动合并
→ 生成冲突
→ 保存会话
→ 更新游标
```

禁止：

```text
导出整库
→ 发给另一台设备
→ 直接覆盖
```

## 8. 导入导出边界

`.ewclass` 包必须包含：

- manifest
- schemaVersion
- packageId
- classId
- 来源设备
- 导出人
- 时间范围
- 模块清单
- 记录数量
- 附件清单
- SHA256SUMS

辅导员导入：

- 先备份。
- 再预览。
- 再处理新字段和冲突。
- 用户确认后原子写入。
- 生成 importBatchId。
- 支持整批撤销。

## 9. AI 边界

共享：

- `AiChatPanel.vue`
- `ai-core`
- 查询工具框架
- `main/llm`
- 模型管理

班委端只新增：

- 固定单班上下文。
- 同步截止时间。
- 审计查询。
- 交接摘要。
- 写入确认。

禁止：

- 另写 AI 客户端。
- 让模型计算统计数字。
- AI 直接写正式数据。
- AI 对话进入班级同步。

## 10. 功能改动检查表

### 10.1 改共享页面

- [ ] 是否真的需要改共享页面？
- [ ] 是否可以用参数/上下文解决？
- [ ] 辅导员端行为是否保持？
- [ ] 班委端单班约束是否成立？
- [ ] 是否有双端回归测试？

### 10.2 加班委功能

- [ ] 是否放在 `apps/cadre/` 或 `main/cadre/`？
- [ ] 是否复制了已有业务代码？
- [ ] 是否通过共享 mutation 写入？
- [ ] 是否需要新数据集合？
- [ ] 是否加入了快照、备份和迁移？

### 10.3 改数据写入

- [ ] 是否生成 operationId？
- [ ] 是否生成 revision？
- [ ] 是否记录字段 diff？
- [ ] 是否记录操作人和设备？
- [ ] 是否产生同步 outbox？
- [ ] 是否有空修改保护？
- [ ] 是否避免敏感值入日志？

### 10.4 改同步

- [ ] 是否仍是增量操作？
- [ ] 是否幂等？
- [ ] 是否处理中断恢复？
- [ ] 是否验证 classId 和设备？
- [ ] 是否保留冲突双方？
- [ ] 是否有 2/4/8 设备测试？

### 10.5 改导入导出

- [ ] 是否有 manifest 和版本？
- [ ] 是否有哈希？
- [ ] 是否预览、去重、冲突审核？
- [ ] 是否备份？
- [ ] 是否支持撤销？
- [ ] 删除是否只作为建议？

## 11. 评审时的拒绝条件

出现以下任一情况，代码不得合并：

- 产品判断散落在业务页面。
- 复制业务页面、store 或 AI 核心。
- 两个产品共用数据目录或更新源。
- 业务页面绕过 mutation 直接写数据。
- 同步使用整库覆盖。
- 冲突静默覆盖。
- AI 直接写业务数据。
- 导入不备份、不预览或不可撤销。
- 只测一个产品。
- 测试失败仍进入下一批。

## 12. 变更记录

| 日期 | 变更 |
|---|---|
| 2026-10-24 | 建立双产品架构边界、目录所有权、改动决策树和评审拒绝条件 |
| 2026-10-26 | 补三层同步拓扑：班内全量互传 + 班长权威；交接批次上交/接收双向筛选（随总纲 v2 重定位） |
| 2026-11-02 | 补班委端专属首次引导组件边界：`CadreOnboarding.vue` 只承担产品介绍，不进入共享业务页判断 |
| 2026-11-02 | **editions 域声明口径**（G-10）：班委端不可见的辅导员专属域 = `talks / pcontact / alumni / class-profile / graduate`（前四者 Q-2/P3-3，graduate 为用户口径 B）；`policy / feeds / models` 保持双端可见——按 AGENTS §10「两端功能一致」由**档位**控制而非按产品隐藏，plan §2.8.4 的"建议排除"明确不采纳，特此记录 |
| 2026-11-03 | C-1：删除零引用组件 `CadreConflictResolver.vue` / `CadreHandoffCenter.vue`（apps/cadre 清单收敛），新增组件引用守卫 `tests/static/componentReferenced.test.js`（豁免清单只减不增） |
| 2026-12-02 | 新增班干部账号体系：身份唯一来源在辅导员端（`cadre-appointments` 域），班干部端只做授权包导入、学号登录、首登改密；账号存 `settings.cadreAccounts`，不进 `.ewclass`、不参与业务同步。详见 `cadre-accounts.md` |
