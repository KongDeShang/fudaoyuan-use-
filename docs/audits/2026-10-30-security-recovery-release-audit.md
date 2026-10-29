# A7 安全、恢复与发布专项测评

- 日期：2026-10-30
- 基线：v5.1.0 / 当前 master
- 状态：本机自动化与构建完成；干净机/SmartScreen/真实换机待外部
- 对应任务：A7-1～A7-7

## 1. 安全与依赖

### 生产依赖

命令：

```text
npm audit --omit=dev --registry=https://registry.npmjs.org
```

结果：

```text
found 0 vulnerabilities
```

### 授权密钥

命令：

```text
npm run check:license-keys
```

结果：

- 私钥与随包公钥 SHA256 一致；
- 使用与客户端同一路径签验测试载荷通过。

### 安全测试

执行 15 个安全/恢复/更新测试文件：

```text
trust / permissionPolicy / diagnosticPackage /
backup / backupArchive / backupCrypto / staticCrypto /
factoryReset / migrationBackup / preUpdateBackup /
license / licenseLedger / updateSource / autoUpdater / updateIpc
```

结果：

- 15 files；
- 295 tests；
- 全部通过。

已覆盖：

- IPC 来源可信；
- preload 白名单；
- 路径边界；
- 权限拒绝；
- 备份加密、错口令；
- 静态加密与迁移；
- 恢复出厂；
- 更新源和更新状态；
- 授权签发/验签/台账。

## 2. 恢复与故障

自动化通过：

- 完整备份恢复；
- 加密备份口令错误；
- vault 迁移；
- 更新前备份；
- 恢复出厂影响预览；
- 诊断包脱敏。

仍需 E4：

- 真实旧电脑导出 → 新电脑恢复；
- 真实断电/崩溃中断；
- 真实损坏备份包；
- 卸载重装数据保留。

## 3. 发布构建

本轮重新构建：

- 统一包：`release-unified`；
- 辅导员更新包：`release`；
- 班委更新包：`release-cadre`；
- 三者均使用 Electron 44.10.0。

验证：

- `verify:package`：辅导员端通过；
- `verify:package:cadre`：班委端通过；
- 渲染层、主进程、preload 逐字节一致；
- OCR、embedding、授权公钥、更新源均通过；
- `smoke` 和 `smoke:cadre` 在当前新包上通过；
- 首启/重启持久化正常。

## 4. 发布资产

初次直接构建后：

- 版本化安装包已刷新；
- 固定名副本、SHA256SUMS 和统一包固定名副本仍是旧产物；
- `check-release-assets.mjs` 首轮报 4 项不一致。

按发布收尾步骤重新生成后：

```text
node scripts/check-release-assets.mjs
```

结果：

- 辅导员：version/file/size/sha512/SHA256/固定名全部一致；
- 班委：version/file/size/sha512/SHA256/固定名全部一致；
- 统一包固定名存在；
- 全部通过。

结论：

- 正式发布必须走“构建 + 发布收尾 + 资产复核”完整链路；
- 不能只跑 `electron:build:*` 就上传。

## 5. 仍需外部完成

### 干净机安装与角色选择

- Windows 10；
- Windows 11；
- 统一包选择辅导员；
- 统一包选择班干部；
- 独立 userData；
- 独立更新源；
- 卸载后数据保留；
- 旧版本升级。

### 信任链

- 自签名安装包在干净机的 SmartScreen 提示；
- “更多信息 → 仍要运行”引导；
- 时间戳和签名主体；
- 正式证书选型仍是外部决策。

### 自动更新

- 真实 Release 资产上传；
- 旧版本触发更新；
- latest.yml/blockmap 下载；
- 安装后数据与授权仍在。

## 6. A7 结论

- 本机安全、恢复、构建和资产一致性达到 E2/E3；
- 三产物已刷新并复核；
- 正式安装、SmartScreen 和自动更新仍缺 E4；
- I-021 为发布阻断外部项。

下一步进入 A8 评分与报告，并开始 P1 整改。

