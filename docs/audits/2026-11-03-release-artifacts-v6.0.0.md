# 2026-11-03 · v6.0.0 发布产物

- 源码候选提交：`c26ff8d5`（tag `v6.0.0`；上游构建元数据 `38f4a7bb`）
- 版本：`6.0.0`
- Electron：`44.10.0`
- 状态：**已正式发布（2026-11-03）**——两个 GitHub Release 均为公开、非草稿，并成为各自发布仓 Latest
- 产品范围：辅导员工作平台、班干部工作平台、统一安装包
- 主题：**AI 本地智能化五批合并发版**（计划 `docs/plans/active/2026-11-02-ai-local-smart-plan.md`）；原建议的 v5.7.0/v6.0.0 分版未采用，理由见计划 §5.1 修订注记

## 三套产物

| 产品 | 文件 | 字节 | SHA-256 |
|---|---|---:|---|
| 辅导员更新包 | `release/edu-workbench-6.0.0-setup.exe` | 233,203,987 | `5e335672912f8cb00f6596d0508edba26a0b65b1bc405162601ebea41e91ba17` |
| 统一安装包 | `release-unified/edu-workbench-6.0.0-setup.exe` | 233,202,963 | `a52e52194f8ea2d34869acab50dd03de84849496f32ac9e552783faaa9933624` |
| 班干部更新包 | `release-cadre/class-cadre-workbench-6.0.0-setup.exe` | 233,195,525 | `93e84124ffcd84f32b73beb8432d84764431a03209ae49585924ca1752019db3` |

> 用户侧核对以 Release 里上传的 `SHA256SUMS.txt` 为准（`release/SHA256SUMS.txt` 单源生成，`check-release-assets` 已复核三包 size/sha512 与 latest.yml 一致性）。

## 门禁结果（2026-11-03 本机实测）

- 全量单测：**6490 通过 / 13 跳过**（559 文件；`npm run verify` 全链绿：lint + tsc + strict 棘轮 + 静态守卫 + 构建 + bundle 护栏）；
- E2E：**49/49**（4.0 分钟，30 spec 量级）；
- 视觉回归：**144/144**（三处 UI 改动均在快照默认态之外，基线无需刷新）；
- AI 门禁：`ai:eval` 路由零不一致、`ai:hybrid:eval` 通过、`check:ai-counselor` 达标；
- 班委端构建：`build:cadre` 通过（五批改动全在共享层，双端同享）；
- 生产依赖审计：`npm audit --omit=dev` 0 vulnerabilities；
- 产物校验：`verify-package` 双端通过（dist 逐字节一致、公钥配对、向导文字、更新源指向）；`check-release-assets` 全部一致，可以演练/发布。

## 签名

- 三套安装包均为自签名，签名主体 `CN=Edu-Workbench Test`；干净 Windows 机器仍可能显示 SmartScreen「未知发布者」，引导见 README / 落地页。

## 发布地址

- 辅导员 / 统一包：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v6.0.0
- 班干部端：https://github.com/KongDeShang/fudaoyuan-cadre-releases/releases/tag/v6.0.0-cadre
- 落地页统一包直链：https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/edu-workbench-unified-setup.exe（实测 HTTP 200）
- 落地页：`fudaoyuan-landing` 仓库已更新到 v6.0.0（Pages 重新构建中）

## 发布后仍需补证

- 30 轮人工盲测（3 名真实辅导员；不足 3 人时只能作发布候选，不得宣称人工验证通过）；
- GPU 兼容矩阵（核显 / 独显 / 无卡各一 + 至少一台非本团队机器，记录 `gpuLayers` 与 tok/s）；
- 智能档（30B-A3B）实机加载与三档 tok/s 对比；19GB 下载全流程（进度 / 断网续传 / sha256 失败提示）；
- 干净 Windows 机器安装统一包并分别选择两个角色的实机记录；旧版本触发三条更新路径的实机记录；
- 班内同步 25 场景真机签字，发布说明仍标注「预览」。

## 流程记录（本次踩到并已处理）

- **构建前未提交版本升级**：release 脚本把 tag 打在旧 HEAD 上（该提交里版本号仍是 5.6.0）。已提交升级（`c26ff8d5`）后把 tag 强制移到正确提交并重推；包本身不受影响（构建用工作区，`verify-package` 逐字节校验过），但正确顺序应为「先提交版本升级，再跑 release」。
- tag 触发的 CI `Release` workflow 与手工发布竞态：已取消两条重复 run（延续 5.6.0 的处理惯例）。
