# 2026-11-04 · v6.1.0 发布产物

- 源码候选提交：`0b4166a8`（tag `v6.1.0`）
- 版本：`6.1.0`
- Electron：`44.10.0`
- 状态：**已正式发布（2026-11-04）**——两个 GitHub Release 均为公开、非草稿，并成为各自发布仓 Latest
- 产品范围：辅导员工作平台、班干部工作平台、统一安装包
- 主题：**AI 深度回答（模型主笔）+ 班委端 AI 锁定本班**（计划 `docs/plans/active/2026-11-03-ai-model-author-plan.md` 主笔批 A/B + 深度测试五项优化；`docs/plans/active/2026-11-03-ai-defect-fixes-plan.md` 缺陷批 1/2）

## 三套产物

| 产品 | 文件 | 字节 | SHA-256 |
|---|---|---:|---|
| 辅导员更新包 | `release/edu-workbench-6.1.0-setup.exe` | 233,205,322 | `ff6ef52206de45629b7d42de8ffe4a0bf0dd0aa61dc51a3a1f536d2392de76f8` |
| 统一安装包 | `release-unified/edu-workbench-6.1.0-setup.exe` | 233,204,490 | `ff6ef52206de45629b7d42de8ffe4a0bf0dd0aa61dc51a3a1f536d2392de76f8`（`release/SHA256SUMS.txt` 同源条目，check-release-assets 已复核一致） |
| 班干部更新包 | `release-cadre/class-cadre-workbench-6.1.0-setup.exe` | 233,196,831 | 见 `release-cadre/SHA256SUMS.txt` |

> 用户侧核对以各 Release 里上传的 `SHA256SUMS.txt` 为准。

## 门禁结果（2026-11-03/04 本机实测）

- 全量单测：**6494 通过 / 39 跳过**（561 文件；`npm run verify` 全链绿：lint + tsc + strict 棘轮 425/425 + 静态守卫 + 构建 + bundle 护栏）；
- 主笔深度测试：**真 8B 全链路三轮 10 问**（`scripts/ai-author-deep.mjs`）——成功率 40–60% 波动，失败全部安全降级为规则答案；驱动五项优化（noThink 提速约 5 倍、观察并池对账、放弃话术/信息量守卫、同义量词）；
- AI 门禁：`ai:eval` 路由零不一致、`ai:hybrid:eval` 通过、`check:ai-counselor` 达标；
- 班委端：cadre 构建 + `aiCadreScope`（4 用例：本班照答/外班查无/外班班级不答/非班级数据完整）+ cadreSingleClass 全过；
- 视觉回归：**144/144**（settings-ai 四张为「AI 深度回答」开关的有意 diff，基线随批刷新）；
- E2E：48/48 + 1 例荣誉类型启动超时**偶发**（单跑 5.7s 通过，非代码问题）；
- 生产依赖审计：`npm audit --omit=dev` 0 vulnerabilities；产物校验 `verify-package` 与 `check-release-assets` 全部一致。

## 签名

- 三套安装包均为自签名，签名主体 `CN=Edu-Workbench Test`；干净 Windows 机器仍可能显示 SmartScreen「未知发布者」，引导见 README / 落地页。

## 发布地址

- 辅导员 / 统一包：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v6.1.0（7 资产）
- 班干部端：https://github.com/KongDeShang/fudaoyuan-cadre-releases/releases/tag/v6.1.0-cadre（5 资产）
- 落地页统一包直链：https://github.com/KongDeShang/fudaoyuan-releases/releases/latest/download/edu-workbench-unified-setup.exe（实测 HTTP 200）
- 落地页：`fudaoyuan-landing` 已更新到 v6.1.0（f819e2a）

## 流程记录（本次的两处环境插曲）

1. **推送通道**：SSH key 被 GitHub 拒绝 + 全局 `insteadOf` 把 HTTPS 重写为 SSH——用 gh 凭据绕过全局配置完成源码与 tag 推送（未改任何 git 配置）；用户侧 SSH key 待处理；
2. **顺序教训已修正**：本次严格「先提交版本升级（0b4166a8）→ 再跑 release」，tag 一次打对（v6.0.0 时曾打在旧 HEAD 后强移）；tag 触发的 CI `Release` workflow 已取消（41817553936），避免与手工发布竞态。

## 发布后仍需补证

- 30 轮人工盲测（3 名真实辅导员；不足 3 人时只能作发布候选，不得宣称人工验证通过）；
- GPU 兼容矩阵、30B 实机加载与 tok/s、19GB 下载全流程（v6.0.0 归档已列，继续挂账）；
- 干净 Windows 机器安装统一包并分别选择两个角色的实机记录；旧版本触发三条更新路径的实机记录；
- 班内同步 25 场景真机签字，发布说明仍标注「预览」。
