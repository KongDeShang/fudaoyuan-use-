# 2026-11-01 · v5.4.0 正式发布产物

- 源码标签：`v5.4.0`
- 标签提交：`0aca25f4`
- 应用代码构建提交：`33da8fbc`
- 版本：`5.4.0`
- Electron：`44.10.0`
- 构建日期：2026-11-01
- 结论：两个 GitHub Release 均为公开、非草稿、非预发布，并分别成为对应发布仓的 Latest。

## 发布地址

- 辅导员 / 统一包：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v5.4.0
- 班干部端：https://github.com/KongDeShang/fudaoyuan-cadre-releases/releases/tag/v5.4.0-cadre
- 落地页统一包直链：https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/edu-workbench-unified-setup.exe

## 产物

| 产品 | 文件 | 字节 | SHA-256 |
|---|---|---:|---|
| 辅导员更新包 | `release/edu-workbench-5.4.0-setup.exe` | 233,205,840 | `e4e28cceb6abe17c6a7d037c154e44b3872b59d8b0f7760fb46d5bce02b122ac` |
| 统一安装包 | `release-unified/edu-workbench-5.4.0-setup.exe` | 233,204,656 | `168763c04a9041643874635eb89637b2047d7642c8f85400f313a89752e283c3` |
| 班干部更新包 | `release-cadre/class-cadre-workbench-5.4.0-setup.exe` | 233,197,848 | `d16b3d545da3bad860ac2a142a945712b86329bb2d667a57545c3f9d0eb58e63` |

## 门禁与复核

- 全量单测：6436 通过 / 13 跳过；
- E2E：46 / 46 通过；
- 视觉回归：144 / 144 通过；
- AI 单轮评测：133 / 133，数字正确率 100%；
- AI 辅导员门禁：单轮路由、失败原因、多轮脚本均为 100%；
- UX 与存储基准：通过；
- 生产依赖审计：0 vulnerabilities；
- 完整开发依赖审计：29 项已知例外，全部位于测试或构建工具链；
- 授权密钥配对：通过；
- 辅导员端、班干部端和统一包内容校验：通过；
- `check-release-assets.mjs`：版本、文件名、size、sha512、SHA256SUMS、固定名副本全部一致；
- 辅导员端、班干部端和统一包 Electron 冒烟：通过；
- 三套安装包均带 `CN=Edu-Workbench Test` 自签名；自签证书不受系统信任，SmartScreen 仍会提示未知发布者；
- 两份远端 `latest.yml` 与 `latest-unified.yml` 均指向 `5.4.0`；
- 统一包固定名下载直链返回 HTTP 200，班干部固定名资产支持 Range 请求并返回 HTTP 206。

## 发布过程说明

- `v5.4.0` 标签工作流因自托管 runner 在 `actions/checkout` 阶段卡住而取消；
- 取消后使用已通过完整门禁的本机签名产物完成两个 Release 上传；
- 旧 Release 全部保留，差分更新所需的旧 blockmap 未删除。

## 发布后仍需补证

- 干净 Windows 10/11 机器安装统一包并分别选择两个角色；
- 旧 5.3.1 实机触发辅导员、统一包和班干部三条更新路径；
- 真实双机同步 25 场景签字；
- 下载本地模型后验证恢复出厂与主动卸载无模型残留；
- SmartScreen 未知发布者引导确认与截图留档。
