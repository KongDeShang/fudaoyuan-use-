# 2026-11-02 · v5.5.0 正式发布产物

- 源码候选提交：`d7201fab`
- 源码标签提交：`f2527e39`
- 版本：`5.5.0`
- Electron：`44.10.0`
- 状态：**两个 GitHub Release 均已公开，并被各自发布仓识别为 Latest**
- 产品范围：辅导员工作平台、班干部工作平台、统一安装包

## 发布地址

- 辅导员 / 统一包：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v5.5.0
- 班干部端：https://github.com/KongDeShang/fudaoyuan-cadre-releases/releases/tag/v5.5.0-cadre
- 落地页统一包固定名资产：`edu-workbench-unified-setup.exe`
- 班干部固定名资产：`class-cadre-workbench-setup.exe`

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

## 发布过程说明

- `v5.5.0` 标签已推送；自托管 Windows Runner 当前离线，标签工作流停留在排队状态后取消；
- 使用本机已完成全量门禁、签名、内容校验和双角色冒烟的同批产物手动发布；
- 两个 Release 均保留公开、非草稿、非预发布状态，且成为对应仓库 Latest；
- 当前网络无法直连 GitHub 下载域名完成 HEAD 探测，但 Release API 已确认两个固定名资产均存在于 Latest Release。

## 发布后仍需补证

- 干净 Windows 机器安装统一包并分别选择两个角色的实机记录；
- 从 5.4.0 旧版本触发辅导员、统一包和班干部三条更新路径；
- 班内同步 25 场景真机签字，当前发布说明仍标注“预览”。
