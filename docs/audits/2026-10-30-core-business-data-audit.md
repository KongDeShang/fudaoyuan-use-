# A3 核心业务与数据正确性测评报告

- 日期：2026-10-30
- 基线：v5.1.0 / 当前 master
- 状态：部分完成；真实安装和真正双机/E4 仍待外部条件
- 对应任务：A3-1～A3-8

## 1. 构建与启动

### 双端构建

- `npm run build`：通过；
- `npm run build:cadre`：通过；
- 当前构建产物包含 38 个域、34 个可见域所需的 chunk。

### 冒烟

`npm run smoke`：

- 首启能渲染「辅导员工作平台」；
- 存储可写；
- 二次启动数据仍在；
- 通过。

`npm run smoke:cadre`：

- 首启能渲染「班干部工作平台」；
- 存储可写；
- 二次启动数据仍在；
- 通过。

**注意：**当前 smoke 使用的是已有 `release*` 产物，其中展示 Electron 44.4.5；当前 `node_modules` 是 Electron 44.10.0。说明冒烟验证的不是本轮刚构建的安装包，A7 必须重新打包后复跑。

## 2. 核心数据链路测试

### 写入、审计、删除与恢复

执行：

```text
mutationContract
mutation.property
restoreDeleted
sensitiveAccess
```

结果：

- 41 项测试通过；
- revision、operationId、软删除、恢复和敏感访问边界有覆盖。

### 导入、撤销与班级包

执行：

```text
importDialog
importUndo
importRecovery
importMapping.property
classPackage
classPackageImport
```

结果：

- 73 项测试通过；
- 预览、映射、重复导入、撤销、班级包和导入计划均有覆盖。

### 备份、加密与迁移

执行：

```text
backup
backupArchive
backupCrypto
staticCrypto
migrationBackup
preUpdateBackup
```

结果：

- 117 项测试通过；
- 完整备份、加密备份、错口令、迁移恢复和更新前备份有覆盖。

### 学业、考勤、心理、谈话、评议

执行：

```text
attendanceCaliber
attendanceFields
attendanceHeatmap
psych
psychRiskBoard
scoreStats
courseImport
reviewCommands
reviewRounds
reviewPackage
talksStats
talksFollowupView
talksExport
```

结果：

- 124 项测试通过；
- 统计口径、风险、课程、评议状态机和谈话导出有覆盖。

## 3. 真实用户路径

通过全量 E2E（41/41）覆盖：

- 首启和首次建班；
- 导入学生并用 AI 查询；
- 备份恢复；
- 学生改名级联；
- 成绩排名；
- 谈话、待办和撤销；
- 班级档案和交接包入口；
- 设置搜索、安全、恢复出厂；
- 附件和会议；
- 班委端单班界面、课表范围、成员维护。

未覆盖：

- 真正 5,000 行导入的压力场景；
- 真实双机同步；
- 真实旧版本升级；
- 干净机安装。

## 4. A3 结论

- 核心业务链路的自动化证据较强，达到 E2/E3；
- 双端源码构建通过；
- 当前冒烟不是本轮新安装包，不能作为 E4；
- A3-1 的真实安装/角色选择仍为 `blocked-external`；
- A3-4/A3-7 的真实大数据和恢复仍需在 A6/A7 补 E4。

