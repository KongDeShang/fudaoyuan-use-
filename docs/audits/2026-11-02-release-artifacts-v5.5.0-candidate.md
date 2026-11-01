# 2026-11-02 · v5.5.0 发布候选产物

- 源码候选提交：`d7201fab`
- 版本：`5.5.0`
- Electron：`44.10.0`
- 状态：**候选已构建并通过本机门禁，尚未上传 Release**
- 产品范围：辅导员工作平台、班干部工作平台、统一安装包

## 三套产物

| 产品 | 文件 | 字节 | SHA-256 |
|---|---|---:|---|
| 辅导员更新包 | `release/edu-workbench-5.5.0-setup.exe` | 233,220,752 | `B6CB8947AB893FE5F6FFCB0F9883C24DAF5281CF8A0009123381E6922491AFAB` |
| 统一安装包 | `release-unified/edu-workbench-5.5.0-setup.exe` | 233,219,768 | `6A1431BD38F51FE11804C868B45F7C83DE03C7ECFD9D7C2903F7834190451F42` |
| 班干部更新包 | `release-cadre/class-cadre-workbench-5.5.0-setup.exe` | 233,211,088 | `6CC1DBD6CADEFCF97390A4F542B1A59B0F417FB4376C1895AEDBB2A403151F22` |

## 门禁结果

- 全量单测：6448 通过 / 13 跳过；
- E2E：48 / 48；
- 视觉回归：144 / 144；
- AI 单轮评测：133 / 133，数字正确率 100%；
- AI 辅导员门禁：单轮路由、失败原因和多轮脚本均 100%；
- UX 与存储基准：通过；
- 生产依赖审计：0 vulnerabilities；
- 授权密钥配对：通过；
- 三套包内容逐字节校验：通过；
- `check-release-assets.mjs`：版本、文件名、size、sha512、SHA256SUMS 与固定名副本一致；
- 辅导员独立包、班干部独立包、统一包两种角色冒烟：全部通过。

## 签名

- 三套安装包均为自签名，签名主体 `CN=Edu-Workbench Test`；
- 证书未进入系统受信任根，因此 PowerShell 状态为 `UnknownError` 属预期；
- 干净 Windows 机器仍可能显示 SmartScreen“未知发布者”。

## 尚未完成

- GitHub 两个 Release 尚未创建或上传；
- 干净 Windows 机器安装统一包并分别选择两个角色的实机记录；
- 从 5.4.0 旧版本触发辅导员、统一包和班干部三条更新路径；
- 班内同步 25 场景真机签字，当前发布说明仍标注“预览”。
