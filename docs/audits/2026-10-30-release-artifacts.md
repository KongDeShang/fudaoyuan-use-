# 2026-10-30 · v5.2.0 正式发布产物

- 代码基线：`11ccfaac`（`chore(release): prepare v5.2.0`）
- 版本：`5.2.0`
- Electron：`44.10.0`
- 构建日期：2026-10-30
- 结论：已发布；同步能力仍按“预览”标注，真实双机 25 场景、干净机安装和真实模型证据继续作为后续补证项。

## 发布结果

- 源码 tag：`v5.2.0`，指向 `af03b70b`
- 辅导员 / 统一包：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v5.2.0
- 班干部端：https://github.com/KongDeShang/fudaoyuan-cadre-releases/releases/tag/v5.2.0-cadre
- 两个 Release 均已上传完整资产，并确认为各自仓库的 Latest。

## 产物

| 产品 | 文件 | 字节 | SHA-256 |
|---|---|---:|---|
| 辅导员更新包 | `release/edu-workbench-5.2.0-setup.exe` | 232,219,912 | `58C499C7E8C2EDCFAA2E91165934EF680D53DA7C7458254CD88AFA5603475F15` |
| 班干部更新包 | `release-cadre/class-cadre-workbench-5.2.0-setup.exe` | 232,213,878 | `96726E8C7ACC3CD5A73B44B6D150A5C17C27240E30817A5BB469C7CAD0244025` |
| 统一安装包 | `release-unified/edu-workbench-5.2.0-setup.exe` | 232,219,748 | `3A1689140AA7CEE5740E3600F6D838B2E9224A97ECE869CB8AF8BE302F27A2EB` |

## 门禁与复核

- `npm run verify`：通过；
- 全量单测：6380 / 6385 通过，5 跳过；
- E2E：41 / 41 通过；
- 视觉回归：140 / 140 通过；
- 覆盖率棘轮：lines 92.67% / statements 92.73% / functions 84% / branches 81.05%；
- AI 辅导员门禁：单轮路由、失败原因、多轮脚本均为 100%；
- AI 单轮基线：133 / 133，数字正确率 100%；
- 检索评测：204 条，BM25 recall@3 0.99，hybrid 1.00；默认仍使用 BM25；
- 性能基准与生产依赖审计：通过，生产依赖 0 vulnerabilities；
- `verify:package`：辅导员端通过；
- `verify:package:cadre`：班干部端通过；
- `check-release-assets.mjs`：版本、文件名、size、sha512、SHA256SUMS、固定名副本全部一致；
- `smoke`：辅导员端通过；
- `smoke:cadre`：班干部端通过；
- 两端均使用 Electron 44.10.0。

## 覆盖率基线说明

v5.2.0 新增了诊断、慢保存、网络轨迹等模块。本轮补充 18 项诊断链路测试后，按项目自带
`coverage-ratchet --update` 流程刷新了基线；没有删除、跳过或弱化测试，也没有降低门禁阈值。

## 后续补证

以下项目没有因此被标记为“已验证”，仍需在后续版本前补证据：

- 未完成干净 Windows 10/11 的统一包角色安装；
- 未完成 SmartScreen 人工确认；
- 未完成真实 Release 自动更新与旧版本升级；
- 未完成真实双机 25 场景；
- 未完成 4B/8B 真实模型与人工盲测；
- 未完成真实用户任务走查。

