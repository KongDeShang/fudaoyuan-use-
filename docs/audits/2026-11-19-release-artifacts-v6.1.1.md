# 2026-11-19 · v6.1.1 发布产物

- 源码候选提交：`8b4b6223`（tag `v6.1.1`；其后的 `455e2ef5` 只回填构建元数据）
- 版本：`6.1.1`（上一版 6.1.0，2026-11-04）
- Electron：`44.10.0`
- 状态：**已正式发布（2026-11-19）**——两个 GitHub Release 均为公开、非草稿，并成为各自发布仓 Latest
- 产品范围：辅导员工作平台、班干部工作平台、统一安装包
- 主题：**AI 面板单班作用域补漏 + 班内同步 token 加固（S-1）+ 零引用组件清理（C-1）**
  关联：`docs/plans/active/2026-11-03-ai-defect-fixes-plan.md`（批次 2 补漏）、
  `docs/adr/0017-release-line-workspace-and-unmerged-branches.md`

## 三套产物

| 产品 | 文件 | 字节 | SHA-256 |
|---|---|---:|---|
| 辅导员更新包 | `release/edu-workbench-6.1.1-setup.exe` | 233,205,895 | `7bec6e8bf5b4bb20cbf1c5f5b9e057604d24f04d166b62b71cce28d1fe3204da` |
| 统一安装包 | `release-unified/edu-workbench-6.1.1-setup.exe` | 233,205,012 | `2e455003f14434ed989583eff653f8808fe08b1a8cdf80592c697f9797f2d522` |
| 班干部更新包 | `release-cadre/class-cadre-workbench-6.1.1-setup.exe` | 233,197,740 | `57265384dab43aa9d813efe841281c22da919207abc0c60f919f60d3093f57cc` |

> 固定名副本与统一包字节一致：`release/edu-workbench-setup.exe` = 辅导员更新包，
> `release/edu-workbench-unified-setup.exe` = 统一安装包（检查见 `check-release-assets`）。
> 用户侧核对以各 Release 里上传的 `SHA256SUMS.txt` 为准。

## 门禁结果（2026-11-19 本机实测）

- 全量单测：**6646 通过 / 19 跳过**（563 文件）；`lint` + `tsc` + strict 棘轮
  **425/425 干净** + 静态守卫 + `check:docs` + `check:landing` 全绿；
- 双端构建：`build`（辅导员）+ `build:cadre`（班委）+ 首屏 bundle 护栏通过；
- 发布门禁（`npm run release`）：eslint + typecheck + 全量单测 + 授权密钥配对；
  `verify-package` 对三产物做 dist/主进程逐字节比对、公钥与私钥配对、更新源校验；
  `check-release-assets` 校验版本/文件名/尺寸/sha512、固定名副本、三份 feed
  （`latest.yml` / `latest-unified.yml` / cadre `latest.yml`）全部一致；
- Electron 冒烟：通过（重启后读回记账号码）；
- E2E：**49/49 通过**（3.9 分钟，含双端）；
- 生产依赖审计：`npm audit --omit=dev` **0 漏洞**；全量审计 dev-only 项按
  `RELEASE_GUIDE.md` §7.1 例外清单判断（vitest/tinypool 等工具链，不进安装包）。

## 发布地址

- 辅导员端 / 统一包：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v6.1.1
  （7 项资产：版本化 exe、blockmap、固定名 exe、统一包固定名 exe、`latest.yml`、
  `latest-unified.yml`、`SHA256SUMS.txt`）
- 班干部端：https://github.com/KongDeShang/fudaoyuan-cadre-releases/releases/tag/v6.1.1-cadre
  （5 项资产：版本化 exe、blockmap、固定名 exe、`latest.yml`、`SHA256SUMS.txt`）
- 落地页直链（实测 HTTP 200）：
  `.../releases/latest/download/edu-workbench-unified-setup.exe`、
  `.../releases/latest/download/edu-workbench-setup.exe`、
  `.../releases/latest/download/latest-unified.yml`
- 落地页：`fudaoyuan-landing` 已更新到 v6.1.1（`5645636`，仅版本标识 10 行，
  下载入口仍为 latest 固定名）

## 流程记录（本次的一处环境插曲）

第一遍 `npm run release` 在「版本升级提交尚未落库」时执行，脚本自动打的 tag
指向了 `0296903`（版本提交的父提交）；第二遍在版本提交 `8b4b6223` 上重跑时被
`check-release-assets` 的 tag↔HEAD 一致性守卫拦下（fail closed，**产物本身已
全部校验通过**）。处理：删除远端错误 tag，重建 `v6.1.1` 指向 `8b4b6223`，产物
与 tag 对齐后完成发布。教训与 6.1.0 相同并已写进 ADR-0017：**先提交版本升级，
再跑 release，tag 只打一次**。

## 发布后仍需补证（沿用 6.1.0 未完成项）

- 30 轮人工盲测（3 名真实辅导员；不足 3 人时只作发布候选，不得宣称人工验证通过）；
- GPU 兼容矩阵、30B 实机加载与 tok/s、17.36GB 下载全流程；
- 干净 Windows 机器安装统一包并分别选两个角色的实机记录；
- 班内同步 25 场景真机签字（发布说明仍标注「预览」）。
